const jwt = require('jsonwebtoken');
const pool = require('../config/database');

/** İstekten client IP'yi çıkar (Nginx x-forwarded-for destekli) */
function getClientIp(req) {
  return (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
}

// Token doğrulama middleware
const verifyToken = async (req, res, next) => {
  // Önce header'dan token al
  let token = req.headers['authorization']?.replace('Bearer ', '');
  let isQueryToken = false;

  // Header'da yoksa query string'den al (img, video, audio etiketleri için)
  if (!token && req.query.token) {
    token = req.query.token;
    isQueryToken = true;
  }

  if (!token) {
    return res.status(401).json({ error: 'Token bulunamadı' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // ── Query string güvenliği: yalnızca kısa ömürlü media token kabul et ──
    // 7 günlük ana token URL'de taşınmamalı (Nginx log, Referer, browser history sızıntısı).
    if (isQueryToken && decoded.purpose !== 'media') {
      return res.status(401).json({ error: 'Ana token URL parametresinde kullanılamaz' });
    }

    // ── IP binding: token'daki IP ile istek IP'si eşleşmeli ──
    // IP değişiminde (cihaz/ağ değişikliği) token anında geçersiz, re-login zorunlu.
    const requestIp = getClientIp(req);
    if (decoded.ip && decoded.ip !== requestIp) {
      return res.status(401).json({ error: 'IP değişimi algılandı, tekrar giriş yapın' });
    }

    // Kullanıcının DB'de gerçekten var olup olmadığını doğrula
    const result = await pool.query(
      'SELECT id FROM users WHERE id = $1 AND is_active = TRUE',
      [decoded.id]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Kullanıcı bulunamadı' });
    }

    // ── Oturum (session) kontrolü ──
    // Media token'larda sid yok (5dk ömür, ana token ile alınıyor, IP bağlı).
    // Normal token'larda sid zorunlu — eksikse eski/geçersiz token demek.
    if (decoded.purpose !== 'media') {
      if (!decoded.sid) {
        return res.status(401).json({ error: 'Geçersiz oturum' });
      }
      const sessionResult = await pool.query(
        'SELECT id FROM refresh_tokens WHERE id = $1 AND revoked_at IS NULL',
        [decoded.sid]
      );
      if (sessionResult.rows.length === 0) {
        return res.status(401).json({ error: 'Oturum sonlandırılmış' });
      }
    }

    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Geçersiz token' });
  }
};

// Admin kontrolü
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  next();
};

// User kontrolü
const isUser = (req, res, next) => {
  if (req.user.role !== 'user' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  next();
};

module.exports = { verifyToken, isAdmin, isUser, getClientIp };
