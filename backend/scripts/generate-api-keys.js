/**
 * Mevcut kullanıcılara API key üretir (tek seferlik migration scripti)
 * Kullanım: cd backend && node scripts/generate-api-keys.js
 * 
 * ⚠️ Bu script her kullanıcı için yeni key üretir ve ekrana yazar.
 *    Key'ler sadece BİR KEZ gösterilir — sonra geri alınamaz (DB'de hash tutulur).
 *    Çıktıyı kaydetmeyi unutma!
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Pool } = require('pg');
const { generateApiKey } = require('../utils/generators');

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     process.env.DB_PORT,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

async function main() {
  try {
    // api_key_hash kolonu yoksa ekle
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_hash VARCHAR(64)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_prefix VARCHAR(12)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_api_key_hash ON users(api_key_hash)`);

    // Key'i olmayan aktif kullanıcıları bul
    const users = await pool.query(
      'SELECT id, email, full_name, role FROM users WHERE api_key_hash IS NULL AND is_active = TRUE'
    );

    if (users.rows.length === 0) {
      console.log('✅ Tüm kullanıcıların zaten API key\'i var.');
      process.exit(0);
    }

    console.log(`\n🔑 ${users.rows.length} kullanıcıya API key üretiliyor...\n`);
    console.log('='.repeat(80));
    console.log('⚠️  BU KEY\'LERİ ŞİMDİ KOPYALA — BİR DAHA GÖSTERİLMEYECEK!');
    console.log('='.repeat(80));

    for (const user of users.rows) {
      const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();

      await pool.query(
        'UPDATE users SET api_key_hash = $1, api_key_prefix = $2 WHERE id = $3',
        [apiKeyHash, apiKeyPrefix, user.id]
      );

      console.log(`\n👤 ${user.full_name || user.email} (ID: ${user.id}, Role: ${user.role})`);
      console.log(`   API Key: ${apiKey}`);
      console.log(`   Prefix:  ${apiKeyPrefix}`);
    }

    console.log('\n' + '='.repeat(80));
    console.log('✅ Tamamlandı. Bu key\'leri n8n workflow\'larına ekleyin.');
    console.log('   Authorization: Bearer <api_key>');
    console.log('='.repeat(80));

  } catch (error) {
    console.error('❌ Hata:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
