const router = require('express').Router();
const db = require('../db');
const ledger = require('../ledger');
const payments = require('../payments');
const { requireGroupAdmin, requireOpenCycle } = require('../middleware');
const { HttpError, wrap, parseAmount } = require('../utils');

const LOAN_SELECT = `SELECT l.*, u.name AS member_name FROM loans l JOIN users u ON u.id = l.user_id`;

router.get(
  '/',
  wrap(async (req, res) => {
    const isAdmin = req.member.role === 'admin';
    const loans = isAdmin
      ? await db.prepare(`${LOAN_SELECT} WHERE l.group_id = ? ORDER BY l.id DESC`).all(req.group.id)
      : await db
          .prepare(`${LOAN_SELECT} WHERE l.group_id = ? AND l.user_id = ? ORDER BY l.id DESC`)
          .all(req.group.id, req.user.id);
    const savings = await ledger.savings(req.group.id, req.cycle.id, req.user.id);
    res.json({
      loans,
      eligibility: {
        savings,
        maxLoan: Math.floor(savings * req.group.loan_multiplier),
        monthlyRate: req.group.interest_rate,
        pool: await ledger.pool(req.group.id),
      },
    });
  }),
);

router.post(
  '/',
  requireOpenCycle,
  wrap(async (req, res) => {
    const amount = parseAmount(req.body.amount);
    const months = Number(req.body.months);
    const purpose = String(req.body.purpose || '').trim();
    if (!Number.isInteger(months) || months < 1 || months > 12) {
      throw new HttpError(400, 'Choose a repayment period of 1 to 12 months');
    }
    if (purpose.length < 3 || purpose.length > 255) {
      throw new HttpError(400, 'Loan purpose must be between 3 and 255 characters');
    }
    if (
      await db
        .prepare(
          `SELECT 1 FROM loans WHERE group_id = ? AND user_id = ? AND status IN ('pending','disbursing','active')`,
        )
        .get(req.group.id, req.user.id)
    ) {
      throw new HttpError(400, 'Finish your current loan or request before applying for another');
    }
    const maxLoan = Math.floor(
      (await ledger.savings(req.group.id, req.cycle.id, req.user.id)) * req.group.loan_multiplier,
    );
    if (amount > maxLoan) {
      throw new HttpError(
        400,
        `Your limit is UGX ${maxLoan.toLocaleString()} (${req.group.loan_multiplier}x your savings)`,
      );
    }
    const interest = Math.round(amount * req.group.interest_rate * months);
    const info = await db
      .prepare(
        'INSERT INTO loans (group_id, cycle_id, user_id, amount, months, interest, total_due, purpose) VALUES (?,?,?,?,?,?,?,?)',
      )
      .run(
        req.group.id,
        req.cycle.id,
        req.user.id,
        amount,
        months,
        interest,
        amount + interest,
        purpose,
      );
    res.status(201).json({
      loan: await db.prepare('SELECT * FROM loans WHERE id = ?').get(info.lastInsertRowid),
    });
  }),
);

// Approve = check the cash, then start a mobile money payment to the borrower.
// The loan turns "active" only when that payment succeeds.
router.post(
  '/:id/approve',
  requireGroupAdmin,
  requireOpenCycle,
  wrap(async (req, res) => {
    const loan = await db
      .prepare('SELECT * FROM loans WHERE id = ? AND group_id = ?')
      .get(req.params.id, req.group.id);
    if (!loan) throw new HttpError(404, 'Loan not found');
    if (loan.user_id === req.user.id) {
      throw new HttpError(403, 'You cannot approve your own loan. Ask another admin.');
    }
    if (loan.amount > (await ledger.pool(req.group.id)) - (await ledger.pendingOut(req.group.id))) {
      throw new HttpError(400, 'The group does not have enough cash for this loan');
    }
    const claim = await db
      .prepare(`UPDATE loans SET status = 'disbursing' WHERE id = ? AND status = 'pending'`)
      .run(loan.id);
    if (claim.changes !== 1) throw new HttpError(409, 'This loan has already been handled');

    const borrower = await db.prepare('SELECT phone FROM users WHERE id = ?').get(loan.user_id);
    let payment;
    try {
      payment = await payments.initiate({
        group: req.group,
        cycle: req.cycle,
        userId: loan.user_id,
        actorId: req.user.id,
        loanId: loan.id,
        purpose: 'loan_payout',
        amount: loan.amount,
        phone: borrower.phone,
      });
    } catch (err) {
      await db
        .prepare(`UPDATE loans SET status = 'pending' WHERE id = ? AND status = 'disbursing'`)
        .run(loan.id);
      throw err;
    }
    res.json({
      loan: await db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id),
      payment: payments.publicPayment(payment),
    });
  }),
);

router.post(
  '/:id/reject',
  requireGroupAdmin,
  requireOpenCycle,
  wrap(async (req, res) => {
    const result = await db
      .prepare(
        `UPDATE loans SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ? AND group_id = ? AND status = 'pending'`,
      )
      .run(req.user.id, new Date().toISOString(), req.params.id, req.group.id);
    if (result.changes !== 1) throw new HttpError(409, 'Only pending loans can be rejected');
    res.json({ message: 'Loan rejected' });
  }),
);

router.post(
  '/:id/repay',
  requireOpenCycle,
  wrap(async (req, res) => {
    const loan = await db
      .prepare('SELECT * FROM loans WHERE id = ? AND group_id = ? AND user_id = ?')
      .get(req.params.id, req.group.id, req.user.id);
    if (!loan || loan.status !== 'active') throw new HttpError(404, 'No active loan found');
    const amount = parseAmount(req.body.amount);
    const remaining = loan.total_due - loan.repaid;
    if (amount > remaining)
      throw new HttpError(400, `You only owe UGX ${remaining.toLocaleString()}`);
    const payment = await payments.initiate({
      group: req.group,
      cycle: req.cycle,
      userId: req.user.id,
      loanId: loan.id,
      purpose: 'repayment',
      amount,
      phone: req.user.phone,
    });
    res.json({ payment: payments.publicPayment(payment) });
  }),
);

module.exports = router;
