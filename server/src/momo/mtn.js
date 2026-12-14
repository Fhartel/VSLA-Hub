/**
 * MTN MoMo Open API client (Collections + Disbursements).
 *
 *   money IN   POST /collection/v1_0/requesttopay      then GET .../requesttopay/{ref}
 *   money OUT  POST /disbursement/v1_0/transfer        then GET .../transfer/{ref}
 *
 * Each product has its own subscription key, API user and API key. Tokens last about an hour and
 * are cached. The payment UUID is sent as X-Reference-Id and as externalId.
 * Docs: https://momodeveloper.mtn.com
 */
const { mtn } = require('../config');

const missing = [];
for (const [prefix, p] of [
  ['COLLECTION', mtn.collection],
  ['DISBURSEMENT', mtn.disbursement],
]) {
  if (!p.subscriptionKey) missing.push(`MTN_${prefix}_SUBSCRIPTION_KEY`);
  if (!p.user) missing.push(`MTN_${prefix}_API_USER`);
  if (!p.apiKey) missing.push(`MTN_${prefix}_API_KEY`);
}
if (missing.length) {
  throw new Error(
    `MOMO_PROVIDER=mtn needs these in server/.env: ${missing.join(', ')}. ` +
      'Run "npm run momo:sandbox" to create sandbox credentials.',
  );
}

const PRODUCTS = {
  in: { path: 'collection', creds: mtn.collection },
  out: { path: 'disbursement', creds: mtn.disbursement },
};
const tokens = {};

const fail = (message, definitive) => Object.assign(new Error(message), { definitive });

async function http(url, options) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  } catch (err) {
    // We do not know whether MTN received it, so this is not a definitive failure
    throw fail(`Could not reach MTN: ${err.message}`, false);
  }
  const text = await res.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, ok: res.ok, body };
}

async function getToken(direction, force = false) {
  const { path, creds } = PRODUCTS[direction];
  const cached = tokens[direction];
  if (!force && cached && cached.expires > Date.now() + 60000) return cached.value;
  const basic = Buffer.from(`${creds.user}:${creds.apiKey}`).toString('base64');
  const r = await http(`${mtn.baseUrl}/${path}/token/`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Ocp-Apim-Subscription-Key': creds.subscriptionKey,
    },
  });
  if (!r.ok)
    throw fail(`MTN token request failed (${r.status})`, r.status >= 400 && r.status < 500);
  tokens[direction] = {
    value: r.body.access_token,
    expires: Date.now() + (Number(r.body.expires_in) || 3600) * 1000,
  };
  return tokens[direction].value;
}

async function authed(direction, method, path, { referenceId, body } = {}, retry = true) {
  const token = await getToken(direction);
  const headers = {
    Authorization: `Bearer ${token}`,
    'X-Target-Environment': mtn.targetEnv,
    'Ocp-Apim-Subscription-Key': PRODUCTS[direction].creds.subscriptionKey,
  };
  if (body) headers['Content-Type'] = 'application/json';
  if (referenceId) headers['X-Reference-Id'] = referenceId;
  if (referenceId && mtn.callbackUrl) headers['X-Callback-Url'] = mtn.callbackUrl;
  const r = await http(`${mtn.baseUrl}${path}`, {
    method,
    headers,
    body: body && JSON.stringify(body),
  });
  if (r.status === 401 && retry) {
    await getToken(direction, true);
    return authed(direction, method, path, { referenceId, body }, false);
  }
  return r;
}

const resource = (direction, reference = '') =>
  direction === 'in'
    ? `/collection/v1_0/requesttopay${reference && `/${reference}`}`
    : `/disbursement/v1_0/transfer${reference && `/${reference}`}`;

async function start(direction, { phone, amount, reference, message }) {
  const party = { partyIdType: 'MSISDN', partyId: phone };
  const body = {
    amount: String(amount),
    currency: mtn.currency,
    externalId: reference,
    [direction === 'in' ? 'payer' : 'payee']: party,
    payerMessage: message.slice(0, 80),
    payeeNote: message.slice(0, 80),
  };
  const r = await authed(direction, 'POST', resource(direction), { referenceId: reference, body });
  if (r.status !== 202) {
    const detail = typeof r.body === 'string' ? r.body : r.body?.message || r.body?.code || '';
    throw fail(
      `MTN refused the request (${r.status}) ${detail}`.trim(),
      r.status >= 400 && r.status < 500,
    );
  }
}

async function status(direction, reference) {
  const r = await authed(direction, 'GET', resource(direction, reference));
  if (r.status === 404) return { status: 'PENDING' };
  if (!r.ok) throw new Error(`MTN status check failed (${r.status})`);
  const s = String(r.body?.status || '').toUpperCase();
  if (s === 'SUCCESSFUL') return { status: 'SUCCESSFUL' };
  if (s === 'PENDING') return { status: 'PENDING' };
  const reason = r.body?.reason;
  return {
    status: 'FAILED',
    reason:
      (typeof reason === 'string' ? reason : reason?.message || reason?.code) || s || 'Declined',
  };
}

module.exports = { start, status };
