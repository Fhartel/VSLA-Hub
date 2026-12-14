/**
 * Simulated mobile money for development and tests. Behaviour depends on the phone number:
 *   ends in 9999 -> the payment is declined
 *   ends in 8888 -> stays pending for two status checks (like a member slow to enter their PIN)
 *   anything else -> succeeds on the first check
 */
const config = require('../config');

const requests = new Map();

async function start(direction, { phone, amount, reference }) {
  requests.set(reference, { phone, polls: 0 });
  if (!config.isTest) console.log(`[MOCK MoMo] ${direction} UGX ${amount} ${phone} (${reference})`);
}

async function status(direction, reference) {
  const r = requests.get(reference);
  if (!r) return { status: 'FAILED', reason: 'Mock provider was restarted' };
  r.polls += 1;
  if (r.phone.endsWith('9999')) return { status: 'FAILED', reason: 'Mock: insufficient funds' };
  if (r.phone.endsWith('8888') && r.polls < 3) return { status: 'PENDING' };
  return { status: 'SUCCESSFUL' };
}

module.exports = { start, status };
