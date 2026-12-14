const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { AsyncLocalStorage } = require('async_hooks');
const config = require('./config');

const transactionContext = new AsyncLocalStorage();
let sqliteDb;
let pool;

if (config.database.driver === 'sqlite') {
  const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'vsla.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });

  sqliteDb = new Database(file);
  sqliteDb.pragma('journal_mode = WAL');
  sqliteDb.pragma('foreign_keys = ON');
  const db = sqliteDb;

  const hasTable = name =>
    db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
  if (
    hasTable('transactions') &&
    !db
      .prepare('PRAGMA table_info(transactions)')
      .all()
      .some(c => c.name === 'group_id')
  ) {
    throw new Error(
      'This database was made by VSLA Hub v1 (single group). Delete server/data/vsla.db to start the multi-group version.',
    );
  }

  db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  reset_hash TEXT,
  reset_expires INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE,
  interest_rate REAL NOT NULL,      -- per month, 0.05 = 5%
  loan_multiplier REAL NOT NULL,    -- max loan = savings x this
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (group_id, user_id)
);

-- A cycle is one savings season. It ends with a share-out.
CREATE TABLE IF NOT EXISTS cycles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closing','closed')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT,
  UNIQUE (group_id, number)
);

CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  cycle_id INTEGER NOT NULL REFERENCES cycles(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  months INTEGER NOT NULL,
  interest INTEGER NOT NULL,
  total_due INTEGER NOT NULL,
  repaid INTEGER NOT NULL DEFAULT 0,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','disbursing','active','repaid','rejected','settled')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  cycle_id INTEGER NOT NULL REFERENCES cycles(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  loan_id INTEGER REFERENCES loans(id),
  type TEXT NOT NULL CHECK (type IN
    ('deposit','withdrawal','loan_disbursement','loan_repayment','shareout','loan_settlement')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'mobile_money',
  phone TEXT,
  reference TEXT NOT NULL UNIQUE,
  note TEXT,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Every mobile money request. A payment becomes a ledger entry only when it succeeds.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  cycle_id INTEGER NOT NULL REFERENCES cycles(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  actor_id INTEGER REFERENCES users(id),
  loan_id INTEGER REFERENCES loans(id),
  purpose TEXT NOT NULL
    CHECK (purpose IN ('deposit','repayment','withdrawal','loan_payout','shareout')),
  provider TEXT NOT NULL DEFAULT 'mock',
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  amount INTEGER NOT NULL,
  phone TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,   -- UUID, sent to MTN as X-Reference-Id and externalId
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','successful','failed')),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  settled_at TEXT
);

CREATE TABLE IF NOT EXISTS shareout_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_id INTEGER NOT NULL REFERENCES cycles(id),
  group_id INTEGER NOT NULL REFERENCES groups(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  savings INTEGER NOT NULL,
  interest_share INTEGER NOT NULL,
  deduction INTEGER NOT NULL,       -- unpaid loan taken from the payout
  written_off INTEGER NOT NULL,     -- unpaid loan the payout could not cover
  net INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','skipped')),
  payment_id INTEGER REFERENCES payments(id),
  UNIQUE (cycle_id, user_id)
);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  rating INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

  if (
    !db
      .prepare('PRAGMA table_info(payments)')
      .all()
      .some(column => column.name === 'provider')
  ) {
    db.exec(`ALTER TABLE payments ADD COLUMN provider TEXT NOT NULL DEFAULT 'mock'`);
    const legacyProvider =
      process.env.MOMO_PROVIDER === 'mtn' || process.env.MOMO_PROVIDER === 'multi' ? 'mtn' : 'mock';
    db.prepare(`UPDATE payments SET provider = ? WHERE status = 'pending'`).run(legacyProvider);
  }
} else if (config.database.driver === 'mariadb') {
  const mysql = require('mysql2/promise');
  pool = mysql.createPool({
    host: config.database.host,
    port: config.database.port,
    database: config.database.name,
    user: config.database.user,
    password: config.database.password,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
  });
} else {
  throw new Error(`Unsupported database driver: ${config.database.driver}`);
}

async function initializeMariaDb() {
  await pool.query('SELECT 1');
  const [columns] = await pool.query("SHOW COLUMNS FROM payments LIKE 'provider'");
  if (!columns.length) {
    await pool.query(
      "ALTER TABLE payments ADD COLUMN provider VARCHAR(16) NOT NULL DEFAULT 'mock' AFTER purpose",
    );
  }
}

const ready = config.database.driver === 'mariadb' ? initializeMariaDb() : Promise.resolve();

function prepare(sql) {
  if (sqliteDb) return sqliteDb.prepare(sql);
  return {
    all: async (...params) => {
      const [rows] = await (transactionContext.getStore() || pool).execute(sql, params);
      return rows;
    },
    get: async (...params) => {
      const [rows] = await (transactionContext.getStore() || pool).execute(sql, params);
      return rows[0];
    },
    run: async (...params) => {
      const [result] = await (transactionContext.getStore() || pool).execute(sql, params);
      return { changes: result.affectedRows, lastInsertRowid: result.insertId };
    },
  };
}

async function transaction(callback) {
  if (sqliteDb) {
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const result = await callback();
      sqliteDb.exec('COMMIT');
      return result;
    } catch (error) {
      sqliteDb.exec('ROLLBACK');
      throw error;
    }
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await transactionContext.run(connection, callback);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  prepare,
  transaction,
  ready,
  close: () => (sqliteDb ? sqliteDb.close() : pool.end()),
  driver: config.database.driver,
};
