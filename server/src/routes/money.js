const router = require('express').Router();
const db = require('../db');
const payments = require('../payments');
const momo = require('../momo');
const { requireOpenCycle } = require('../middleware');
const { HttpError, wrap, parseAmount, normalizePhone } = require('../utils');

router.get('/providers', (req, res) => res.json({ providers: momo.availableProviders }));

router.get(
  '/deposits',
  wrap(async (req, res) => {
    const memberOnly = req.member.role !== 'admin';
    const deposits = await db
      .prepare(
        `SELECT p.id, p.user_id, u.name AS member_name, u.phone AS member_phone,
           p.amount, p.phone AS paid_from_phone, p.provider, p.reference, p.status, p.reason,
           p.created_at, p.settled_at, c.number AS cycle
         FROM payments p
         JOIN users u ON u.id = p.user_id
         JOIN cycles c ON c.id = p.cycle_id
         WHERE p.group_id = ? AND p.purpose = 'deposit' ${memberOnly ? 'AND p.user_id = ?' : ''}
         ORDER BY p.id DESC LIMIT 200`,
      )
      .all(...(memberOnly ? [req.group.id, req.user.id] : [req.group.id]));
    res.json({ deposits });
  }),
);

// Deposits start a mobile money payment and may remain pending until the member approves.
router.post(
  '/deposit',
  requireOpenCycle,
  wrap(async (req, res) => {
    const payment = await payments.initiate({
      group: req.group,
      cycle: req.cycle,
      userId: req.user.id,
      purpose: 'deposit',
      amount: parseAmount(req.body.amount),
      phone: normalizePhone(req.body.phone || req.user.phone),
      provider: req.body.provider || momo.defaultProvider,
    });
    res.status(201).json({ payment: payments.publicPayment(payment) });
  }),
);

router.post('/withdraw', (req, res, next) =>
  next(
    new HttpError(
      403,
      'Direct savings withdrawals are disabled. Request a loan and ask a group admin to approve it.',
    ),
  ),
);

router.get(
  '/transactions',
  wrap(async (req, res) => {
    const transactions = await db
      .prepare(
        'SELECT * FROM transactions WHERE group_id = ? AND user_id = ? ORDER BY id DESC LIMIT 100',
      )
      .all(req.group.id, req.user.id);
    res.json({ transactions });
  }),
);

// The app polls this while the member approves the prompt on their phone
router.get(
  '/payments/:id',
  wrap(async (req, res) => {
    const found = await payments.get(req.params.id);
    if (!found || found.group_id !== req.group.id) throw new HttpError(404, 'Payment not found');
    if (found.user_id !== req.user.id && req.member.role !== 'admin') {
      throw new HttpError(403, 'Not your payment');
    }
    res.json({ payment: payments.publicPayment(await payments.refresh(found.id)) });
  }),
);

module.exports = router;
