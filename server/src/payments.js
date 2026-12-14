/**
 * Payments engine. Mobile money is asynchronous: a member approves a prompt on their phone, so
 * a payment starts as "pending" and settles later. The ledger entry (and any loan or share-out
 * change) is written only when the provider reports SUCCESSFUL, exactly once.
 *
 * A payment is re-checked from three places: the app polling GET /payments/:id, the provider's
 * callback, and a background reconciler. They can overlap safely because settle() claims the
 * payment with a conditional UPDATE.
 */
const crypto = require('crypto');
const db = require('./db');
const ledger = require('./ledger');
const momo = require('./momo');
const { HttpError } = require('./utils');

const DIRECTION = {
  deposit: 'in',
  repayment: 'in',
  withdrawal: 'out',
  loan_payout: 'out',
  shareout: 'out',
};

const get = id => db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
const findByReference = ref => db.prepare('SELECT * FROM payments WHERE reference = ?').get(ref);

const publicPayment = p => ({
  id: p.id,
  status: p.status,
  reason: p.reason,
  purpose: p.purpose,
  provider: p.provider,
  amount: p.amount,
  phone: p.phone,
  reference: p.reference,
});

async function book(p, type, note) {
  return ledger.record({
    groupId: p.group_id,
    cycleId: p.cycle_id,
    userId: p.user_id,
    loanId: p.loan_id,
    type,
    amount: p.amount,
    phone: p.phone,
    reference: p.reference,
    note,
  });
}

// What a successful payment changes. Runs inside one database transaction.
const handlers = {
  deposit: p => book(p, 'deposit', 'Savings deposit'),
  withdrawal: p => book(p, 'withdrawal', 'Savings withdrawal'),
  repayment: async p => {
    await book(p, 'loan_repayment', 'Loan repayment');
    await db
      .prepare(
        `UPDATE loans SET repaid = repaid + ?,
         status = CASE WHEN repaid + ? >= total_due THEN 'repaid' ELSE status END WHERE id = ?`,
      )
      .run(p.amount, p.amount, p.loan_id);
  },
  loan_payout: async p => {
    const loan = await db.prepare('SELECT * FROM loans WHERE id = ?').get(p.loan_id);
    const actor = await db.prepare('SELECT name FROM users WHERE id = ?').get(p.actor_id);
    const due = new Date();
    due.setMonth(due.getMonth() + loan.months);
    await db
      .prepare(
        `UPDATE loans SET status = 'active', decided_by = ?, decided_at = ?, due_date = ? WHERE id = ?`,
      )
      .run(p.actor_id, new Date().toISOString(), due.toISOString().slice(0, 10), loan.id);
    await book(p, 'loan_disbursement', `Loan approved by ${actor?.name || 'admin'}`);
  },
  shareout: async p => {
    await book(p, 'shareout', 'Share-out payout');
    await db.prepare(`UPDATE shareout_payouts SET status = 'paid' WHERE payment_id = ?`).run(p.id);
  },
};

const settle = p =>
  db.transaction(async () => {
    const claim = await db
      .prepare(
        `UPDATE payments SET status = 'successful', settled_at = ? WHERE id = ? AND status = 'pending'`,
      )
      .run(new Date().toISOString(), p.id);
    if (claim.changes === 1) await handlers[p.purpose](p);
  });

async function fail(id, reason) {
  const p = await get(id);
  const claim = await db
    .prepare(
      `UPDATE payments SET status = 'failed', reason = ?, settled_at = ? WHERE id = ? AND status = 'pending'`,
    )
    .run(String(reason).slice(0, 200), new Date().toISOString(), id);
  if (claim.changes !== 1) return;
  if (p.purpose === 'loan_payout') {
    await db
      .prepare(`UPDATE loans SET status = 'pending' WHERE id = ? AND status = 'disbursing'`)
      .run(p.loan_id);
  }
  if (p.purpose === 'shareout') {
    await db
      .prepare(`UPDATE shareout_payouts SET status = 'failed' WHERE payment_id = ?`)
      .run(p.id);
  }
}

async function refresh(id) {
  const p = await get(id);
  if (!p || p.status !== 'pending') return p;
  let result;
  try {
    result = await momo.getProvider(p.provider).status(p.direction, p.reference);
  } catch (err) {
    console.error(`[payments] status check failed for #${id}: ${err.message}`);
    return p; // try again on the next poll
  }
  if (result.status === 'SUCCESSFUL') {
    await settle(p);
    if (p.purpose === 'shareout') await require('./shareout').finalizeIfDone(p.group_id);
  } else if (result.status === 'FAILED') {
    await fail(id, result.reason || 'The payment was declined');
    if (p.purpose === 'shareout') await require('./shareout').finalizeIfDone(p.group_id);
  }
  return get(id);
}

async function initiate({
  group,
  cycle,
  userId,
  actorId = null,
  loanId = null,
  payoutId = null,
  purpose,
  amount,
  phone,
  provider = momo.defaultProvider,
}) {
  const client = momo.getProvider(provider);
  if (client.supports?.[DIRECTION[purpose]] === false) {
    throw new HttpError(400, `${provider} does not support this payment direction.`);
  }
  if (purpose !== 'shareout') {
    const waiting = await db
      .prepare(
        `SELECT 1 FROM payments WHERE group_id = ? AND user_id = ? AND status = 'pending' AND purpose != 'shareout'`,
      )
      .get(group.id, userId);
    if (waiting) throw new HttpError(409, 'You already have a payment waiting for approval');
  }
  const reference = crypto.randomUUID();
  const info = await db
    .prepare(
      `INSERT INTO payments (group_id, cycle_id, user_id, actor_id, loan_id, purpose, provider, direction, amount, phone, reference)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      group.id,
      cycle.id,
      userId,
      actorId,
      loanId,
      purpose,
      provider,
      DIRECTION[purpose],
      amount,
      phone,
      reference,
    );
  const id = Number(info.lastInsertRowid);
  if (payoutId) {
    await db
      .prepare(`UPDATE shareout_payouts SET payment_id = ?, status = 'pending' WHERE id = ?`)
      .run(id, payoutId);
  }
  try {
    await client.start(DIRECTION[purpose], {
      phone,
      amount,
      reference,
      message: `${group.name} ${purpose.replace('_', ' ')}`,
    });
  } catch (err) {
    if (err.definitive) {
      await fail(id, err.message);
      throw new HttpError(502, `Mobile money request failed: ${err.message}`);
    }
    // Network trouble: the provider may have received it. Leave it pending for reconciliation.
    console.error(`[payments] start uncertain for #${id}: ${err.message}`);
  }
  return refresh(id);
}

// Background safety net for payments nobody is polling any more
async function reconcile() {
  const cutoff = new Date(Date.now() - 15000).toISOString().slice(0, 19).replace('T', ' ');
  const stale = await db
    .prepare(`SELECT id FROM payments WHERE status = 'pending' AND created_at < ?`)
    .all(cutoff);
  for (const { id } of stale) await refresh(id);
}

module.exports = { initiate, refresh, reconcile, get, findByReference, publicPayment };
