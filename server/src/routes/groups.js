const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const ledger = require('../ledger');
const { requireAuth, groupContext, requireGroupAdmin } = require('../middleware');
const { HttpError, wrap } = require('../utils');

const router = express.Router();
router.use(requireAuth);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const newCode = () =>
  Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join('');

const groupView = (group, member, cycle) => ({
  id: group.id,
  name: group.name,
  role: member.role,
  interestRate: group.interest_rate,
  loanMultiplier: group.loan_multiplier,
  // Only admins see the code, so they decide who gets invited
  joinCode: member.role === 'admin' ? group.join_code : undefined,
  cycle: { id: cycle.id, number: cycle.number, status: cycle.status, startedAt: cycle.started_at },
});

router.get(
  '/',
  wrap(async (req, res) => {
    const groups = await db
      .prepare(
        `SELECT g.id, g.name, m.role,
         (SELECT COUNT(*) FROM memberships WHERE group_id = g.id) AS members,
         (SELECT number FROM cycles WHERE group_id = g.id ORDER BY number DESC LIMIT 1) AS cycle
       FROM memberships m JOIN groups g ON g.id = m.group_id
       WHERE m.user_id = ? ORDER BY g.name`,
      )
      .all(req.user.id);
    res.json({ groups });
  }),
);

router.post(
  '/',
  wrap(async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (name.length < 3 || name.length > 60)
      throw new HttpError(400, 'Group name must be 3 to 60 characters');
    const percent = Number(req.body.interestPercent ?? config.defaultInterestPercent);
    const multiplier = Number(req.body.loanMultiplier ?? config.defaultLoanMultiplier);
    if (!(percent >= 0 && percent <= 20))
      throw new HttpError(400, 'Monthly interest must be between 0% and 20%');
    if (!(multiplier >= 1 && multiplier <= 10))
      throw new HttpError(400, 'Loan limit must be 1 to 10 times savings');

    const groupId = await db.transaction(async () => {
      let code = newCode();
      while (await db.prepare('SELECT 1 FROM groups WHERE join_code = ?').get(code)) {
        code = newCode();
      }
      const id = Number(
        (
          await db
            .prepare(
              'INSERT INTO groups (name, join_code, interest_rate, loan_multiplier) VALUES (?,?,?,?)',
            )
            .run(name, code, percent / 100, multiplier)
        ).lastInsertRowid,
      );
      await db
        .prepare(`INSERT INTO memberships (group_id, user_id, role) VALUES (?,?,'admin')`)
        .run(id, req.user.id);
      await db.prepare('INSERT INTO cycles (group_id, number) VALUES (?, 1)').run(id);
      return id;
    });
    const group = await db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
    const member = await db
      .prepare('SELECT * FROM memberships WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.user.id);
    const cycle = await db.prepare('SELECT * FROM cycles WHERE group_id = ?').get(groupId);
    res.status(201).json({ group: groupView(group, member, cycle) });
  }),
);

router.post(
  '/join',
  wrap(async (req, res) => {
    const code = String(req.body.code || '')
      .trim()
      .toUpperCase();
    const group = await db.prepare('SELECT * FROM groups WHERE join_code = ?').get(code);
    if (!group) throw new HttpError(404, 'No group has that code. Check it with your group admin.');
    if (
      await db
        .prepare('SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?')
        .get(group.id, req.user.id)
    ) {
      throw new HttpError(409, 'You are already in this group');
    }
    await db
      .prepare('INSERT INTO memberships (group_id, user_id) VALUES (?,?)')
      .run(group.id, req.user.id);
    res.status(201).json({ group: { id: group.id, name: group.name } });
  }),
);

// Everything below is scoped to one group the caller belongs to
const scoped = express.Router();
router.use('/:groupId', groupContext, scoped);

scoped.get('/', (req, res) => res.json({ group: groupView(req.group, req.member, req.cycle) }));

scoped.get(
  '/members',
  wrap(async (req, res) => {
    const memberRows = await db
      .prepare(
        `SELECT u.id, u.name, m.role, m.joined_at FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY u.name`,
      )
      .all(req.group.id);
    const members = await Promise.all(
      memberRows.map(async m => ({
        ...m,
        savings: await ledger.savings(req.group.id, req.cycle.id, m.id),
        loanOutstanding: await ledger.loanOutstanding(req.group.id, m.id),
      })),
    );
    res.json({ members });
  }),
);

// Admins can make other members admins (a group needs a second admin to approve the first one's loan)
scoped.post(
  '/members/:userId/role',
  requireGroupAdmin,
  wrap(async (req, res) => {
    const role = req.body.role;
    if (!['admin', 'member'].includes(role))
      throw new HttpError(400, 'Role must be admin or member');
    const target = await db
      .prepare('SELECT * FROM memberships WHERE group_id = ? AND user_id = ?')
      .get(req.group.id, req.params.userId);
    if (!target) throw new HttpError(404, 'Member not found');
    if (role === 'member') {
      const admins = (
        await db
          .prepare(`SELECT COUNT(*) c FROM memberships WHERE group_id = ? AND role = 'admin'`)
          .get(req.group.id)
      ).c;
      if (target.role === 'admin' && admins <= 1)
        throw new HttpError(400, 'A group needs at least one admin');
    }
    await db.prepare('UPDATE memberships SET role = ? WHERE id = ?').run(role, target.id);
    res.json({ message: 'Role updated' });
  }),
);

scoped.use('/', require('./reports'));
scoped.use('/money', require('./money'));
scoped.use('/loans', require('./loans'));
scoped.use('/feedback', require('./feedback'));
scoped.use('/shareout', require('./shareout'));

module.exports = router;
