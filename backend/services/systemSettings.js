/**
 * system_settings tablosu için cached erişim.
 * 30 sn TTL — webhook hot path'te her istekte DB sorgusu yapmamak için.
 */

const pool = require('../config/database');

const TTL_MS = 30_000;
const cache = new Map(); // key -> { value, expiresAt }

async function get(key) {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  const result = await pool.query(
    'SELECT value FROM system_settings WHERE key = $1',
    [key]
  );
  const value = result.rows[0]?.value ?? null;
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS });
  return value;
}

async function set(key, value, updatedBy = null) {
  await pool.query(
    `INSERT INTO system_settings (key, value, updated_at, updated_by)
     VALUES ($1, $2::jsonb, NOW(), $3)
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = NOW(), updated_by = EXCLUDED.updated_by`,
    [key, JSON.stringify(value), updatedBy]
  );
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS });
}

async function getAll() {
  const result = await pool.query(
    'SELECT key, value, updated_at, updated_by FROM system_settings ORDER BY key'
  );
  return result.rows;
}

function invalidate(key) {
  if (key) cache.delete(key);
  else cache.clear();
}

module.exports = { get, set, getAll, invalidate };
