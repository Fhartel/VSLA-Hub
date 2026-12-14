const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { HttpError, wrap, normalizePhone } = require('../utils');
const { requireAuth } = require('../middleware');

const sign = user => jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d' });
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone });
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function cleanEmail(value) {
  const email = String(value || '')
    .trim()
    .toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  if (email.length > 190) throw new HttpError(400, 'Email must be 190 characters or fewer');
  return email;
}
function checkPassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
}

router.post(
  '/register',
  wrap(async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (name.length < 2) throw new HttpError(400, 'Enter your full name');
    if (name.length > 150) throw new HttpError(400, 'Name must be 150 characters or fewer');
    const email = cleanEmail(req.body.email);
    const phone = normalizePhone(req.body.phone);
    checkPassword(req.body.password);

    if (await db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      throw new HttpError(409, 'An account with this email already exists');
    }
    const info = await db
      .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?,?,?,?)')
      .run(name, email, phone, bcrypt.hashSync(req.body.password, 10));
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ token: sign(user), user: publicUser(user) });
  }),
);

router.post(
  '/login',
  wrap(async (req, res) => {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
      throw new HttpError(401, 'Incorrect email or password');
    }
    res.json({ token: sign(user), user: publicUser(user) });
  }),
);

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// Sends a 6-digit code valid for 15 minutes.
// DEV: the code is printed in the server console and returned as devCode.
// PRODUCTION: send it by email/SMS here instead and never return it.
router.post(
  '/forgot-password',
  wrap(async (req, res) => {
    const email = cleanEmail(req.body.email);
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const body = { message: 'If that email is registered, a reset code has been sent.' };
    if (user) {
      const code = String(crypto.randomInt(100000, 1000000));
      await db
        .prepare('UPDATE users SET reset_hash = ?, reset_expires = ? WHERE id = ?')
        .run(sha(code), Date.now() + 15 * 60 * 1000, user.id);
      console.log(`[DEV] Password reset code for ${email}: ${code}`);
      if (!config.isProd) body.devCode = code;
    }
    res.json(body);
  }),
);

router.post(
  '/reset-password',
  wrap(async (req, res) => {
    const email = cleanEmail(req.body.email);
    checkPassword(req.body.newPassword);
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const valid =
      user &&
      user.reset_hash &&
      user.reset_expires > Date.now() &&
      user.reset_hash === sha(String(req.body.code || '').trim());
    if (!valid) throw new HttpError(400, 'That code is invalid or has expired');
    await db
      .prepare(
        'UPDATE users SET password_hash = ?, reset_hash = NULL, reset_expires = NULL WHERE id = ?',
      )
      .run(bcrypt.hashSync(req.body.newPassword, 10), user.id);
    res.json({ message: 'Password updated. You can log in now.' });
  }),
);

module.exports = router;
