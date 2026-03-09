/**
 * KVKK Uyumlu Şifreleme Modülü
 * ─────────────────────────────
 * AES-256-GCM ile Envelope Encryption (Zarf Şifreleme)
 *
 * Mimari:
 *   MASTER_KEY (.env) → kullanıcının DEK'ini şifreler/çözer
 *   DEK (per-user)    → mesaj, dosya, kişi bilgilerini şifreler/çözer
 *
 * Format: "enc:IV.CIPHERTEXT.TAG" (base64)
 *   enc: prefix → şifreli veri olduğunu belirtir
 *   IV           → 12 byte nonce (base64)
 *   CIPHERTEXT   → şifreli veri (base64)
 *   TAG          → 16 byte auth tag (base64)
 */

const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;        // GCM için önerilen 96-bit nonce
const TAG_LENGTH = 16;       // 128-bit auth tag
const KEY_LENGTH = 32;       // 256-bit anahtar
const ENC_PREFIX = 'enc:';   // Şifreli veri prefix'i

// ─── Master Key ─────────────────────────────────────────────────────────────

let _masterKey = null;

function getMasterKey() {
  if (_masterKey) return _masterKey;

  const envKey = process.env.ENCRYPTION_MASTER_KEY;
  if (!envKey) {
    throw new Error(
      'ENCRYPTION_MASTER_KEY tanımlanmamış! .env dosyasına ekleyin.\n' +
      'Üretmek için: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }

  // Hex string → Buffer (64 hex karakter = 32 byte)
  if (envKey.length !== 64) {
    throw new Error(
      'ENCRYPTION_MASTER_KEY 64 hex karakter (256-bit) olmalıdır. ' +
      `Şu anki uzunluk: ${envKey.length}`
    );
  }

  _masterKey = Buffer.from(envKey, 'hex');
  return _masterKey;
}

// ─── Temel Şifreleme / Çözme ────────────────────────────────────────────────

/**
 * Ham buffer'ı AES-256-GCM ile şifreler
 * @param {Buffer} plainBuffer - Şifrelenecek veri
 * @param {Buffer} key - 32-byte şifreleme anahtarı
 * @returns {{ iv: Buffer, ciphertext: Buffer, tag: Buffer }}
 */
function encryptBuffer(plainBuffer, key) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  const ciphertext = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { iv, ciphertext, tag };
}

/**
 * AES-256-GCM ile şifrelenmiş buffer'ı çözer
 * @param {Buffer} ciphertext - Şifreli veri
 * @param {Buffer} key - 32-byte şifreleme anahtarı
 * @param {Buffer} iv - 12-byte nonce
 * @param {Buffer} tag - 16-byte auth tag
 * @returns {Buffer} Çözülmüş veri
 */
function decryptBuffer(ciphertext, key, iv, tag) {
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// ─── DEK (Data Encryption Key) Yönetimi ─────────────────────────────────────

/**
 * Yeni kullanıcı için rastgele DEK üretir ve Master Key ile şifreler
 * @returns {string} Master Key ile şifrelenmiş DEK (base64 formatında saklanır)
 */
function generateEncryptedDEK() {
  const masterKey = getMasterKey();
  const dek = crypto.randomBytes(KEY_LENGTH); // 256-bit rastgele anahtar
  const { iv, ciphertext, tag } = encryptBuffer(dek, masterKey);

  // IV + ciphertext + tag → tek base64 string
  const combined = Buffer.concat([iv, ciphertext, tag]);
  return combined.toString('base64');
}

/**
 * Şifrelenmiş DEK'i Master Key ile çözer
 * @param {string} encryptedDEK - Base64 formatındaki şifrelenmiş DEK
 * @returns {Buffer} 32-byte DEK
 */
function decryptDEK(encryptedDEK) {
  const masterKey = getMasterKey();
  const combined = Buffer.from(encryptedDEK, 'base64');

  const iv = combined.subarray(0, IV_LENGTH);
  const tag = combined.subarray(combined.length - TAG_LENGTH);
  const ciphertext = combined.subarray(IV_LENGTH, combined.length - TAG_LENGTH);

  return decryptBuffer(ciphertext, masterKey, iv, tag);
}

// ─── DEK Cache (Performans için) ────────────────────────────────────────────

const _dekCache = new Map();
const DEK_CACHE_TTL = 5 * 60 * 1000; // 5 dakika

/**
 * Kullanıcının DEK'ini alır (cache'li)
 * @param {import('pg').Pool} pool - PostgreSQL pool
 * @param {number} userId - Kullanıcı ID
 * @returns {Promise<Buffer>} 32-byte DEK
 */
async function getUserDEK(pool, userId) {
  const cached = _dekCache.get(userId);
  if (cached && Date.now() - cached.time < DEK_CACHE_TTL) {
    return cached.dek;
  }

  const result = await pool.query(
    'SELECT encryption_key FROM users WHERE id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    throw new Error(`Kullanıcı bulunamadı: ${userId}`);
  }

  const encryptedDEK = result.rows[0].encryption_key;
  if (!encryptedDEK) {
    throw new Error(`Kullanıcı ${userId} için şifreleme anahtarı tanımlanmamış`);
  }

  const dek = decryptDEK(encryptedDEK);
  _dekCache.set(userId, { dek, time: Date.now() });
  return dek;
}

/**
 * Cache'den kullanıcı DEK'ini temizle (anahtar rotasyonunda kullanılır)
 */
function clearDEKCache(userId) {
  if (userId) {
    _dekCache.delete(userId);
  } else {
    _dekCache.clear();
  }
}

// ─── Metin Şifreleme / Çözme (DB alanları için) ─────────────────────────────

/**
 * Metin verisini şifreler → "enc:IV.CIPHERTEXT.TAG" formatında döner
 * @param {string|null} plaintext - Şifrelenecek metin
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {string|null} Şifrelenmiş metin veya null
 */
function encryptText(plaintext, dek) {
  if (plaintext == null || plaintext === '') return plaintext;

  const plainBuffer = Buffer.from(String(plaintext), 'utf8');
  const { iv, ciphertext, tag } = encryptBuffer(plainBuffer, dek);

  return ENC_PREFIX +
    iv.toString('base64') + '.' +
    ciphertext.toString('base64') + '.' +
    tag.toString('base64');
}

/**
 * Şifreli metni çözer. "enc:" prefix'i yoksa düz metin kabul eder (geriye uyumluluk).
 * @param {string|null} encrypted - Şifrelenmiş veya düz metin
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {string|null} Çözülmüş metin
 */
function decryptText(encrypted, dek) {
  if (encrypted == null || encrypted === '') return encrypted;

  // Şifreli değilse (eski veri) olduğu gibi döndür
  if (!String(encrypted).startsWith(ENC_PREFIX)) return encrypted;

  const payload = String(encrypted).substring(ENC_PREFIX.length);
  const parts = payload.split('.');
  if (parts.length !== 3) {
    console.warn('Geçersiz şifreli format, düz metin olarak döndürülüyor');
    return encrypted;
  }

  const iv = Buffer.from(parts[0], 'base64');
  const ciphertext = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');

  return decryptBuffer(ciphertext, dek, iv, tag).toString('utf8');
}

// ─── JSON Şifreleme / Çözme (metadata, snapshot, reactions) ─────────────────

/**
 * JSON objesini string'e çevirip şifreler (PostgreSQL JSONB uyumlu)
 * @param {object|null} jsonObj - Şifrelenecek JSON objesi
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {string|null} JSONB sütuna yazılabilir şifreli değer
 */
function encryptJSON(jsonObj, dek) {
  if (jsonObj == null) return null;

  // Boş obje {} veya boş dizi [] şifreleme
  const str = typeof jsonObj === 'string' ? jsonObj : JSON.stringify(jsonObj);
  if (str === '{}' || str === '[]') return str;

  const encrypted = encryptText(str, dek);
  // JSONB uyumluluk: şifreli string'i JSON string değeri olarak sarmalır
  // PostgreSQL JSONB sütununa '"enc:IV.CT.TAG"' olarak gider
  return JSON.stringify(encrypted);
}

/**
 * JSONB sütundan şifreli veriyi çözüp obje olarak döner
 * pg driver JSONB string → JS string, JSONB object → JS object döner
 * @param {string|object|null} encrypted - Şifrelenmiş JSON string veya düz JSON
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {object|null} Çözülmüş JSON objesi
 */
function decryptJSON(encrypted, dek) {
  if (encrypted == null) return null;

  // Zaten obje (PostgreSQL JSONB direkt obje döner — eski düz metin veri)
  if (typeof encrypted === 'object') return encrypted;

  // pg JSONB string tipini JS string olarak döndürür
  if (typeof encrypted === 'string' && encrypted.startsWith(ENC_PREFIX)) {
    const decrypted = decryptText(encrypted, dek);
    try {
      return JSON.parse(decrypted);
    } catch {
      return decrypted;
    }
  }

  // Eski düz metin JSON string (fallback)
  try {
    return JSON.parse(encrypted);
  } catch {
    return encrypted;
  }
}

// ─── Dosya Şifreleme / Çözme (R2 upload/download) ──────────────────────────

/**
 * Dosya buffer'ını şifreler (R2'ye yüklemeden önce)
 * @param {Buffer} fileBuffer - Dosya içeriği
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {Buffer} IV + ciphertext + tag birleşik buffer
 */
function encryptFile(fileBuffer, dek) {
  const { iv, ciphertext, tag } = encryptBuffer(fileBuffer, dek);
  return Buffer.concat([iv, ciphertext, tag]);
}

/**
 * Şifreli dosya buffer'ını çözer (R2'den indirdikten sonra)
 * @param {Buffer} encryptedBuffer - IV + ciphertext + tag birleşik
 * @param {Buffer} dek - Kullanıcının DEK'i
 * @returns {Buffer} Çözülmüş dosya içeriği
 */
function decryptFile(encryptedBuffer, dek) {
  const iv = encryptedBuffer.subarray(0, IV_LENGTH);
  const tag = encryptedBuffer.subarray(encryptedBuffer.length - TAG_LENGTH);
  const ciphertext = encryptedBuffer.subarray(IV_LENGTH, encryptedBuffer.length - TAG_LENGTH);
  return decryptBuffer(ciphertext, dek, iv, tag);
}

// ─── Export ─────────────────────────────────────────────────────────────────

module.exports = {
  generateEncryptedDEK,
  decryptDEK,
  getUserDEK,
  clearDEKCache,
  encryptText,
  decryptText,
  encryptJSON,
  decryptJSON,
  encryptFile,
  decryptFile,
};
