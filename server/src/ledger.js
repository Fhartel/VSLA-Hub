/**
 * Each group has its own append-only ledger. Every row stores the hash of the previous row in
 * that group, so any edit or deletion breaks the chain and shows up in /ledger/verify.
 */
const crypto = require('crypto');
const db = require('./db');

const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const hashOf = (prev, t) =>
  sha(
    [
      prev,
      t.group_id,
      t.user_id,
      t.loan_id ?? '',
      t.type,
      t.amount,
      t.reference,
      t.created_at,
    ].join('|'),
  );

async function record({
  groupId,
  cycleId,
  userId,
  loanId = null,
  type,
  amount,
  phone = null,
  reference,
  note = null,
  method = 'mobile_money',
}) {
  const row = {
    group_id: groupId,
    cycle_id: cycleId,
    user_id: userId,
    loan_id: loanId,
    type,
    amount,
    method,
    phone,
    reference,
    note,
    created_at: new Date().toISOString(),
  };
  row.prev_hash =
    (
      await db
        .prepare('SELECT hash FROM transactions WHERE group_id = ? ORDER BY id DESC LIMIT 1')
        .get(groupId)
    )?.hash || 'GENESIS';
  row.hash = hashOf(row.prev_hash, row);
  const info = await db
    .prepare(
      `INSERT INTO transactions
       (group_id, cycle_id, user_id, loan_id, type, amount, method, phone, reference, note,
        prev_hash, hash, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      row.group_id,
      row.cycle_id,
      row.user_id,
      row.loan_id,
      row.type,
      row.amount,
      row.method,
      row.phone,
      row.reference,
      row.note,
      row.prev_hash,
      row.hash,
      row.created_at,
    );
  return { id: Number(info.lastInsertRowid), ...row };
}

const scalar = async (sql, ...args) => (await db.prepare(sql).get(...args)).v;

// A member's net savings in one cycle
const savings = async (groupId, cycleId, userId) =>
  scalar(
    `SELECT COALESCE(SUM(CASE type WHEN 'deposit' THEN amount WHEN 'withdrawal' THEN -amount ELSE 0 END), 0) v
     FROM transactions WHERE group_id = ? AND cycle_id = ? AND user_id = ?`,
    groupId,
    cycleId,
    userId,
  );

const loanOutstanding = async (groupId, userId) =>
  scalar(
    `SELECT COALESCE(SUM(total_due - repaid), 0) v FROM loans
     WHERE group_id = ? AND user_id = ? AND status = 'active'`,
    groupId,
    userId,
  );

// Cash the group holds right now. loan_settlement is a book entry, not cash.
const pool = async groupId =>
  scalar(
    `SELECT COALESCE(SUM(CASE
       WHEN type IN ('deposit','loan_repayment') THEN amount
       WHEN type IN ('withdrawal','loan_disbursement','shareout') THEN -amount
       ELSE 0 END), 0) v FROM transactions WHERE group_id = ?`,
    groupId,
  );

// Money already promised to leave the box but not yet confirmed by mobile money
const pendingOut = async groupId =>
  scalar(
    `SELECT COALESCE(SUM(amount), 0) v FROM payments
     WHERE group_id = ? AND direction = 'out' AND status = 'pending'`,
    groupId,
  );
const pendingWithdrawals = async (groupId, userId) =>
  scalar(
    `SELECT COALESCE(SUM(amount), 0) v FROM payments
     WHERE group_id = ? AND user_id = ? AND purpose = 'withdrawal' AND status = 'pending'`,
    groupId,
    userId,
  );

async function verifyChain(groupId) {
  const rows = await db
    .prepare('SELECT * FROM transactions WHERE group_id = ? ORDER BY id')
    .all(groupId);
  let prev = 'GENESIS';
  for (const row of rows) {
    if (row.prev_hash !== prev || row.hash !== hashOf(prev, row)) {
      return { valid: false, checked: rows.length, brokenAtId: row.id };
    }
    prev = row.hash;
  }
  return { valid: true, checked: rows.length };
}

module.exports = {
  record,
  savings,
  loanOutstanding,
  pool,
  pendingOut,
  pendingWithdrawals,
  verifyChain,
};
