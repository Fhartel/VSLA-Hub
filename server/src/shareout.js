/**
 * Share-out: the end-of-cycle settlement.
 *
 *   1. Each member's savings (deposits minus withdrawals in the cycle) are returned.
 *   2. All loan interest of the cycle is shared in proportion to savings.
 *   3. A member who still owes a loan has it deducted from their payout.
 *   4. The total paid out always equals the cash actually in the box.
 *
 * start() freezes the plan and pauses the group. process() pays each member by mobile money
 * and can be repeated safely. When everyone is paid, finalizeIfDone() settles open loans and
 * opens the next cycle.
 */
const crypto = require('crypto');
const db = require('./db');
const ledger = require('./ledger');
const payments = require('./payments');
const { HttpError, allocate } = require('./utils');

const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);

async function computePlan(groupId, cycleId) {
  const memberRows = await db
    .prepare(
      `SELECT u.id, u.name, u.phone FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY u.name`,
    )
    .all(groupId);
  const rows = await Promise.all(
    memberRows.map(async m => ({
      userId: m.id,
      name: m.name,
      phone: m.phone,
      savings: await ledger.savings(groupId, cycleId, m.id),
      owed: await ledger.loanOutstanding(groupId, m.id),
    })),
  );
  const interest = (
    await db
      .prepare(
        `SELECT COALESCE(SUM(interest), 0) v FROM loans
       WHERE group_id = ? AND cycle_id = ? AND status IN ('active','repaid')`,
      )
      .get(groupId, cycleId)
  ).v;
  const shares = allocate(
    interest,
    rows.map(r => r.savings),
  );
  rows.forEach((r, i) => {
    r.interestShare = shares[i];
    r.deduction = Math.min(r.owed, r.savings + r.interestShare);
    r.writtenOff = r.owed - r.deduction;
    r.before = r.savings + r.interestShare - r.deduction;
  });
  // Pay out exactly the cash in the box, even if a borrower could not cover their loan
  const cash = await ledger.pool(groupId);
  const finals = allocate(
    cash,
    rows.map(r => r.before),
  );
  rows.forEach((r, i) => {
    r.net = finals[i];
  });
  const totalSavings = sum(rows, 'savings');
  return {
    rows,
    totals: {
      savings: totalSavings,
      interest,
      cash,
      paidOut: sum(rows, 'net'),
      deductions: sum(rows, 'deduction'),
      writtenOff: sum(rows, 'writtenOff'),
      returnPercent: totalSavings ? (interest / totalSavings) * 100 : 0,
    },
  };
}

async function view(group, cycle) {
  const history = await db
    .prepare(
      `SELECT c.number, c.closed_at, COALESCE(SUM(p.savings),0) savings,
              COALESCE(SUM(p.interest_share),0) interest, COALESCE(SUM(p.net),0) paidOut
       FROM cycles c LEFT JOIN shareout_payouts p ON p.cycle_id = c.id
       WHERE c.group_id = ? AND c.status = 'closed' GROUP BY c.id ORDER BY c.number DESC`,
    )
    .all(group.id);
  if (cycle.status === 'open') {
    return { cycle, mode: 'preview', plan: await computePlan(group.id, cycle.id), history };
  }
  const payouts = await db
    .prepare(
      `SELECT sp.*, u.name, p.status AS payment_status, p.reason
       FROM shareout_payouts sp JOIN users u ON u.id = sp.user_id
       LEFT JOIN payments p ON p.id = sp.payment_id
       WHERE sp.cycle_id = ? ORDER BY u.name`,
    )
    .all(cycle.id);
  return { cycle, mode: 'closing', payouts, history };
}

async function start(group, cycle) {
  const blocking = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM loans WHERE group_id = ? AND status IN ('pending','disbursing')) loans,
         (SELECT COUNT(*) FROM payments WHERE group_id = ? AND status = 'pending') payments`,
    )
    .get(group.id, group.id);
  if (blocking.loans)
    throw new HttpError(409, 'Approve or reject all pending loans before the share-out');
  if (blocking.payments)
    throw new HttpError(409, 'Wait for pending mobile money payments to finish');

  const plan = await computePlan(group.id, cycle.id);
  await db.transaction(async () => {
    const insert = db.prepare(
      `INSERT INTO shareout_payouts (cycle_id, group_id, user_id, savings, interest_share, deduction, written_off, net, status)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    );
    for (const r of plan.rows) {
      await insert.run(
        cycle.id,
        group.id,
        r.userId,
        r.savings,
        r.interestShare,
        r.deduction,
        r.writtenOff,
        r.net,
        r.net > 0 ? 'pending' : 'skipped',
      );
    }
    await db.prepare(`UPDATE cycles SET status = 'closing' WHERE id = ?`).run(cycle.id);
  });
  await finalizeIfDone(group.id); // a cycle with nothing to pay out closes straight away
}

async function process(group, cycle) {
  const todo = await db
    .prepare(
      `SELECT sp.*, u.phone, p.status AS payment_status
       FROM shareout_payouts sp JOIN users u ON u.id = sp.user_id
       LEFT JOIN payments p ON p.id = sp.payment_id
       WHERE sp.cycle_id = ? AND sp.net > 0 AND sp.status IN ('pending','failed')`,
    )
    .all(cycle.id);
  for (const payout of todo) {
    if (payout.payment_status === 'pending') {
      await payments.refresh(payout.payment_id);
      continue;
    }
    try {
      await payments.initiate({
        group,
        cycle,
        userId: payout.user_id,
        payoutId: payout.id,
        purpose: 'shareout',
        amount: payout.net,
        phone: payout.phone,
      });
    } catch (err) {
      console.error(`[shareout] payout #${payout.id} failed to start: ${err.message}`);
    }
  }
  await finalizeIfDone(group.id);
}

// The admin handed over cash for a payout that mobile money could not deliver
async function markPaidManually(group, cycle, payoutId, admin) {
  const payout = await db
    .prepare(
      `SELECT * FROM shareout_payouts WHERE id = ? AND cycle_id = ? AND status IN ('pending','failed') AND net > 0`,
    )
    .get(payoutId, cycle.id);
  if (!payout) throw new HttpError(404, 'No unpaid payout found');
  const waiting =
    payout.payment_id && (await payments.get(payout.payment_id))?.status === 'pending';
  if (waiting) throw new HttpError(409, 'A mobile money payment is still waiting for this member');
  await db.transaction(async () => {
    await ledger.record({
      groupId: group.id,
      cycleId: cycle.id,
      userId: payout.user_id,
      type: 'shareout',
      amount: payout.net,
      reference: `CASH-${crypto.randomUUID()}`,
      method: 'cash',
      note: `Paid in cash, confirmed by ${admin.name}`,
    });
    await db.prepare(`UPDATE shareout_payouts SET status = 'paid' WHERE id = ?`).run(payout.id);
  });
  await finalizeIfDone(group.id);
}

async function finalizeIfDone(groupId) {
  const cycle = await db
    .prepare('SELECT * FROM cycles WHERE group_id = ? ORDER BY number DESC LIMIT 1')
    .get(groupId);
  if (!cycle || cycle.status !== 'closing') return;
  const unpaid = (
    await db
      .prepare(
        `SELECT COUNT(*) c FROM shareout_payouts WHERE cycle_id = ? AND status IN ('pending','failed')`,
      )
      .get(cycle.id)
  ).c;
  if (unpaid) return;

  await db.transaction(async () => {
    const loans = await db
      .prepare(`SELECT * FROM loans WHERE group_id = ? AND status = 'active'`)
      .all(groupId);
    for (const loan of loans) {
      const payout = await db
        .prepare(
          'SELECT deduction, written_off FROM shareout_payouts WHERE cycle_id = ? AND user_id = ?',
        )
        .get(cycle.id, loan.user_id);
      const settled = payout?.deduction || 0;
      if (settled > 0) {
        await ledger.record({
          groupId,
          cycleId: cycle.id,
          userId: loan.user_id,
          loanId: loan.id,
          type: 'loan_settlement',
          amount: settled,
          reference: `SETTLE-${loan.id}`,
          method: 'book entry',
          note: payout.written_off
            ? `Settled from payout. UGX ${payout.written_off} written off`
            : 'Settled from payout',
        });
      }
      await db
        .prepare(`UPDATE loans SET status = 'settled', repaid = repaid + ? WHERE id = ?`)
        .run(settled, loan.id);
    }
    await db
      .prepare(`UPDATE cycles SET status = 'closed', closed_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), cycle.id);
    await db
      .prepare('INSERT INTO cycles (group_id, number) VALUES (?, ?)')
      .run(groupId, cycle.number + 1);
  });
}

module.exports = { computePlan, view, start, process, markPaidManually, finalizeIfDone };
