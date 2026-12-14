const os = require('os');
const app = require('./app');
const config = require('./config');
const payments = require('./payments');
const db = require('./db');

async function start() {
  await db.ready;
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`VSLA API running on http://localhost:${config.port}/api/health`);
    console.log(`Database: ${config.database.driver}`);
    console.log(`Mobile money provider: ${config.momoProvider}`);
    const lan = Object.values(os.networkInterfaces())
      .flat()
      .filter(i => i.family === 'IPv4' && !i.internal)
      .map(i => i.address);
    if (lan.length) {
      console.log('To test from a phone browser, open one of:');
      lan.forEach(ip => console.log(`  http://${ip}:${config.port}/api/health`));
    }
  });
}

start().catch(error => {
  console.error('[startup] Could not initialize database:', error.message);
  process.exitCode = 1;
});

// Safety net: re-check payments nobody is polling any more
setInterval(
  () => payments.reconcile().catch(err => console.error('[reconcile]', err.message)),
  30000,
);
