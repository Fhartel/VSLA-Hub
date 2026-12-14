const router = require('express').Router();
const shareout = require('../shareout');
const payments = require('../payments');
const db = require('../db');
const { requireGroupAdmin } = require('../middleware');
const { HttpError, wrap } = require('../utils');

const latestCycle = groupId =>
  db.prepare('SELECT * FROM cycles WHERE group_id = ? ORDER BY number DESC LIMIT 1').get(groupId);

// Anyone in the group can see the plan: preview while the cycle is open, progress while closing
router.get(
  '/',
  wrap(async (req, res) => {
    if (req.cycle.status === 'closing') await payments.reconcile();
    res.json(await shareout.view(req.group, await latestCycle(req.group.id)));
  }),
);

// Freeze the plan and pause deposits, withdrawals and loans
router.post(
  '/start',
  requireGroupAdmin,
  wrap(async (req, res) => {
    if (req.cycle.status !== 'open') throw new HttpError(409, 'A share-out is already in progress');
    await shareout.start(req.group, req.cycle);
    res.json(await shareout.view(req.group, await latestCycle(req.group.id)));
  }),
);

// Pay every member who is not paid yet. Safe to press again after a failure.
router.post(
  '/process',
  requireGroupAdmin,
  wrap(async (req, res) => {
    if (req.cycle.status !== 'closing') throw new HttpError(409, 'Start the share-out first');
    await shareout.process(req.group, req.cycle);
    res.json(await shareout.view(req.group, await latestCycle(req.group.id)));
  }),
);

// For a member whose phone cannot receive money: the admin hands over cash and records it
router.post(
  '/payouts/:payoutId/paid-in-cash',
  requireGroupAdmin,
  wrap(async (req, res) => {
    if (req.cycle.status !== 'closing') throw new HttpError(409, 'No share-out in progress');
    await shareout.markPaidManually(req.group, req.cycle, req.params.payoutId, req.user);
    res.json(await shareout.view(req.group, await latestCycle(req.group.id)));
  }),
);

module.exports = router;
