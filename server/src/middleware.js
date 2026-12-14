const jwt = require('jsonwebtoken');
const db = require('./db');
const config = require('./config');
const { HttpError, wrap } = require('./utils');

const requireAuth = wrap(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Please log in to continue'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(new HttpError(401, 'Your session has expired. Please log in again'));
  }
  const user = await db
    .prepare('SELECT id, name, email, phone FROM users WHERE id = ?')
    .get(payload.sub);
  if (!user) return next(new HttpError(401, 'Your session has expired. Please log in again'));
  req.user = user;
  next();
});

// For every /api/groups/:groupId/... route: the caller must belong to that group.
const groupContext = wrap(async (req, res, next) => {
  const groupId = Number(req.params.groupId);
  const group = await db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  const member =
    group &&
    (await db
      .prepare('SELECT * FROM memberships WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.user.id));
  if (!group || !member) return next(new HttpError(404, 'Group not found'));
  req.group = group;
  req.member = member;
  req.cycle = await db
    .prepare('SELECT * FROM cycles WHERE group_id = ? ORDER BY number DESC LIMIT 1')
    .get(groupId);
  next();
});

const requireGroupAdmin = (req, res, next) =>
  req.member.role === 'admin' ? next() : next(new HttpError(403, 'Only group admins can do this'));

const requireOpenCycle = (req, res, next) =>
  req.cycle.status === 'open'
    ? next()
    : next(new HttpError(409, 'A share-out is in progress. Money movements are paused.'));

module.exports = { requireAuth, groupContext, requireGroupAdmin, requireOpenCycle };
