// End-to-end check of groups, cycles, loans, payments and share-out using the mock mobile money
// provider on a throwaway database. Run: npm test
const os = require('os');
const path = require('path');
const assert = require('assert');

process.env.NODE_ENV = 'test';
process.env.MOMO_PROVIDER = 'mock';
process.env.DB_FILE = path.join(os.tmpdir(), `vsla-test-${Date.now()}.db`);

const app = require('../src/app');

async function main() {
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
  const register = async (name, phone) =>
    (
      await call('POST', '/auth/register', {
        name,
        email: `${name.split(' ')[0].toLowerCase()}@test.com`,
        phone,
        password: 'password1',
      })
    ).data;

  let r = await call('POST', '/auth/register', {
    name: 'N'.repeat(151),
    email: 'long-name@test.com',
    phone: '0771111111',
    password: 'password1',
  });
  assert.equal(r.status, 400);
  pass('registration respects the database name limit');

  const grace = await register('Grace Admin', '0771111111');
  const peter = await register('Peter Member', '0752222222');
  const mary = await register('Mary Slowpay', '0753338888'); // mock: slow to approve prompts
  assert.ok(grace.token && peter.token && mary.token);
  pass('three users register');

  // ---------- groups ----------
  r = await call(
    'POST',
    '/groups',
    { name: 'Kitgum Farmers', interestPercent: 5, loanMultiplier: 3 },
    grace.token,
  );
  assert.equal(r.status, 201);
  assert.equal(r.data.group.role, 'admin');
  const gid = r.data.group.id;
  const code = r.data.group.joinCode;
  assert.equal(r.data.group.cycle.number, 1);
  pass('create group (creator is admin, cycle 1 opens)');

  assert.equal((await call('POST', '/groups/join', { code: 'WRONG1' }, peter.token)).status, 404);
  assert.equal((await call('POST', '/groups/join', { code }, peter.token)).status, 201);
  assert.equal(
    (await call('POST', '/groups/join', { code: code.toLowerCase() }, mary.token)).status,
    201,
  );
  assert.equal((await call('POST', '/groups/join', { code }, peter.token)).status, 409);
  pass('join with code (case-insensitive, no double joins)');

  r = await call('POST', '/groups', { name: 'Other Group' }, peter.token);
  const otherId = r.data.group.id;
  assert.equal((await call('GET', `/groups/${otherId}/dashboard`, null, grace.token)).status, 404);
  assert.equal(
    (await call('GET', `/groups/${gid}`, null, peter.token)).data.group.joinCode,
    undefined,
  );
  pass('groups are isolated; members cannot see the join code');

  const G = p => `/groups/${gid}${p}`;

  // ---------- deposits ----------
  r = await call('GET', G('/money/providers'), null, peter.token);
  assert.deepEqual(
    r.data.providers.map(p => p.id),
    ['mock'],
  );
  assert.equal(
    (await call('POST', G('/money/deposit'), { amount: 1000, provider: 'airtel' }, peter.token))
      .status,
    400,
  );
  r = await call('POST', G('/money/deposit'), { amount: 100000 }, peter.token);
  assert.equal(r.status, 201);
  assert.equal(r.data.payment.status, 'successful');
  r = await call('POST', G('/money/deposit'), { amount: 150000 }, grace.token);
  assert.equal(r.data.payment.status, 'successful');
  pass('deposits settle immediately with the mock provider');

  r = await call('POST', G('/money/deposit'), { amount: 50000 }, mary.token);
  assert.equal(r.data.payment.status, 'pending');
  const payId = r.data.payment.id;
  assert.equal((await call('POST', G('/money/deposit'), { amount: 1000 }, mary.token)).status, 409);
  let last;
  for (let i = 0; i < 4; i++)
    last = (await call('GET', G(`/money/payments/${payId}`), null, mary.token)).data.payment;
  assert.equal(last.status, 'successful');
  assert.equal((await call('GET', G('/dashboard'), null, mary.token)).data.me.savings, 50000);
  const memberDeposits = await call('GET', G('/money/deposits'), null, peter.token);
  assert.equal(memberDeposits.data.deposits.length, 1);
  assert.equal(memberDeposits.data.deposits[0].member_name, 'Peter Member');
  const adminDeposits = await call('GET', G('/money/deposits'), null, grace.token);
  assert.equal(adminDeposits.data.deposits.length, 3);
  assert.ok(adminDeposits.data.deposits.every(d => d.provider === 'mock' && d.paid_from_phone));
  const memberLedger = await call('GET', G('/ledger'), null, peter.token);
  assert.ok(memberLedger.data.entries.every(e => e.member_name === 'Peter Member'));
  assert.equal(memberLedger.data.groupTotals.deposits, 300000);
  assert.equal((await call('GET', G('/ledger'), null, grace.token)).data.entries.length, 3);
  const memberSavingsCalendar = await call('GET', G('/savings-calendar'), null, peter.token);
  const adminSavingsCalendar = await call('GET', G('/savings-calendar'), null, grace.token);
  assert.equal(memberSavingsCalendar.status, 200);
  assert.equal(adminSavingsCalendar.status, 200);
  assert.equal(
    memberSavingsCalendar.data.days.reduce((total, day) => total + day.amount, 0),
    100000,
  );
  assert.equal(
    adminSavingsCalendar.data.days.reduce((total, day) => total + day.amount, 0),
    300000,
  );
  assert.ok(memberSavingsCalendar.data.days.every(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date)));
  pass('deposit records are tagged to members; only admins see the full deposit register');
  pass('savings calendar shows daily deposits with role-based visibility');
  pass('slow payment stays pending, blocks duplicates, then settles once');

  const memberWithdrawal = await call('POST', G('/money/withdraw'), { amount: 1000 }, peter.token);
  const adminWithdrawal = await call('POST', G('/money/withdraw'), { amount: 1000 }, grace.token);
  assert.equal(memberWithdrawal.status, 403);
  assert.equal(adminWithdrawal.status, 403);
  assert.match(memberWithdrawal.data.error, /Direct savings withdrawals are disabled/);
  pass('direct savings withdrawals are disabled for members and admins');

  // ---------- loans ----------
  r = await call(
    'POST',
    G('/loans'),
    { amount: 10000, months: 3, purpose: 'P'.repeat(256) },
    peter.token,
  );
  assert.equal(r.status, 400);

  r = await call(
    'POST',
    G('/loans'),
    { amount: 400000, months: 3, purpose: 'Buy seed' },
    peter.token,
  );
  assert.equal(r.status, 400);
  r = await call(
    'POST',
    G('/loans'),
    { amount: 200000, months: 2, purpose: 'Seed and fertiliser' },
    peter.token,
  );
  assert.equal(r.data.loan.total_due, 220000);
  const loanId = r.data.loan.id;
  assert.equal((await call('POST', G(`/loans/${loanId}/approve`), {}, peter.token)).status, 403);
  r = await call('POST', G(`/loans/${loanId}/approve`), {}, grace.token);
  assert.equal(r.status, 200);
  assert.equal(r.data.loan.status, 'active');
  pass('loan: limit enforced, admin approves, payout settles');

  r = await call('POST', G(`/loans/${loanId}/repay`), { amount: 220000 }, peter.token);
  assert.equal(r.data.payment.status, 'successful');
  r = await call('GET', G('/loans'), null, peter.token);
  assert.equal(r.data.loans[0].status, 'repaid');
  pass('full repayment closes the loan');

  // declined payment
  const declined = await register('Dan Declined', '0759999999');
  await call('POST', '/groups/join', { code }, declined.token);
  r = await call('POST', G('/money/deposit'), { amount: 5000 }, declined.token);
  assert.equal(r.data.payment.status, 'failed');
  assert.equal((await call('GET', G('/dashboard'), null, declined.token)).data.me.savings, 0);
  pass('declined payment writes nothing to the ledger');

  // ---------- share-out ----------
  r = await call('GET', G('/shareout'), null, peter.token);
  assert.equal(r.data.mode, 'preview');
  const { totals, rows } = r.data.plan;
  assert.equal(totals.savings, 300000);
  assert.equal(totals.interest, 20000);
  assert.equal(totals.cash, 320000);
  assert.equal(totals.paidOut, 320000);
  assert.equal(rows.find(member => member.name === 'Dan Declined').savings, 0);
  const memberList = await call('GET', G('/members'), null, peter.token);
  assert.equal(memberList.data.members.find(member => member.name === 'Dan Declined').savings, 0);
  const byName = Object.fromEntries(rows.map(x => [x.name, x.net]));
  assert.equal(byName['Peter Member'], 106667);
  assert.equal(byName['Mary Slowpay'], 53333);
  assert.equal(byName['Grace Admin'], 160000);
  pass('share-out preview includes zero-savings members and balances payouts to available cash');

  assert.equal((await call('POST', G('/shareout/start'), {}, peter.token)).status, 403);
  r = await call('POST', G('/shareout/start'), {}, grace.token);
  assert.equal(r.data.mode, 'closing');
  assert.equal(
    (await call('POST', G('/money/deposit'), { amount: 1000 }, peter.token)).status,
    409,
  );
  pass('starting share-out pauses money movements');

  // Mary's phone is slow, so her payout may need a second round
  for (let i = 0; i < 4; i++) r = await call('POST', G('/shareout/process'), {}, grace.token);
  r = await call('GET', G('/dashboard'), null, grace.token);
  assert.equal(r.data.cycle.number, 2);
  assert.equal(r.data.cycle.status, 'open');
  const nextCycleCalendar = await call('GET', G('/savings-calendar'), null, grace.token);
  assert.deepEqual(nextCycleCalendar.data.days, []);
  assert.equal(r.data.me.savings, 0);
  assert.equal(r.data.group.pool, 0);
  pass('everyone paid -> cycle 1 closed, cycle 2 opened, savings and cash reset');

  r = await call('GET', G('/shareout'), null, peter.token);
  assert.equal(r.data.history[0].number, 1);
  assert.equal(r.data.history[0].paidOut, 320000);
  r = await call('GET', G('/ledger/verify'), null, peter.token);
  assert.equal(r.data.valid, true);
  pass(`ledger chain intact (${r.data.checked} entries)`);

  // ---------- share-out with an unpaid loan ----------
  r = await call('POST', G('/money/deposit'), { amount: 100000 }, peter.token);
  await call('POST', G('/money/deposit'), { amount: 100000 }, grace.token);
  r = await call(
    'POST',
    `/groups/${gid}/members/${peter.user.id}/role`,
    { role: 'admin' },
    grace.token,
  );
  assert.equal(r.status, 200);
  r = await call(
    'POST',
    G('/loans'),
    { amount: 100000, months: 1, purpose: 'Stock for shop' },
    grace.token,
  );
  const loan2 = r.data.loan.id;
  r = await call('POST', G(`/loans/${loan2}/approve`), {}, peter.token);
  assert.equal(r.data.loan.status, 'active');
  pass("promoted second admin approves the first admin's loan");

  r = await call('GET', G('/shareout'), null, grace.token);
  const gracePlan = r.data.plan.rows.find(x => x.name === 'Grace Admin');
  assert.equal(gracePlan.owed, 105000);
  // Her savings plus her interest share (102,500) cannot cover 105,000, so 2,500 is written off
  assert.equal(gracePlan.deduction, 102500);
  assert.equal(gracePlan.writtenOff, 2500);
  assert.equal(gracePlan.net, 0);
  assert.equal(r.data.plan.totals.paidOut, r.data.plan.totals.cash);
  await call('POST', G('/shareout/start'), {}, grace.token);
  for (let i = 0; i < 3; i++) await call('POST', G('/shareout/process'), {}, grace.token);
  r = await call('GET', G('/loans'), null, grace.token);
  assert.equal(r.data.loans.find(l => l.id === loan2).status, 'settled');
  r = await call('GET', G('/ledger/verify'), null, grace.token);
  assert.equal(r.data.valid, true);
  pass('unpaid loan is deducted from the payout, shortfall written off, loan settled');

  // ---------- misc ----------
  r = await call('POST', '/auth/forgot-password', { email: 'peter@test.com' });
  r = await call('POST', '/auth/reset-password', {
    email: 'peter@test.com',
    code: r.data.devCode,
    newPassword: 'newpassword1',
  });
  assert.equal(r.status, 200);
  assert.equal(
    (await call('POST', '/auth/login', { email: 'peter@test.com', password: 'newpassword1' }))
      .status,
    200,
  );
  pass('forgot and reset password');
  r = await call(
    'POST',
    G('/feedback'),
    { subject: 'S'.repeat(151), message: 'A valid feedback message', rating: 5 },
    mary.token,
  );
  assert.equal(r.status, 400);
  r = await call(
    'POST',
    G('/feedback'),
    { subject: 'Great app', message: 'Four', rating: 5 },
    mary.token,
  );
  assert.equal(r.status, 400);
  r = await call(
    'POST',
    G('/feedback'),
    { subject: 'Great app', message: 'Great', rating: 5 },
    mary.token,
  );
  assert.equal(r.status, 201);
  r = await call('GET', G('/feedback'), null, mary.token);
  assert.ok(r.data.feedback.some(item => item.subject === 'Great app' && item.message === 'Great'));
  pass('feedback accepts messages of five characters and rejects shorter ones');

  server.close();
  console.log('\nAll checks passed.');
}

main().catch(err => {
  console.error('\nFAILED:', err.stack || err.message);
  process.exit(1);
});
