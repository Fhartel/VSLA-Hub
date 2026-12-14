const config = require('./config');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Forwards errors from async route handlers to the error middleware
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function parseAmount(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < config.minAmount || n > config.maxAmount) {
    throw new HttpError(
      400,
      `Amount must be a whole number between ${config.minAmount.toLocaleString()} and ${config.maxAmount.toLocaleString()}`,
    );
  }
  return n;
}

// Accepts 07XXXXXXXX, +2567XXXXXXXX or 2567XXXXXXXX -> 2567XXXXXXXX (the format MTN expects)
function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(digits)) return `256${digits.slice(1)}`;
  if (/^256\d{9}$/.test(digits)) return digits;
  throw new HttpError(400, 'Enter a valid Ugandan phone number, e.g. 0771234567');
}

// Splits `total` across `weights` using whole shillings. Largest remainders get the leftover
// shillings, so the parts always add up to exactly `total`. BigInt avoids overflow.
function allocate(total, weights) {
  const W = weights.reduce((a, w) => a + BigInt(w), 0n);
  if (W === 0n) return weights.map(() => 0);
  const T = BigInt(total);
  const parts = weights.map(w => (T * BigInt(w)) / W);
  const rems = weights.map(w => (T * BigInt(w)) % W);
  let left = T - parts.reduce((a, p) => a + p, 0n);
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => (rems[b] > rems[a] ? 1 : rems[b] < rems[a] ? -1 : a - b));
  for (const i of order) {
    if (left <= 0n) break;
    parts[i] += 1n;
    left -= 1n;
  }
  return parts.map(Number);
}

module.exports = { HttpError, wrap, parseAmount, normalizePhone, allocate };
