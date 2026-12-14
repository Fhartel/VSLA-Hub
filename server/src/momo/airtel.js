/**
 * Airtel Africa Open API collections client. Airtel credentials are provisioned in the
 * Airtel developer portal and must be configured on the server, never in the app.
 */
const { airtel } = require('../config');

if (!airtel.clientId || !airtel.clientSecret) {
  throw new Error(
    'Airtel Money needs AIRTEL_CLIENT_ID and AIRTEL_CLIENT_SECRET in server/.env.',
  );
}

let token;
let tokenExpires = 0;

const fail = (message, definitive) => Object.assign(new Error(message), { definitive });

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  } catch (error) {
    throw fail(`Could not reach Airtel Money: ${error.message}`, false);
  }
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { response, body };
}

async function getToken(force = false) {
  if (!force && token && tokenExpires > Date.now() + 60000) return token;
  const { response, body } = await request(`${airtel.baseUrl}/auth/oauth2/token`, {
    method: 'POST',
    headers: { Accept: '*/*', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: airtel.clientId,
      client_secret: airtel.clientSecret,
      grant_type: 'client_credentials',
    }),
  });
  if (!response.ok || !body?.access_token) {
    throw fail(`Airtel token request failed (${response.status})`, response.status >= 400 && response.status < 500);
  }
  token = body.access_token;
  tokenExpires = Date.now() + (Number(body.expires_in) || 3600) * 1000;
  return token;
}

async function apiRequest(method, path, body, retry = true) {
  const accessToken = await getToken();
  const { response, body: result } = await request(`${airtel.baseUrl}${path}`, {
    method,
    headers: {
      Accept: '*/*',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'X-Country': airtel.country,
      'X-Currency': airtel.currency,
    },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401 && retry) {
    await getToken(true);
    return apiRequest(method, path, body, false);
  }
  return { response, body: result };
}

async function start(direction, { phone, amount, reference }) {
  if (direction !== 'in') {
    throw fail('Airtel Money disbursements are not configured; use MTN for withdrawals and payouts.', true);
  }
  const msisdn = phone.replace(/^256/, '');
  if (!/^\d{9}$/.test(msisdn)) throw fail('Airtel Money requires a valid Ugandan mobile number.', true);

  const { response, body } = await apiRequest('POST', '/merchant/v1/payments/', {
    reference,
    subscriber: { country: airtel.country, currency: airtel.currency, msisdn },
    transaction: { amount: Number(amount), id: reference },
  });
  if (!response.ok) {
    const detail = body?.status?.message || body?.message || '';
    throw fail(`Airtel refused the payment request (${response.status}) ${detail}`.trim(), response.status >= 400 && response.status < 500);
  }
  const responseCode = String(body?.status?.response_code || '').toUpperCase();
  const acceptedResponseCode =
    responseCode === 'DP00900001001' || responseCode === 'DP00900001006';
  if (body?.status?.success === false || (responseCode && !acceptedResponseCode)) {
    const detail = body?.status?.message || body?.message || 'Payment rejected';
    throw fail(`Airtel refused the payment request: ${detail}`, true);
  }
  const accepted =
    body?.status?.success === true ||
    String(body?.status?.code) === '200' ||
    acceptedResponseCode;
  if (!accepted) {
    const detail = body?.status?.message || body?.message || 'Airtel returned an unrecognized response';
    throw fail(`Airtel collection response is uncertain: ${detail}`, false);
  }
}

async function status(_direction, reference) {
  const { response, body } = await apiRequest(
    'GET',
    `/standard/v1/payments/${encodeURIComponent(reference)}`,
  );
  if (response.status === 404) return { status: 'PENDING' };
  if (!response.ok) throw new Error(`Airtel status check failed (${response.status})`);

  const value = String(body?.data?.transaction?.status || '').toUpperCase();
  if (value === 'TS' || value === 'SUCCESSFUL') return { status: 'SUCCESSFUL' };
  if (value === 'TF' || value === 'FAILED') {
    return {
      status: 'FAILED',
      reason: body?.data?.transaction?.message || body?.status?.message || 'Payment declined',
    };
  }
  if (value === 'TIP' || value === 'PENDING' || value === 'IN_PROGRESS') {
    return { status: 'PENDING' };
  }
  throw new Error('Airtel returned an unrecognized payment status');
}

module.exports = { start, status, supports: { in: true, out: false } };
