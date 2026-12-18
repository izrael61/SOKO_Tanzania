'use strict';

const { query, pool } = require('../lib/db');

(async () => {
  try {
    const result = await query('SELECT 1 AS ok, current_database() AS database_name, current_user AS database_role');
    const row = result.rows[0];
    if (Number(row.ok) !== 1 || row.database_name !== 'neondb' || row.database_role !== 'soko_app') {
      throw new Error('The configured database did not match the SOKO Neon app role.');
    }
    process.stdout.write('Neon PostgreSQL smoke test passed: ' + row.database_name + ' / ' + row.database_role + '\n');
  } finally {
    await pool.end();
  }
})().catch((error) => {
  process.stderr.write('Neon PostgreSQL smoke test failed: ' + error.message + '\n');
  process.exitCode = 1;
});
