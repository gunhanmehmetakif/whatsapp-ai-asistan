/**
 * KVKK Madde 12 — Denetim Kaydı (Audit Log)
 * 
 * Kim, ne zaman, hangi oturumdan (IP/cihaz), ne yaptı?
 * Session ID üzerinden refresh_tokens tablosuna bağlanarak IP/cihaz bilgisi elde edilir.
 */

const pool = require('../config/database');

/**
 * Audit log kaydı oluşturur.
 * 
 * @param {Object} params
 * @param {number|null} params.userId    - İşlemi yapan kullanıcı ID
 * @param {number|null} params.sessionId - JWT'deki sid (refresh_tokens.id)
 * @param {string}      params.action    - Eylem kodu (LOGIN_SUCCESS, FILE_DOWNLOADED vb.)
 * @param {string|null} params.resourceType - Kaynak türü (user, file, chat, settings)
 * @param {string|null} params.resourceId   - Kaynak ID'si
 * @param {Object|null} params.details   - Ek detaylar (JSONB)
 * @param {string|null} params.ipAddress - IP adresi
 * @param {string|null} params.userAgent - Ham User-Agent
 */
async function logAudit({
  userId = null,
  sessionId = null,
  action,
  resourceType = null,
  resourceId = null,
  details = null,
  ipAddress = null,
  userAgent = null,
}) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, session_id, action, resource_type, resource_id, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [userId, sessionId, action, resourceType, resourceId, details ? JSON.stringify(details) : null, ipAddress, userAgent]
    );
  } catch (err) {
    // Audit log hatası ana işlemi engellemez — sadece konsola yaz
    console.error('Audit log yazma hatası:', err.message);
  }
}

/**
 * Express req objesinden IP ve User-Agent çıkarır.
 */
function extractRequestInfo(req) {
  const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  const ua = req.headers['user-agent'] || '';
  const sessionId = req.user?.sid || null;
  const userId = req.user?.id || req.webhookUser?.id || null;
  return { ip, ua, sessionId, userId };
}

/**
 * Kısayol: req objesinden otomatik bilgi çıkararak log yazar.
 */
async function logFromRequest(req, action, resourceType = null, resourceId = null, details = null) {
  const { ip, ua, sessionId, userId } = extractRequestInfo(req);
  await logAudit({
    userId,
    sessionId,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : null,
    details,
    ipAddress: ip,
    userAgent: ua,
  });
}

// ─── Eylem Sabitleri ─────────────────────────────────────────────────────
const ACTIONS = {
  // Kimlik doğrulama
  LOGIN_SUCCESS:      'LOGIN_SUCCESS',
  LOGIN_FAILED:       'LOGIN_FAILED',
  LOGOUT:             'LOGOUT',
  LOGOUT_ALL:         'LOGOUT_ALL',
  TOKEN_REFRESH:      'TOKEN_REFRESH',
  SESSION_REVOKED:    'SESSION_REVOKED',
  PASSWORD_CHANGED:   'PASSWORD_CHANGED',
  
  // Admin işlemleri
  USER_CREATED:       'USER_CREATED',
  USER_UPDATED:       'USER_UPDATED',
  USER_DELETED:       'USER_DELETED',
  PASSWORD_RESET_ADMIN: 'PASSWORD_RESET_ADMIN',
  
  // Veri erişimi
  FILE_DOWNLOADED:    'FILE_DOWNLOADED',
  CHAT_DELETED:       'CHAT_DELETED',
  DATA_EXPORTED:      'DATA_EXPORTED',
  CONTACT_BLOCKED:    'CONTACT_BLOCKED',
  AUDIT_LOG_EXPORTED: 'AUDIT_LOG_EXPORTED',
  ADMIN_AUDIT_EXPORT: 'ADMIN_AUDIT_EXPORT',
  
  // Profil/Ayarlar
  PROFILE_UPDATED:    'PROFILE_UPDATED',
  SETTINGS_CHANGED:   'SETTINGS_CHANGED',
  
  // Webhook
  WEBHOOK_OUTBOUND:   'WEBHOOK_OUTBOUND',
};

module.exports = { logAudit, logFromRequest, extractRequestInfo, ACTIONS };
