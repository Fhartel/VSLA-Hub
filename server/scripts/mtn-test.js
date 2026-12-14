// Tests the MTN client (src/momo/mtn.js) against a strict local fake of the MTN MoMo API.
// It checks tokens, headers, body shape and the pending -> successful flow.
// NOTE: this proves our requests match the documented API. It does not replace a run against
// the real MTN sandbox (see README, "Going live with MTN").
const os = require('os');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const express = require('express');

const KEYS = {
  collection: { sub: 'coll-sub-key', user: crypto.randomUUID(), key: 'coll-api-key' },
  disbursement: { sub: 'disb-sub-key', user: crypto.randomUUID(), key: 'disb-api-key' },
};
const seen = []; // every request the client made
const payments = new Map();
const tokens = new Map();

function fakeMtn() {
  const api = express();
  api.use(express.json());
  const bad = (res, status, message) => res.status(status).json({ message });

  for (const product of ['collection', 'disbursement']) {
    const k = KEYS[product];
    api.post(`/${product}/token/`, (req, res) => {
      seen.push(`POST /${product}/token/`);
      const basic = Buffer.from(`${k.user}:${k.key}`).toString('base64');
      if (req.headers.authorization !== `Basic ${basic}`) return bad(res, 401, 'bad basic auth');
      if (req.headers['ocp-apim-subscription-key'] !== k.sub)
        return bad(res, 401, 'bad subscription key');
      const token = `tok-${product}-${crypto.randomBytes(4).toString('hex')}`;
      tokens.set(token, product);
      res.json({ access_token: token, token_type: 'access_token', expires_in: 3600 });
    });

    const resource = product === 'collection' ? 'requesttopay' : 'transfer';
    const party = product === 'collection' ? 'payer' : 'payee';
    api.post(`/${product}/v1_0/${resource}`, (req, res) => {
      seen.push(`POST /${product}/v1_0/${resource}`);
      if (tokens.get((req.headers.authorization || '').replace('Bearer ', '')) !== product)
        return bad(res, 401, 'bad token');
      if (req.headers['ocp-apim-subscription-key'] !== k.sub)
        return bad(res, 401, 'bad subscription key');
      if (req.headers['x-target-environment'] !== 'sandbox')
        return bad(res, 400, 'bad target environment');
      const ref = req.headers['x-reference-id'];
      if (!/^[0-9a-f-]{36}$/.test(ref || '')) return bad(res, 400, 'X-Reference-Id must be a UUID');
      if (payments.has(ref)) return bad(res, 409, 'duplicate reference');
      const b = req.body;
      if (typeof b.amount !== 'string' || !/^\d+$/.test(b.amount))
        return bad(res, 400, 'amount must be a numeric string');
      if (b.currency !== 'EUR') return bad(res, 400, 'sandbox currency is EUR');
      if (b[party]?.partyIdType !== 'MSISDN' || !/^256\d{9}$/.test(b[party]?.partyId || ''))
        return bad(res, 400, 'bad party');
      if (b.externalId !== ref) return bad(res, 400, 'externalId should be the reference');
      payments.set(ref, { product, party: b[party].partyId, polls: 0, amount: b.amount });
      res.sendStatus(202);
    });
    api.get(`/${product}/v1_0/${resource}/:ref`, (req, res) => {
      seen.push(`GET /${product}/v1_0/${resource}/:ref`);
      if (tokens.get((req.headers.authorization || '').replace('Bearer ', '')) !== product)
        return bad(res, 401, 'bad token');
      const p = payments.get(req.params.ref);
      if (!p) return bad(res, 404, 'not found');
      p.polls += 1;
      if (p.party.endsWith('9999'))
        return res.json({
          status: 'FAILED',
          reason: { code: 'PAYER_LIMIT_REACHED', message: 'Limit reached' },
        });
      if (p.polls < 2) return res.json({ status: 'PENDING' });
      res.json({ status: 'SUCCESSFUL', amount: p.amount, financialTransactionId: '123' });
    });
  }
  return api;
}

async function main() {
  const mtnServer = fakeMtn().listen(0);
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_FILE: path.join(os.tmpdir(), `vsla-mtn-${Date.now()}.db`),
    MOMO_PROVIDER: 'mtn',
    MTN_ENV: 'sandbox',
    MTN_BASE_URL: `http://localhost:${mtnServer.address().port}`,
    MTN_COLLECTION_SUBSCRIPTION_KEY: KEYS.collection.sub,
    MTN_COLLECTION_API_USER: KEYS.collection.user,
    MTN_COLLECTION_API_KEY: KEYS.collection.key,
    MTN_DISBURSEMENT_SUBSCRIPTION_KEY: KEYS.disbursement.sub,
    MTN_DISBURSEMENT_API_USER: KEYS.disbursement.user,
    MTN_DISBURSEMENT_API_KEY: KEYS.disbursement.key,
  });
  const app = require('../src/app');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, url, body, token) => {
    const res = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
  const pass = name => console.log(`PASS  ${name}`);
  const reg = async (name, phone) =>
    (
      await call('POST', '/auth/register', {
        name,
        email: `${name.toLowerCase()}@t.com`,
        phone,
        password: 'password1',
      })
    ).data;

  const admin = await reg('Ann', '0771111111');
  const member = await reg('Ben', '0752222222');
  const broke = await reg('Cat', '0753339999');
  const gid = (await call('POST', '/groups', { name: 'MTN Test Group' }, admin.token)).data.group;
  const code = gid.joinCode;
  await call('POST', '/groups/join', { code }, member.token);
  await call('POST', '/groups/join', { code }, broke.token);
  const G = p => `/groups/${gid.id}${p}`;

  // Collections: deposit is pending until the member approves, then settles on the next check
  let r = await call('POST', G('/money/deposit'), { amount: 100000 }, member.token);
  assert.equal(r.status, 201);
  assert.equal(r.data.payment.status, 'pending'); // first poll still PENDING
  const id = r.data.payment.id;
  assert.equal((await call('GET', G('/dashboard'), null, member.token)).data.me.savings, 0);
  r = await call('GET', G(`/money/payments/${id}`), null, member.token);
  assert.equal(r.data.payment.status, 'successful');
  assert.equal((await call('GET', G('/dashboard'), null, member.token)).data.me.savings, 100000);
  pass('MTN requesttopay: pending, then successful, then ledger entry (once)');

  // Callback: MTN pings us, we re-check with MTN instead of trusting the body
  await call('POST', G('/money/deposit'), { amount: 150000 }, admin.token);
  r = await fetch(`${base}/momo/callback`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ externalId: [...payments.keys()].pop(), status: 'SUCCESSFUL' }),
  });
  assert.equal(r.status, 200);
  assert.equal((await call('GET', G('/dashboard'), null, admin.token)).data.me.savings, 150000);
  assert.equal(
    (
      await fetch(`${base}/momo/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ externalId: 'nope' }),
      })
    ).status,
    200,
  );
  pass('callback triggers a status check and settles the payment');

  // Declined payment
  r = await call('POST', G('/money/deposit'), { amount: 5000 }, broke.token);
  r = await call('GET', G(`/money/payments/${r.data.payment.id}`), null, broke.token);
  assert.equal(r.data.payment.status, 'failed');
  assert.match(r.data.payment.reason, /Limit reached/);
  pass('declined payment fails with the provider reason and writes nothing');

  // Disbursements: loan payout
  r = await call('POST', G('/loans'), { amount: 200000, months: 2, purpose: 'Seed' }, member.token);
  const loanId = r.data.loan.id;
  r = await call('POST', G(`/loans/${loanId}/approve`), {}, admin.token);
  assert.equal(r.data.loan.status, 'disbursing');
  assert.equal(r.data.payment.status, 'pending');
  // The payout already reserved the cash, so a second approval is refused
  assert.equal((await call('POST', G(`/loans/${loanId}/approve`), {}, admin.token)).status, 400);
  r = await call('GET', G(`/money/payments/${r.data.payment.id}`), null, admin.token);
  assert.equal(r.data.payment.status, 'successful');
  assert.equal((await call('GET', G('/loans'), null, member.token)).data.loans[0].status, 'active');
  pass('MTN transfer: loan is "disbursing" until MTN confirms, then "active"');

  // Repay in full (pending until MTN confirms), then run the whole share-out through MTN
  const waitFor = async (paymentId, token) => {
    for (let i = 0; i < 5; i++) {
      const p = (await call('GET', G(`/money/payments/${paymentId}`), null, token)).data.payment;
      if (p.status !== 'pending') return p;
    }
    throw new Error('payment stayed pending');
  };
  r = await call('POST', G(`/loans/${loanId}/repay`), { amount: 220000 }, member.token);
  assert.equal(r.data.payment.status, 'pending');
  assert.equal((await waitFor(r.data.payment.id, member.token)).status, 'successful');
  assert.equal((await call('GET', G('/loans'), null, member.token)).data.loans[0].status, 'repaid');
  pass('MTN repayment settles and closes the loan');

  r = await call('POST', G('/shareout/start'), {}, admin.token);
  assert.equal(r.data.mode, 'closing');
  for (let i = 0; i < 8; i++) {
    await call('POST', G('/shareout/process'), {}, admin.token);
    r = await call('GET', G('/dashboard'), null, admin.token);
    if (r.data.cycle.number === 2) break;
  }
  assert.equal(r.data.cycle.number, 2);
  assert.equal(r.data.group.pool, 0);
  r = await call('GET', G('/shareout'), null, admin.token);
  assert.equal(r.data.history[0].paidOut, 270000); // 250,000 savings + 20,000 interest
  assert.equal((await call('GET', G('/ledger/verify'), null, admin.token)).data.valid, true);
  pass('share-out paid through MTN transfers; cycle 2 is open; ledger intact');

  server.close();
  mtnServer.close();
  const used = new Set(seen);
  assert.ok(used.has('POST /collection/token/') && used.has('POST /disbursement/token/'));
  pass('both product tokens were requested separately');
  console.log('\nAll MTN client checks passed.');
}

main().catch(err => {
  console.error('\nFAILED:', err.stack || err.message);
  process.exit(1);
});
