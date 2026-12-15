/**
 * İlk yönetici hesabını oluşturur (panelde kayıt ekranı yoktur; diğer hesapları yönetici açar).
 * Kullanım: cd backend && node scripts/create-admin.js <6 haneli no> <e-posta> <şifre>
 * Örnek:   node scripts/create-admin.js 100001 admin@example.com 'Guclu-Sifre-123'
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const { generateEncryptedDEK } = require('../utils/encryption');

const [userNumber, email, password] = process.argv.slice(2);

if (!/^\d{6}$/.test(userNumber || '') || !email || !password || password.length < 8) {
  console.error('Kullanım: node scripts/create-admin.js <6 haneli no> <e-posta> <en az 8 karakterli şifre>');
  process.exit(1);
}

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     process.env.DB_PORT,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

(async () => {
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (user_number, full_name, email, password, role, is_first_login, encryption_key)
       VALUES ($1, 'Yönetici', $2, $3, 'admin', false, $4)
       RETURNING id, user_number`,
      [userNumber, email, hash, generateEncryptedDEK()]
    );
    console.log(`Yönetici oluşturuldu: #${rows[0].id}, kullanıcı no ${rows[0].user_number}`);
  } catch (err) {
    console.error('Oluşturulamadı:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
