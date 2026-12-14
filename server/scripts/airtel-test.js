const os = require('os');
const path = require('path');
const assert = require('assert');
const express = require('express');

async function main() {
  const requests = new Map();
  let rejectNextCollection = false;
  const fake = express();
  fake.use(express.json());
  fake.post('/auth/oauth2/token', (req, res) => {
    assert.equal(req.body.grant_type, 'client_credentials');
    assert.equal(req.body.client_id, 'airtel-client');
    assert.equal(req.body.client_secret, 'airtel-secret');
    res.json({ access_token: 'airtel-test-token', expires_in: 3600 });
  });
  fake.post('/merchant/v1/payments/', (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer airtel-test-token');
    assert.equal(req.headers['x-country'], 'UG');
    assert.equal(req.headers['x-currency'], 'UGX');
    assert.deepEqual(req.body.subscriber, {
      country: 'UG',
      currency: 'UGX',
      msisdn: '771234567',
    });
    assert.equal(req.body.transaction.amount, 10000);
    requests.set(req.body.transaction.id, 0);
    if (rejectNextCollection) {
      rejectNextCollection = false;
      return res.status(200).json({
        status: {
          code: '200',
          response_code: 'DP00900001005',
          message: 'Payment rejected',
          success: false,
        },
      });
    }
    res.status(200).json({
      status: {
        code: '200',
        response_code: 'DP00900001006',
        message: 'Accepted',
        success: true,
      },
    });
  });
  fake.get('/standard/v1/payments/:reference', (req, res) => {
    const checks = (requests.get(req.params.reference) || 0) + 1;
    requests.set(req.params.reference, checks);
    res.json({
      data: {
        transaction: {
          id: req.params.reference,
          status: checks === 1 ? 'TIP' : 'TS',
        },
      },
    });
  });

  const server = fake.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_FILE: path.join(os.tmpdir(), `vsla-airtel-${Date.now()}.db`),
    MOMO_PROVIDER: 'multi',
    MTN_COLLECTION_SUBSCRIPTION_KEY: 'mtn-collection-sub',
    MTN_COLLECTION_API_USER: 'mtn-collection-user',
    MTN_COLLECTION_API_KEY: 'mtn-collection-key',
    MTN_DISBURSEMENT_SUBSCRIPTION_KEY: 'mtn-disbursement-sub',
    MTN_DISBURSEMENT_API_USER: 'mtn-disbursement-user',
    MTN_DISBURSEMENT_API_KEY: 'mtn-disbursement-key',
    AIRTEL_ENV: 'sandbox',
    AIRTEL_BASE_URL: `http://127.0.0.1:${server.address().port}`,
    AIRTEL_CLIENT_ID: 'airtel-client',
    AIRTEL_CLIENT_SECRET: 'airtel-secret',
    AIRTEL_COUNTRY: 'UG',
    AIRTEL_CURRENCY: 'UGX',
  });

  const app = require('../src/app');
  const api = app.listen(0, '127.0.0.1');
  await new Promise(resolve => api.once('listening', resolve));
  const base = `http://127.0.0.1:${api.address().port}/api`;
  const call = async (method, route, body, token) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };

  try {
    const admin = (
      await call('POST', '/auth/register', {
        name: 'Airtel Admin',
        email: 'airtel-admin@test.com',
        phone: '0771111111',
        password: 'password1',
      })
    ).data;
    const member = (
      await call('POST', '/auth/register', {
        name: 'Airtel Member',
        email: 'airtel-member@test.com',
        phone: '0771234567',
        password: 'password1',
      })
    ).data;
    const group = (
      await call('POST', '/groups', { name: 'Airtel Test Group' }, admin.token)
    ).data.group;
    await call('POST', '/groups/join', { code: group.joinCode }, member.token);

    const providers = await call('GET', `/groups/${group.id}/money/providers`, null, member.token);
    assert.deepEqual(providers.data.providers.map(provider => provider.id), ['mtn', 'airtel']);
    assert.equal(momoDefaultProvider(), 'mtn');

    let response = await call(
      'POST',
      `/groups/${group.id}/money/deposit`,
      { amount: 10000, provider: 'airtel' },
      member.token,
    );
    assert.equal(response.status, 201);
    assert.equal(response.data.payment.provider, 'airtel');
    assert.equal(response.data.payment.status, 'pending');
    response = await call(
      'GET',
      `/groups/${group.id}/money/payments/${response.data.payment.id}`,
      null,
      member.token,
    );
    assert.equal(response.data.payment.status, 'successful');

    const details = await call('GET', `/groups/${group.id}/money/deposits`, null, admin.token);
    assert.equal(details.data.deposits.length, 1);
    assert.equal(details.data.deposits[0].provider, 'airtel');
    assert.equal(details.data.deposits[0].member_name, 'Airtel Member');
    assert.equal(details.data.deposits[0].paid_from_phone, '256771234567');

    rejectNextCollection = true;
    response = await call(
      'POST',
      `/groups/${group.id}/money/deposit`,
      { amount: 10000, provider: 'airtel' },
      member.token,
    );
    assert.equal(response.status, 502);
    const rejectedDetails = await call('GET', `/groups/${group.id}/money/deposits`, null, admin.token);
    assert.equal(rejectedDetails.data.deposits.length, 2);
    assert.equal(rejectedDetails.data.deposits[0].status, 'failed');
    console.log('PASS  Airtel sandbox collection: prompt, provider status, member attribution and admin detail');
    console.log('PASS  Airtel rejected collection response stays out of the savings ledger');
  } finally {
    api.close();
    server.close();
  }
}

function momoDefaultProvider() {
  const momo = require('../src/momo');
  return momo.defaultProvider;
}

main().catch(error => {
  console.error('\nFAILED:', error.stack || error.message);
  process.exitCode = 1;
});
