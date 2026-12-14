const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const payments = require('./payments');
const { wrap } = require('./utils');

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '100kb' }));

if (!config.isTest) {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () =>
      console.log(
        `${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)`,
      ),
    );
    next();
  });
}

app.get('/api/health', (req, res) =>
  res.json({ ok: true, momo: config.momoProvider, time: new Date().toISOString() }),
);

app.use(
  '/api/auth',
  rateLimit({ windowMs: 15 * 60 * 1000, limit: config.isProd ? 30 : 1000 }),
  require('./routes/auth'),
);
app.use('/api/groups', require('./routes/groups'));

// MTN calls this (PUT or POST) when a payment finishes. We never trust the body: we only use
// its externalId to find the payment, then ask MTN for the real status.
app.all(
  '/api/momo/callback',
  wrap(async (req, res) => {
    const payment =
      req.body?.externalId && (await payments.findByReference(String(req.body.externalId)));
    if (payment) await payments.refresh(payment.id);
    res.sendStatus(200);
  }),
);

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res
    .status(status)
    .json({ error: status === 500 && config.isProd ? 'Server error' : err.message });
});

module.exports = app;
