const pool = require('../config/database');
const crypto = require('crypto');

/**
 * Kullanıcıya özel API key üretir
 * Format: sk_ + 48 hex karakter = toplam 51 karakter
 * @returns {{ apiKey: string, apiKeyHash: string, apiKeyPrefix: string }}
 */
function generateApiKey() {
  const raw = crypto.randomBytes(24).toString('hex'); // 48 hex char
  const apiKey = `sk_${raw}`;
  const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
  const apiKeyPrefix = apiKey.substring(0, 10); // "sk_a1b2c3d" → tanımlama için
  return { apiKey, apiKeyHash, apiKeyPrefix };
}

/**
 * API key'i SHA-256 ile hashler (doğrulama için)
 * @param {string} apiKey
 * @returns {string} 64 hex karakter hash
 */
function hashApiKey(apiKey) {
  return crypto.createHash('sha256').update(apiKey).digest('hex');
}

/**
 * 6 haneli benzersiz kullanıcı numarası oluşturur (100000-999999 arası)
 * @returns {Promise<string>} Benzersiz kullanıcı numarası
 */
async function generateUserNumber() {
  let attempts = 0;
  const maxAttempts = 10;
  
  while (attempts < maxAttempts) {
    // 100000 ile 999999 arası rastgele 6 haneli sayı
    const userNumber = String(Math.floor(100000 + Math.random() * 900000));
    
    // Veritabanında kontrol et
    const result = await pool.query(
      'SELECT user_number FROM users WHERE user_number = $1',
      [userNumber]
    );
    
    if (result.rows.length === 0) {
      return userNumber;
    }
    
    attempts++;
  }
  
  throw new Error('Benzersiz kullanıcı numarası oluşturulamadı');
}

/**
 * Güvenli tek seferlik şifre oluşturur
 * Format: 2 büyük harf + 4 rakam + 1 özel karakter + 1 küçük harf (8 karakter)
 * Örnek: AB1234!x
 * @returns {string} Güvenli şifre
 */
function generateTemporaryPassword() {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const special = '!@#$%&*';
  
  let password = '';
  
  // 2 büyük harf
  password += uppercase[Math.floor(Math.random() * uppercase.length)];
  password += uppercase[Math.floor(Math.random() * uppercase.length)];
  
  // 4 rakam
  for (let i = 0; i < 4; i++) {
    password += numbers[Math.floor(Math.random() * numbers.length)];
  }
  
  // 1 özel karakter
  password += special[Math.floor(Math.random() * special.length)];
  
  // 1 küçük harf
  password += lowercase[Math.floor(Math.random() * lowercase.length)];
  
  return password;
}

/**
 * Şifre geçerliliğini kontrol eder
 * En az 8 karakter, 1 büyük, 1 küçük harf ve 1 rakam içermeli
 */
function validatePassword(password) {
  if (password.length < 8) {
    return { valid: false, error: 'Şifre en az 8 karakter olmalı' };
  }
  
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Şifre en az 1 büyük harf içermeli' };
  }
  
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Şifre en az 1 küçük harf içermeli' };
  }
  
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Şifre en az 1 rakam içermeli' };
  }
  
  return { valid: true };
}

module.exports = {
  generateUserNumber,
  generateTemporaryPassword,
  validatePassword,
  generateApiKey,
  hashApiKey
};
