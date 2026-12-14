const router = require('express').Router();
const db = require('../db');
const ledger = require('../ledger');
const { wrap } = require('../utils');

router.get(
  '/dashboard',
  wrap(async (req, res) => {
    const { group, cycle, user } = req;
    const savings = await ledger.savings(group.id, cycle.id, user.id);
    const stats = await db
      .prepare(
        `SELECT
        (SELECT COUNT(*) FROM memberships WHERE group_id = ?) AS members,
        (SELECT COUNT(*) FROM loans WHERE group_id = ? AND status = 'active') AS activeLoans,
        (SELECT COUNT(*) FROM loans WHERE group_id = ? AND status = 'pending') AS pendingLoans,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE group_id = ? AND cycle_id = ? AND type = 'deposit') AS totalDeposits`,
      )
      .get(group.id, group.id, group.id, group.id, cycle.id);
    const monthly = (
      await db
        .prepare(
          `SELECT substr(created_at, 1, 7) AS month,
         SUM(CASE WHEN type IN ('deposit','loan_repayment') THEN amount ELSE 0 END) AS inflow,
         SUM(CASE WHEN type IN ('withdrawal','loan_disbursement','shareout') THEN amount ELSE 0 END) AS outflow
       FROM transactions WHERE group_id = ? AND cycle_id = ? GROUP BY month ORDER BY month DESC LIMIT 6`,
        )
        .all(group.id, cycle.id)
    ).reverse();
    const recent = await db
      .prepare(
        'SELECT * FROM transactions WHERE group_id = ? AND user_id = ? ORDER BY id DESC LIMIT 5',
      )
      .all(group.id, user.id);
    res.json({
      me: {
        savings,
        loanOutstanding: await ledger.loanOutstanding(group.id, user.id),
        maxLoan: Math.floor(savings * group.loan_multiplier),
      },
      group: { ...stats, pool: await ledger.pool(group.id) },
      cycle: { number: cycle.number, status: cycle.status, startedAt: cycle.started_at },
      monthly,
      recent,
    });
  }),
);

router.get(
  '/savings-calendar',
  wrap(async (req, res) => {
    const memberOnly = req.member.role !== 'admin';
    const days = await db
      .prepare(
        `SELECT date(created_at) AS date, SUM(amount) AS amount
       FROM transactions
       WHERE group_id = ? AND cycle_id = ? AND type = 'deposit' ${memberOnly ? 'AND user_id = ?' : ''}
       GROUP BY date(created_at)
       ORDER BY date DESC`,
      )
      .all(
        ...(memberOnly ? [req.group.id, req.cycle.id, req.user.id] : [req.group.id, req.cycle.id]),
      );
    res.json({ days });
  }),
);

router.get(
  '/ledger',
  wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const memberOnly = req.member.role !== 'admin';
    const entries = await db
      .prepare(
        `SELECT t.id, t.type, t.amount, t.method, t.reference, t.note, t.created_at, t.hash, t.prev_hash, u.name AS member_name
       FROM transactions t JOIN users u ON u.id = t.user_id
       WHERE t.group_id = ? ${memberOnly ? 'AND t.user_id = ?' : ''}
       ORDER BY t.id DESC LIMIT ?`,
      )
      .all(...(memberOnly ? [req.group.id, req.user.id, limit] : [req.group.id, limit]));
    const totals = await db
      .prepare(
        `SELECT
         COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount ELSE 0 END), 0) AS deposits,
         COALESCE(SUM(CASE WHEN type = 'withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals,
         COALESCE(SUM(CASE WHEN type = 'loan_repayment' THEN amount ELSE 0 END), 0) AS repayments
       FROM transactions WHERE group_id = ?`,
      )
      .get(req.group.id);
    res.json({ entries, groupTotals: totals });
  }),
);

router.get(
  '/ledger/verify',
  wrap(async (req, res) => res.json(await ledger.verifyChain(req.group.id))),
);

module.exports = router;
