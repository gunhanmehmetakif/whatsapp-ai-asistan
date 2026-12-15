/**
 * Webhook Authentication Middleware
 * Kullanıcıya özel API key ile kimlik doğrulama yapar.
 * 1. IP whitelist kontrolü (sadece sunucu IP'si ve Docker iç ağı)
 * 2. Authorization header'daki API key → SHA-256 hash → users tablosundan kullanıcı bul
 * 3. req.webhookUser = { id, connection_type } set eder
 */

const pool = require('../config/database');
const { hashApiKey } = require('../utils/generators');

// İzin verilen IP'ler: sunucu public IP + Docker/localhost iç ağlar
const ALLOWED_IPS = (process.env.WEBHOOK_ALLOWED_IPS || '')
  .split(',')
  .map(ip => ip.trim())
  .filter(Boolean);

// IP'nin izin verilen aralıkta olup olmadığını kontrol et
const isAllowedIP = (ip) => {
  // Temiz IP al (IPv6 mapped IPv4: ::ffff:1.2.3.4 → 1.2.3.4)
  const cleanIP = ip?.replace(/^::ffff:/, '') || '';

  // Whitelist'teki IP'lerle eşleştir
  if (ALLOWED_IPS.includes(cleanIP)) return true;

  // Localhost
  if (cleanIP === '127.0.0.1' || cleanIP === '::1') return true;

  // Docker iç ağları (172.16.0.0/12 ve 10.0.0.0/8)
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(cleanIP)) return true;
  if (/^10\./.test(cleanIP)) return true;

  return false;
};

const verifyWebhookKey = async (req, res, next) => {
  // ── 1. IP Kontrolü ────────────────────────────────────────────────
  const clientIP = req.ip || req.connection?.remoteAddress || '';
  if (!isAllowedIP(clientIP)) {
    console.warn(`🚫 Webhook IP reddedildi: ${clientIP} → ${req.path}`);
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Bu endpoint\'e erişim izniniz yok.'
    });
  }

  // ── 2. API Key Kontrolü ───────────────────────────────────────────
  // Authorization: Bearer {key}  veya  apikey: {key}  veya  x-api-key: {key}
  const authHeader = req.headers.authorization;
  const apikeyHeader = req.headers['apikey'] || req.headers['x-api-key'];

  if (!authHeader && !apikeyHeader) {
    console.warn('⚠️ Webhook isteği API key olmadan geldi:', req.ip);
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'API key gerekli. Authorization, apikey veya x-api-key header\'ı eksik.'
    });
  }

  let apiKey;
  if (authHeader) {
    apiKey = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader;
  } else {
    apiKey = apikeyHeader;
  }

  if (!apiKey || apiKey.length < 10) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Geçersiz API key formatı.'
    });
  }

  // ── 3. Kullanıcı Bazlı Doğrulama ─────────────────────────────────
  try {
    const keyHash = hashApiKey(apiKey);

    // Önce phone_numbers tablosundan ara
    const phoneResult = await pool.query(
      `SELECT pn.id as phone_number_id, pn.user_id, pn.connection_type, pn.webhook, pn.name
       FROM phone_numbers pn
       JOIN users u ON u.id = pn.user_id
       WHERE pn.api_key_hash = $1 AND pn.is_active = TRUE AND u.is_active = TRUE`,
      [keyHash]
    );

    if (phoneResult.rows.length > 0) {
      const row = phoneResult.rows[0];
      req.webhookUser = {
        id: row.user_id,
        phone_number_id: row.phone_number_id,
        connection_type: row.connection_type,
        webhook: row.webhook,
        phone_name: row.name
      };
    } else {
      // Fallback: users tablosu (geriye uyumluluk)
      const result = await pool.query(
        'SELECT id, connection_type FROM users WHERE api_key_hash = $1 AND is_active = TRUE',
        [keyHash]
      );

      if (result.rows.length === 0) {
        console.warn('⚠️ Geçersiz webhook API key:', {
          ip: req.ip,
          path: req.path,
          prefix: apiKey.substring(0, 6)
        });
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Geçersiz API key'
        });
      }

      // Fallback kullanıcının varsayılan (ilk aktif) hattını bul
      const defaultPhone = await pool.query(
        'SELECT id FROM phone_numbers WHERE user_id = $1 AND is_active = TRUE ORDER BY id LIMIT 1',
        [result.rows[0].id]
      );
      const fallbackPhoneId = defaultPhone.rows[0]?.id || null;
      if (!fallbackPhoneId) {
        console.warn('⚠️ Kullanıcının aktif hattı yok (fallback):', { userId: result.rows[0].id });
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Kullanıcının aktif hattı bulunamadı'
        });
      }

      req.webhookUser = {
        id: result.rows[0].id,
        phone_number_id: fallbackPhoneId,
        connection_type: result.rows[0].connection_type
      };
    }

    console.log(`✅ Webhook doğrulandı: userId=${req.webhookUser.id}, phoneNumberId=${req.webhookUser.phone_number_id}, path=${req.path}`);
    next();
  } catch (error) {
    console.error('❌ Webhook auth DB hatası:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
};

module.exports = { verifyWebhookKey };
