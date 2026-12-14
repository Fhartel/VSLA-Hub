const os = require('os');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const Database = require('better-sqlite3');

const file = path.join(os.tmpdir(), `vsla-provider-migration-${Date.now()}.db`);
const legacy = new Database(file);
legacy.exec(`
  CREATE TABLE payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    cycle_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    actor_id INTEGER,
    loan_id INTEGER,
    purpose TEXT NOT NULL,
    direction TEXT NOT NULL,
    amount INTEGER NOT NULL,
    phone TEXT NOT NULL,
    reference TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    settled_at TEXT
  );
`);
legacy.prepare(
  `INSERT INTO payments (group_id, cycle_id, user_id, purpose, direction, amount, phone, reference)
   VALUES (1, 1, 1, 'deposit', 'in', 1000, '256771234567', 'legacy-pending')`,
).run();
legacy.close();

process.env.DB_FILE = file;
process.env.MOMO_PROVIDER = 'multi';
const db = require('../src/db');
try {
  const columns = db.prepare('PRAGMA table_info(payments)').all().map(row => row.name);
  assert.ok(columns.includes('provider'));
  assert.equal(
    db.prepare('SELECT provider FROM payments WHERE reference = ?').get('legacy-pending').provider,
    'mtn',
  );
  console.log('PASS  legacy pending payments migrate to the MTN provider');
} finally {
  db.close();
  for (const suffix of ['', '-shm', '-wal']) {
    const target = `${file}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
}
