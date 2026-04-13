/**
 * NotificationService — Merkezi bildirim servisi (Faz 4 + Faz 6)
 *
 * Tüm bildirim tipleri (mesaj, talep, hat, sistem) bu servis üzerinden oluşturulur.
 * DB-kalıcı; sayfa yenilemesinde kaybolmaz.
 * Faz 6: kullanıcı online değilse Web Push gönderir.
 */

const pool = require('../config/database');
const { sendPushToUser } = require('../routes/push');

const LIST_LIMIT = 50;
const RETENTION_DAYS = 30;

class NotificationService {
  constructor(io, connectedUsers) {
    this._io = io; // socket.io instance — servis oluşturulurken enjekte edilir
    this._connectedUsers = connectedUsers; // Map<userId, socketId> — online kontrolü için
  }

  /**
   * Yeni bildirim oluştur ve ilgili kanallara ilet.
   * @param {number} userId
   * @param {{ type, severity?, title, body?, metadata?, actionUrl?, channels? }} opts
   */
  async create(userId, { type, severity = 'info', title, body = null, metadata = null, actionUrl = null, channels = ['in_app'] }) {
    // Kontrol karakterlerini temizle (null byte, CRLF vb.)
    const sanitize = (s) => s ? s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '') : s;
    const safeTitle = sanitize(title);
    const safeBody = sanitize(body);

    let row;
    try {
      const result = await pool.query(
        `INSERT INTO notifications (user_id, type, severity, title, body, metadata, action_url, delivered_channels)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [userId, type, severity, safeTitle, safeBody, metadata ? JSON.stringify(metadata) : null, actionUrl, channels]
      );
      row = result.rows[0];
    } catch (err) {
      // notifications tablosu henüz yoksa (migrate çalıştırılmamış) sessizce geç
      if (err.code === '42P01') return null;
      console.error('[NotificationService] create error:', err.message);
      return null;
    }

    // Kullanıcı tercihlerini çek (sessiz saat + tip kanalları)
    let prefs = null;
    try {
      const prefResult = await pool.query(
        'SELECT notify_types, quiet_hours_start, quiet_hours_end FROM user_preferences WHERE user_id = $1',
        [userId]
      );
      prefs = prefResult.rows[0] || null;
    } catch { /* user_preferences yoksa veya kolonlar eksikse yoksay */ }

    // Sessiz saat kontrolü (hat kopması zorunlu bildirim — bypass)
    const isCritical = type === 'connection_lost';
    const inQuietHours = !isCritical && prefs && this._isQuietHours(prefs.quiet_hours_start, prefs.quiet_hours_end);

    // Kanal tercih kontrolü
    const typePrefs = prefs?.notify_types?.[this._normalizeType(type)];

    // Socket ile in-app gönder (in_app tercihi kapalıysa veya sessiz saatteyse bile in-app gönder — panel her zaman dolar)
    if (this._io && channels.includes('in_app')) {
      this._io.to(`user_${userId}`).emit('notification:new', this._serialize(row));
    }

    // Web Push: kullanıcı şu an offline VE sessiz saat değil VE push tercihi açık ise
    const isOnline = this._connectedUsers?.has(userId);
    const pushAllowed = isCritical || (!inQuietHours && (typePrefs ? typePrefs.push : true));
    if (!isOnline && pushAllowed) {
      sendPushToUser(userId, {
        title,
        body: body || '',
        icon: '/icon-192.png',
        badge: '/favicon-48x48.png',
        tag: `notif-${row.id}`,
        url: actionUrl || '/',
      }).catch(() => {});
    }

    return row;
  }

  /** Şu anki saat sessiz saat aralığında mı? */
  _isQuietHours(start, end) {
    if (!start || !end) return false;
    const now = new Date();
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const startMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;
    // Gece yarısını geçen aralık (22:00 – 08:00)
    if (startMinutes > endMinutes) {
      return nowMinutes >= startMinutes || nowMinutes < endMinutes;
    }
    return nowMinutes >= startMinutes && nowMinutes < endMinutes;
  }

  /** Bildirim tipini user_preferences.notify_types anahtarına normalize et */
  _normalizeType(type) {
    if (type === 'message')                             return 'message';
    if (type === 'ticket_new' || type === 'ticket_updated') return 'ticket';
    if (type === 'connection_lost' || type === 'connection_restored') return 'connection';
    if (type === 'webhook_error')                       return 'webhook_error';
    return type;
  }

  /**
   * Bildirim listesi (sayfalı, okunmamış önce)
   * @param {number} userId
   * @param {{ limit?, cursor?, onlyUnread? }} opts
   */
  async list(userId, { limit = LIST_LIMIT, cursor = null, onlyUnread = false } = {}) {
    try {
      const params = [userId, Math.min(limit, 100)];
      let sql = `SELECT * FROM notifications
                 WHERE user_id = $1 AND dismissed_at IS NULL`;

      if (onlyUnread) sql += ' AND read_at IS NULL';

      if (cursor) {
        params.push(cursor);
        sql += ` AND created_at < $${params.length}`;
      }

      sql += ` ORDER BY created_at DESC LIMIT $2`;

      const result = await pool.query(sql, params);
      return result.rows.map(r => this._serialize(r));
    } catch (err) {
      if (err.code === '42P01') return [];
      console.error('[NotificationService] list error:', err.message);
      return [];
    }
  }

  /**
   * Bildirimleri okundu işaretle
   * @param {number} userId
   * @param {number[]} ids
   */
  async markRead(userId, ids) {
    if (!ids?.length) return;
    try {
      await pool.query(
        `UPDATE notifications SET read_at = NOW()
         WHERE user_id = $1 AND id = ANY($2::bigint[]) AND read_at IS NULL`,
        [userId, ids]
      );
    } catch (err) {
      if (err.code !== '42P01') console.error('[NotificationService] markRead error:', err.message);
    }
  }

  /**
   * Tümünü okundu işaretle (tip filtresi opsiyonel)
   * @param {number} userId
   * @param {string?} type
   */
  async markAllRead(userId, type = null) {
    try {
      if (type) {
        await pool.query(
          `UPDATE notifications SET read_at = NOW()
           WHERE user_id = $1 AND type = $2 AND read_at IS NULL AND dismissed_at IS NULL`,
          [userId, type]
        );
      } else {
        await pool.query(
          `UPDATE notifications SET read_at = NOW()
           WHERE user_id = $1 AND read_at IS NULL AND dismissed_at IS NULL`,
          [userId]
        );
      }
    } catch (err) {
      if (err.code !== '42P01') console.error('[NotificationService] markAllRead error:', err.message);
    }
  }

  /**
   * Bildirimi kaldır (panel listesinden sil, 30 gün sonra fiziksel silme)
   * @param {number} userId
   * @param {number} id
   */
  async dismiss(userId, id) {
    try {
      await pool.query(
        `UPDATE notifications SET dismissed_at = NOW()
         WHERE user_id = $1 AND id = $2`,
        [userId, id]
      );
    } catch (err) {
      if (err.code !== '42P01') console.error('[NotificationService] dismiss error:', err.message);
    }
  }

  /**
   * Tüm bildirimleri kaldır (tek SQL — N+1 sorgu önlenir)
   * @param {number} userId
   */
  async dismissAll(userId) {
    try {
      await pool.query(
        `UPDATE notifications SET dismissed_at = NOW()
         WHERE user_id = $1 AND dismissed_at IS NULL`,
        [userId]
      );
    } catch (err) {
      if (err.code !== '42P01') console.error('[NotificationService] dismissAll error:', err.message);
    }
  }

  /**
   * Dismissed + 30 günden eski kayıtları temizle (günlük cron tarafından çağrılır)
   */
  async cleanup() {
    try {
      const result = await pool.query(
        `DELETE FROM notifications
         WHERE dismissed_at IS NOT NULL
           AND dismissed_at < NOW() - ($1 || ' days')::INTERVAL`,
        [RETENTION_DAYS]
      );
      return result.rowCount;
    } catch (err) {
      if (err.code !== '42P01') console.error('[NotificationService] cleanup error:', err.message);
      return 0;
    }
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  _serialize(row) {
    return {
      id: String(row.id),
      type: row.type,
      severity: row.severity,
      title: row.title,
      body: row.body,
      metadata: row.metadata,
      actionUrl: row.action_url,
      read: !!row.read_at,
      createdAt: row.created_at,
      deliveredChannels: row.delivered_channels || [],
    };
  }
}

// Singleton — server.js'de io enjekte edilir
let _instance = null;

module.exports = {
  /**
   * io + connectedUsers enjekte et ve singleton oluştur (server.js startup'ta çağrılır)
   * @param {import('socket.io').Server} io
   * @param {Map<number,string>} connectedUsers - userId → socketId haritası
   */
  init(io, connectedUsers) {
    _instance = new NotificationService(io, connectedUsers);
    return _instance;
  },

  /**
   * Singleton'ı döner; init() önce çağrılmış olmalı
   */
  get instance() {
    return _instance;
  },
};
