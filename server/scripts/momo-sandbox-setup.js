/**
 * Creates MTN MoMo SANDBOX API users and keys, then prints the lines to paste into server/.env.
 *
 * 1. Sign up at https://momodeveloper.mtn.com and subscribe to the Collections and
 *    Disbursements products. Each gives you a "primary key" (the subscription key).
 * 2. Run:
 *      MTN_COLLECTION_SUBSCRIPTION_KEY=xxxx MTN_DISBURSEMENT_SUBSCRIPTION_KEY=yyyy npm run momo:sandbox
 *
 * This is for the sandbox only. Production credentials come from MTN after go-live approval.
 */
const crypto = require('crypto');

const BASE = process.env.MTN_BASE_URL || 'https://sandbox.momodeveloper.mtn.com';

async function provision(label, subscriptionKey) {
  if (!subscriptionKey) {
    console.error(`Missing MTN_${label}_SUBSCRIPTION_KEY`);
    process.exit(1);
  }
  const user = crypto.randomUUID();
  const headers = {
    'Ocp-Apim-Subscription-Key': subscriptionKey,
    'X-Reference-Id': user,
    'Content-Type': 'application/json',
  };

  let res = await fetch(`${BASE}/v1_0/apiuser`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ providerCallbackHost: process.env.MTN_CALLBACK_HOST || 'example.com' }),
  });
  if (res.status !== 201)
    throw new Error(`${label}: create API user failed (${res.status}) ${await res.text()}`);

  res = await fetch(`${BASE}/v1_0/apiuser/${user}/apikey`, { method: 'POST', headers });
  if (!res.ok)
    throw new Error(`${label}: create API key failed (${res.status}) ${await res.text()}`);
  const { apiKey } = await res.json();

  return [
    `MTN_${label}_SUBSCRIPTION_KEY=${subscriptionKey}`,
    `MTN_${label}_API_USER=${user}`,
    `MTN_${label}_API_KEY=${apiKey}`,
  ];
}

(async () => {
  const lines = [
    'MOMO_PROVIDER=mtn',
    'MTN_ENV=sandbox',
    ...(await provision('COLLECTION', process.env.MTN_COLLECTION_SUBSCRIPTION_KEY)),
    ...(await provision('DISBURSEMENT', process.env.MTN_DISBURSEMENT_SUBSCRIPTION_KEY)),
  ];
  console.log('\nPaste these into server/.env (replace the old MTN lines):\n');
  console.log(lines.join('\n'));
  console.log(
    '\nSandbox tips: amounts are in EUR, and any MSISDN works for approvals in the sandbox.',
  );
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
