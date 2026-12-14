const router = require('express').Router();
const db = require('../db');
const { HttpError, wrap } = require('../utils');

router.post(
  '/',
  wrap(async (req, res) => {
    const subject = String(req.body.subject || '').trim();
    const message = String(req.body.message || '').trim();
    const rating = req.body.rating == null ? null : Number(req.body.rating);
    if (subject.length < 3 || subject.length > 150) {
      throw new HttpError(400, 'Subject must be between 3 and 150 characters');
    }
    if (message.length < 5) throw new HttpError(400, 'Message must be at least 5 characters');
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      throw new HttpError(400, 'Rating must be 1 to 5');
    }
    await db
      .prepare(
        'INSERT INTO feedback (group_id, user_id, subject, message, rating) VALUES (?,?,?,?,?)',
      )
      .run(req.group.id, req.user.id, subject, message, rating);
    res.status(201).json({ message: 'Thank you. Your feedback was sent to the group admins.' });
  }),
);

router.get(
  '/',
  wrap(async (req, res) => {
    const base = `SELECT f.*, u.name AS member_name FROM feedback f JOIN users u ON u.id = f.user_id WHERE f.group_id = ?`;
    const feedback =
      req.member.role === 'admin'
        ? await db.prepare(`${base} ORDER BY f.id DESC LIMIT 100`).all(req.group.id)
        : await db
            .prepare(`${base} AND f.user_id = ? ORDER BY f.id DESC LIMIT 100`)
            .all(req.group.id, req.user.id);
    res.json({ feedback });
  }),
);

module.exports = router;
