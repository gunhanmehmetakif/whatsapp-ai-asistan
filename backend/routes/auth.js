const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const { validatePassword, generateTemporaryPassword } = require('../utils/generators');
const { verifyToken, getClientIp } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../services/emailService');
const { logFromRequest, logAudit, ACTIONS } = require('../utils/auditLogger');

// ─── Token & Oturum Ayarları ─────────────────────────────────────────────
const ACCESS_TOKEN_EXPIRY = '7d';     // Access token: 7 gün (tek token, refresh yok)
const SESSION_EXPIRY_DAYS = 90;       // Oturum kaydı DB'de 90 gün saklanır

/**
 * User-Agent string'den okunabilir cihaz adı ve türü üret.
 * Harici paket gerektirmez.
 */
function parseUserAgent(ua) {
  if (!ua) return { name: 'Bilinmeyen Cihaz', type: 'desktop' };

  let browser = 'Tarayıcı';
  let os = '';
  let type = 'desktop';

  // Tarayıcı tespiti (öncelik sırası: Edge > Opera > Chrome > Firefox > Safari)
  if (/Edg\/([\d]+)/.test(ua)) {
    const v = ua.match(/Edg\/([\d]+)/);
    browser = `Edge${v ? ' ' + v[1] : ''}`;
  } else if (/OPR\/([\d]+)/.test(ua)) {
    const v = ua.match(/OPR\/([\d]+)/);
    browser = `Opera${v ? ' ' + v[1] : ''}`;
  } else if (/Chrome\/([\d]+)/.test(ua)) {
    const v = ua.match(/Chrome\/([\d]+)/);
    browser = `Chrome${v ? ' ' + v[1] : ''}`;
  } else if (/Firefox\/([\d]+)/.test(ua)) {
    const v = ua.match(/Firefox\/([\d]+)/);
    browser = `Firefox${v ? ' ' + v[1] : ''}`;
  } else if (/Version\/([\d]+).*Safari/.test(ua)) {
    const v = ua.match(/Version\/([\d]+)/);
    browser = `Safari${v ? ' ' + v[1] : ''}`;
  } else if (/Safari/.test(ua)) {
    browser = 'Safari';
  }

  // İşletim sistemi ve cihaz türü tespiti
  if (/iPhone/.test(ua)) {
    os = 'iPhone'; type = 'mobile';
  } else if (/iPad/.test(ua)) {
    os = 'iPad'; type = 'tablet';
  } else if (/Android/.test(ua)) {
    os = 'Android'; type = /Mobile/.test(ua) ? 'mobile' : 'tablet';
  } else if (/Windows NT/.test(ua)) {
    os = 'Windows';
  } else if (/Macintosh|Mac OS X/.test(ua)) {
    os = 'macOS';
  } else if (/Linux/.test(ua)) {
    os = 'Linux';
  }

  return { name: os ? `${browser} - ${os}` : browser, type };
}

/** Oturum kaydı oluştur — oturum ID'sini döndürür */
async function createSession(userId, req) {
  const deviceInfo = req.headers['user-agent'] || '';
  const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  const { name: deviceName, type: deviceType } = parseUserAgent(deviceInfo);
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
  // token_hash: oturum kaydı için benzersiz tanımlayıcı (refresh token artık kullanılmıyor)
  const sessionHash = crypto.randomBytes(32).toString('hex');

  const result = await pool.query(
    `INSERT INTO refresh_tokens
       (user_id, token_hash, device_info, device_name, device_type, ip_address, expires_at, last_used_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
     RETURNING id`,
    [userId, sessionHash, deviceInfo, deviceName, deviceType, ip, expiresAt]
  );

  return result.rows[0].id;
}

/** Access token oluştur — oturum ID'si ve IP zorunlu embed edilir */
function createAccessToken(user, sessionId, ip) {
  if (!sessionId) throw new Error('createAccessToken: sessionId zorunlu');
  return jwt.sign(
    {
      id: user.id,
      userNumber: user.user_number,
      role: user.role,
      isFirstLogin: user.is_first_login,
      sid: sessionId,
      ip: ip || undefined,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY }
  );
}

/** Kullanıcının erişebildiği modül ID'lerini döndürür (admin = tümü) */
async function getUserModules(userId, role) {
  if (role === 'admin') {
    const result = await pool.query('SELECT id FROM modules ORDER BY sort_order');
    return result.rows.map(r => r.id);
  }
  const result = await pool.query(
    'SELECT module_id FROM user_modules WHERE user_id = $1 ORDER BY module_id',
    [userId]
  );
  return result.rows.map(r => r.module_id);
}

// Mevcut kullanıcı bilgilerini döner (token geçerliyse)
router.get('/me', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, user_number, full_name, email, role, is_first_login, connection_type, tel, about, webhook FROM users WHERE id = $1 AND is_active = true',
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }
    const user = result.rows[0];
    const modules = await getUserModules(user.id, user.role);
    res.json({
      id: user.id,
      userNumber: user.user_number,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      isFirstLogin: user.is_first_login,
      connectionType: user.connection_type,
      tel: user.tel,
      about: user.about,
      webhook: user.webhook,
      modules
    });
  } catch (error) {
    console.error('Me endpoint error:', error.message);
    res.status(500).json({ error: 'Kullanıcı bilgisi alınamadı' });
  }
});

// Login endpoint - Kullanıcı numarası ile giriş
router.post('/login', [
  body('userNumber').trim().isLength({ min: 6, max: 6 }).withMessage('Kullanıcı numarası 6 haneli olmalı'),
  body('password').notEmpty().withMessage('Şifre gerekli')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { userNumber, password } = req.body;
    const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();

    // Kullanıcı kontrolü
    const result = await pool.query(
      'SELECT * FROM users WHERE user_number = $1 AND is_active = true',
      [userNumber]
    );

    if (result.rows.length === 0) {
      await logAudit({ action: ACTIONS.LOGIN_FAILED, details: { userNumber, reason: 'user_not_found' }, ipAddress: ip, userAgent: req.headers['user-agent'] });
      return res.status(401).json({ error: 'Kullanıcı numarası veya şifre hatalı' });
    }

    const user = result.rows[0];

    // Hesap kilit kontrolü
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const remainingMs = new Date(user.locked_until) - new Date();
      const remainingSec = Math.ceil(remainingMs / 1000);
      await logAudit({ userId: user.id, action: ACTIONS.LOGIN_FAILED, details: { reason: 'account_locked' }, ipAddress: ip, userAgent: req.headers['user-agent'] });
      return res.status(429).json({ 
        error: 'Çok fazla başarısız deneme. Lütfen bekleyin.',
        lockedUntil: user.locked_until,
        remainingSeconds: remainingSec
      });
    }

    // Şifre kontrolü
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      const MAX_ATTEMPTS = 5;
      const LOCK_DURATION_MS = 10 * 60 * 1000; // 10 dakika

      if (attempts >= MAX_ATTEMPTS) {
        // Hesabı kilitle
        const lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
        await pool.query(
          'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
          [attempts, lockUntil, user.id]
        );
        await logAudit({ userId: user.id, action: ACTIONS.LOGIN_FAILED, details: { reason: 'account_locked_after_max_attempts', attempts }, ipAddress: ip, userAgent: req.headers['user-agent'] });
        return res.status(429).json({ 
          error: 'Çok fazla başarısız deneme. Hesabınız geçici olarak kilitlendi.',
          lockedUntil: lockUntil.toISOString(),
          remainingSeconds: Math.ceil(LOCK_DURATION_MS / 1000)
        });
      } else {
        // Deneme sayısını artır
        await pool.query(
          'UPDATE users SET failed_login_attempts = $1 WHERE id = $2',
          [attempts, user.id]
        );
        await logAudit({ userId: user.id, action: ACTIONS.LOGIN_FAILED, details: { reason: 'wrong_password', attempts, remaining: MAX_ATTEMPTS - attempts }, ipAddress: ip, userAgent: req.headers['user-agent'] });
        const remaining = MAX_ATTEMPTS - attempts;
        return res.status(401).json({ 
          error: `Kullanıcı numarası veya şifre hatalı. ${remaining} deneme hakkınız kaldı.`
        });
      }
    }

    // Başarılı giriş → kilit ve sayacı sıfırla, son giriş güncelle
    await pool.query(
      'UPDATE users SET last_login = CURRENT_TIMESTAMP, failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [user.id]
    );

    // Oturum kaydı oluştur ve access token'a embed et
    const sessionId = await createSession(user.id, req);
    const token = createAccessToken(user, sessionId, ip);

    // Audit log: başarılı giriş
    await logAudit({ userId: user.id, sessionId, action: ACTIONS.LOGIN_SUCCESS, resourceType: 'user', resourceId: String(user.id), details: { role: user.role }, ipAddress: ip, userAgent: req.headers['user-agent'] });

    const modules = await getUserModules(user.id, user.role);

    res.json({
      message: 'Giriş başarılı',
      token,
      user: {
        id: user.id,
        userNumber: user.user_number,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        isFirstLogin: user.is_first_login,
        connectionType: user.connection_type,
        modules
      }
    });

  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({ error: 'Giriş sırasında bir hata oluştu' });
  }
});

// Şifre değiştirme endpoint - İlk giriş veya normal şifre değiştirme
router.post('/change-password', verifyToken, [
  body('currentPassword').optional(),
  body('newPassword').isLength({ min: 8 }).withMessage('Yeni şifre en az 8 karakter olmalı')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    // Yeni şifre geçerliliğini kontrol et
    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.valid) {
      return res.status(400).json({ error: passwordCheck.error });
    }

    // Kullanıcıyı getir
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    const user = result.rows[0];

    // Mevcut şifre doğrulaması:
    // - İlk giriş (is_first_login=true): JWT ile kimlik zaten kanıtlanmış, doğrulama atla
    // - Normal şifre değişikliği: currentPassword zorunlu
    if (!user.is_first_login) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Mevcut şifre gerekli' });
      }
      const validPassword = await bcrypt.compare(currentPassword, user.password);
      if (!validPassword) {
        return res.status(401).json({ error: 'Mevcut şifre hatalı' });
      }
    }

    // Yeni şifreyi hashle
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Şifreyi güncelle ve ilk giriş bayrağını kaldır
    await pool.query(
      `UPDATE users 
       SET password = $1, 
           is_first_login = false, 
           password_changed_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [hashedPassword, userId]
    );

    // Şifre değişince tüm eski oturumları kapat, yeni oturum oluştur
    await pool.query(
      `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
    const newSessionId = await createSession(userId, req);

    // Yeni access token oluştur
    const ip = getClientIp(req);
    const updatedUser = { ...user, is_first_login: false };
    const newToken = createAccessToken(updatedUser, newSessionId, ip);

    // Audit log: şifre değiştirildi
    await logFromRequest(req, ACTIONS.PASSWORD_CHANGED, 'user', userId, { isFirstLogin: user.is_first_login });

    const modules = await getUserModules(user.id, user.role);

    res.json({
      message: 'Şifre başarıyla değiştirildi',
      isFirstLogin: false,
      token: newToken,
      user: {
        id: user.id,
        userNumber: user.user_number,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        isFirstLogin: false,
        modules
      }
    });

  } catch (error) {
    console.error('Change password error:', error.message);
    res.status(500).json({ error: 'Şifre değiştirme sırasında bir hata oluştu' });
  }
});

// Şifremi Unuttum - Kullanıcı numarası veya email ile şifre sıfırlama
router.post('/forgot-password', [
  body('identifier').trim().notEmpty().withMessage('Kullanıcı numarası veya email gerekli')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { identifier } = req.body;

    // Kullanıcı numarası veya email ile ara
    const result = await pool.query(
      'SELECT id, user_number, full_name, email FROM users WHERE user_number = $1 OR email = $1',
      [identifier]
    );

    if (result.rows.length === 0) {
      // Güvenlik için kullanıcı bulunamadı demiyoruz
      return res.status(200).json({ 
        message: 'Eğer bu bilgilere ait bir hesap varsa, şifre sıfırlama maili gönderildi.' 
      });
    }

    const user = result.rows[0];

    // Yeni tek seferlik şifre oluştur
    const tempPassword = generateTemporaryPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    // Şifreyi güncelle + kilidi kaldır
    await pool.query(
      `UPDATE users 
       SET password = $1, 
           is_first_login = true,
           password_changed_at = NULL,
           failed_login_attempts = 0,
           locked_until = NULL,
           updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [hashedPassword, user.id]
    );

    // Mail gönder
    try {
      await sendPasswordResetEmail(
        user.email,
        user.full_name,
        user.user_number,
        tempPassword
      );
      console.log('Şifremi unuttum maili gönderildi (userId:', user.id, ')');
    } catch (emailError) {
      console.error('Email gönderme hatası:', emailError.message);
      return res.status(500).json({ error: 'Mail gönderilemedi. Lütfen yöneticinizle iletişime geçin.' });
    }

    res.json({ 
      message: 'Şifre sıfırlama maili gönderildi. Lütfen mailinizi kontrol edin.' 
    });

  } catch (error) {
    console.error('Forgot password error:', error.message);
    res.status(500).json({ error: 'Bir hata oluştu. Lütfen tekrar deneyin.' });
  }
});

// ─── Refresh Token endpoint (devre dışı — artık tek uzun ömürlü token kullanılıyor) ───
// Eski client'larda uyumluluk için 400 dönüyor.
router.post('/refresh-token', (req, res) => {
  res.status(400).json({ error: 'Refresh token artık kullanılmıyor. Lütfen tekrar giriş yapın.' });
});

// ─── Media Token — dosya URL'leri için kısa ömürlü token ────────────────
// img/video/audio src attribute'ları Bearer header kullanamaz, query string zorunlu.
// Ana 7 günlük token'ı URL'de taşımak güvenlik riski → 5 dakikalık özel media token.
router.get('/media-token', verifyToken, (req, res) => {
  const ip = getClientIp(req);
  const mediaToken = jwt.sign(
    { id: req.user.id, purpose: 'media', ip },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );
  res.json({ token: mediaToken });
});

// ─── Logout — JWT'deki session ID ile oturumu kapat ─────────────────────
const rateLimit = require('express-rate-limit');
const logoutLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 10,
  message: { error: 'Çok fazla çıkış isteği. Lütfen bir dakika bekleyin.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false }
});

router.post('/logout', logoutLimiter, async (req, res) => {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        // Session ID varsa o oturumu kapat
        if (decoded.sid) {
          await pool.query(
            `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1 AND revoked_at IS NULL`,
            [decoded.sid]
          );
        }
        await logAudit({ userId: decoded.id, sessionId: decoded.sid, action: ACTIONS.LOGOUT, ipAddress: ip, userAgent: req.headers['user-agent'] });
      } catch (_) { /* token geçersizse bile çıkışa izin ver */ }
    }

    res.json({ message: 'Çıkış başarılı' });
  } catch (error) {
    console.error('Logout error:', error.message);
    res.json({ message: 'Çıkış başarılı' });
  }
});

// ─── Tüm oturumlardan çıkış (güvenlik) ──────────────────────────────────
router.post('/logout-all', verifyToken, async (req, res) => {
  try {
    await pool.query(
      `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL`,
      [req.user.id]
    );

    await logFromRequest(req, ACTIONS.LOGOUT_ALL);

    res.json({ message: 'Tüm oturumlardan çıkış yapıldı' });
  } catch (error) {
    console.error('Logout all error:', error.message);
    res.status(500).json({ error: 'Tüm oturumlardan çıkış sırasında bir hata oluştu' });
  }
});

// ─── Aktif Oturumları Listele (WhatsApp benzeri cihaz yönetimi) ───────────
router.get('/sessions', verifyToken, async (req, res) => {
  try {
    const sessions = await pool.query(
      `SELECT id, device_name, device_type, ip_address, last_used_at, created_at
       FROM refresh_tokens
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND expires_at > CURRENT_TIMESTAMP
       ORDER BY last_used_at DESC`,
      [req.user.id]
    );

    // Access token'daki session_id ile "bu cihaz" tespiti yap
    const currentSessionId = req.user.sid || null;

    const result = sessions.rows.map(s => ({
      id: s.id,
      deviceName: s.device_name || 'Bilinmeyen Cihaz',
      deviceType: s.device_type || 'desktop',
      ipAddress: s.ip_address,
      lastUsedAt: s.last_used_at,
      createdAt: s.created_at,
      isCurrent: s.id === currentSessionId,
    }));

    res.json({ sessions: result });
  } catch (error) {
    console.error('Get sessions error:', error.message);
    res.status(500).json({ error: 'Oturumlar alınamadı' });
  }
});

// ─── Belirli bir oturumu sonlandır ───────────────────────────────────────
router.delete('/sessions/:id', verifyToken, async (req, res) => {
  try {
    const sessionId = parseInt(req.params.id, 10);
    if (isNaN(sessionId)) {
      return res.status(400).json({ error: 'Geçersiz oturum ID' });
    }

    // Sadece kendi oturumunu kapatabilir
    const result = await pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
       RETURNING id`,
      [sessionId, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Oturum bulunamadı' });
    }

    await logFromRequest(req, ACTIONS.SESSION_REVOKED, 'session', sessionId);

    // Uzak oturumu gerçek zamanlı Socket.IO ile bildir
    const io = req.app.get('io');
    if (io) {
      io.to(`user_${req.user.id}`).emit('session:terminated', { sessionId });
    }

    res.json({ message: 'Oturum sonlandırıldı' });
  } catch (error) {
    console.error('Delete session error:', error.message);
    res.status(500).json({ error: 'Oturum sonlandırılamadı' });
  }
});

// ─── Diğer tüm oturumları sonlandır (mevcut oturum hariç) ────────────────
router.delete('/sessions', verifyToken, async (req, res) => {
  try {
    const currentSessionId = req.user.sid || null;

    let query, params;
    if (currentSessionId) {
      query = `UPDATE refresh_tokens
               SET revoked_at = CURRENT_TIMESTAMP
               WHERE user_id = $1 AND id != $2 AND revoked_at IS NULL
               RETURNING id`;
      params = [req.user.id, currentSessionId];
    } else {
      query = `UPDATE refresh_tokens
               SET revoked_at = CURRENT_TIMESTAMP
               WHERE user_id = $1 AND revoked_at IS NULL
               RETURNING id`;
      params = [req.user.id];
    }

    await pool.query(query, params);

    // Uzak oturumları Socket.IO ile bildir
    const io = req.app.get('io');
    if (io) {
      io.to(`user_${req.user.id}`).emit('session:terminated', { all: true, exceptSessionId: currentSessionId });
    }

    res.json({ message: 'Diğer tüm oturumlar sonlandırıldı' });
  } catch (error) {
    console.error('Delete all sessions error:', error.message);
    res.status(500).json({ error: 'Oturumlar sonlandırılamadı' });
  }
});

module.exports = router;
