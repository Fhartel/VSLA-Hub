const path = require('path');
const Database = require('better-sqlite3');
const mysql = require('mysql2/promise');
const config = require('../src/config');

const sourceFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'vsla.db');
const tables = [
  'users',
  'groups',
  'cycles',
  'memberships',
  'loans',
  'payments',
  'transactions',
  'shareout_payouts',
  'feedback',
];

function normalizeValue(value, columnType) {
  if (typeof value !== 'string') return value;
  if (/^(date|datetime|timestamp)/i.test(columnType)) {
    const isoDate = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?Z?$/);
    if (isoDate) return `${isoDate[1]} ${isoDate[2]}`;
  }
  return value;
}

async function main() {
  if (config.database.driver !== 'mariadb') {
    throw new Error('Set DB_DRIVER=mariadb before running this migration.');
  }

  const source = new Database(sourceFile, { readonly: true, fileMustExist: true });
  const destination = mysql.createPool({
    host: config.database.host,
    port: config.database.port,
    database: config.database.name,
    user: config.database.user,
    password: config.database.password,
    connectionLimit: 1,
    dateStrings: true,
  });

  try {
    await destination.query('SELECT 1');
    const [paymentColumns] = await destination.query("SHOW COLUMNS FROM payments LIKE 'provider'");
    if (!paymentColumns.length) {
      await destination.query(
        "ALTER TABLE payments ADD COLUMN provider VARCHAR(16) NOT NULL DEFAULT 'mock' AFTER purpose",
      );
    }

    for (const table of tables) {
      const [[{ count }]] = await destination.query(`SELECT COUNT(*) AS count FROM \`${table}\``);
      if (Number(count) !== 0) {
        throw new Error(`Target table "${table}" is not empty; migration stopped without copying.`);
      }
    }

    const connection = await destination.getConnection();
    try {
      await connection.beginTransaction();
      for (const table of tables) {
        const sourceColumns = source.prepare(`PRAGMA table_info(\`${table}\`)`).all();
        const [targetColumns] = await connection.query(`SHOW COLUMNS FROM \`${table}\``);
        const targetTypes = new Map(targetColumns.map(column => [column.Field, column.Type]));
        const columns = sourceColumns
          .map(column => column.name)
          .filter(column => targetTypes.has(column));
        if (!columns.length) continue;

        const rows = source.prepare(`SELECT * FROM \`${table}\` ORDER BY id`).all();
        if (!rows.length) continue;
        const placeholders = columns.map(() => '?').join(', ');
        const insert = `INSERT INTO \`${table}\` (${columns
          .map(column => `\`${column}\``)
          .join(', ')}) VALUES (${placeholders})`;

        for (const row of rows) {
          const values = columns.map(column =>
            normalizeValue(row[column], targetTypes.get(column)),
          );
          await connection.execute(insert, values);
        }
        console.log(`Copied ${rows.length} ${table}`);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    console.log('SQLite data copied to MariaDB. The SQLite database was left unchanged.');
  } finally {
    source.close();
    await destination.end();
  }
}

main().catch(error => {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
});
