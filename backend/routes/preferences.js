const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');

// ============================================
// USER PREFERENCES ROUTES
// Kullanıcı ayarlarını yönetme
// ============================================

/**
 * @route   GET /api/preferences
 * @desc    Kullanıcının tercihlerini getir
 * @access  Private
 */
router.get('/', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT
        theme,
        font_size,
        language,
        sound_enabled,
        sound_volume,
        notifications_enabled,
        desktop_notifications,
        email_notifications,
        enter_to_send,
        mute_archived_chats,
        notify_types,
        quiet_hours_start,
        quiet_hours_end,
        muted_sessions,
        created_at,
        updated_at
      FROM user_preferences
      WHERE user_id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      // Eğer yoksa oluştur (trigger zaten yapmalı ama güvenlik için)
      await pool.query(
        `INSERT INTO user_preferences (
          user_id, theme, font_size, language, sound_enabled, sound_volume,
          notifications_enabled, desktop_notifications, email_notifications,
          enter_to_send, mute_archived_chats
        )
        VALUES ($1, 'light', 100, 'tr', true, 70, true, true, false, true, true)
        ON CONFLICT (user_id) DO NOTHING`,
        [userId]
      );

      // Yeni oluşturulanı getir
      const newResult = await pool.query(
        `SELECT
          theme,
          font_size,
          language,
          sound_enabled,
          sound_volume,
          notifications_enabled,
          desktop_notifications,
          email_notifications,
          enter_to_send,
          mute_archived_chats,
          notify_types,
          quiet_hours_start,
          quiet_hours_end,
          muted_sessions,
          created_at,
          updated_at
        FROM user_preferences
        WHERE user_id = $1`,
        [userId]
      );

      return res.json({
        success: true,
        preferences: newResult.rows[0]
      });
    }

    res.json({
      success: true,
      preferences: result.rows[0]
    });

  } catch (error) {
    console.error('Get preferences error:', error.message);
    res.status(500).json({
      success: false,
      error: 'Ayarlar getirilirken hata oluştu'
    });
  }
});

/**
 * @route   PUT /api/preferences
 * @desc    Kullanıcının tercihlerini güncelle
 * @access  Private
 */
router.put('/', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      theme,
      font_size,
      language,
      sound_enabled,
      sound_volume,
      notifications_enabled,
      desktop_notifications,
      email_notifications,
      enter_to_send,
      mute_archived_chats,
      notify_types,
      quiet_hours_start,
      quiet_hours_end,
      muted_sessions,
    } = req.body;

    // Validation
    if (theme && !['light', 'dark', 'system'].includes(theme)) {
      return res.status(400).json({
        success: false,
        error: 'Geçersiz tema seçimi. Desteklenen temalar: light, dark, system'
      });
    }

    if (font_size && (font_size < 70 || font_size > 150)) {
      return res.status(400).json({
        success: false,
        error: 'Yazı boyutu 70-150 arasında olmalıdır'
      });
    }

    if (language && !['tr', 'en', 'de'].includes(language)) {
      return res.status(400).json({
        success: false,
        error: 'Geçersiz dil seçimi. Desteklenen diller: tr, en, de'
      });
    }

    if (sound_volume !== undefined && (sound_volume < 0 || sound_volume > 100)) {
      return res.status(400).json({
        success: false,
        error: 'Ses seviyesi 0-100 arasında olmalıdır'
      });
    }

    // Güncelleme sorgusu - sadece gönderilen alanları güncelle
    const updateFields = [];
    const values = [];
    let paramCount = 1;

    if (theme !== undefined) {
      updateFields.push(`theme = $${paramCount}`);
      values.push(theme);
      paramCount++;
    }

    if (font_size !== undefined) {
      updateFields.push(`font_size = $${paramCount}`);
      values.push(font_size);
      paramCount++;
    }

    if (language !== undefined) {
      updateFields.push(`language = $${paramCount}`);
      values.push(language);
      paramCount++;
    }

    if (sound_enabled !== undefined) {
      updateFields.push(`sound_enabled = $${paramCount}`);
      values.push(sound_enabled);
      paramCount++;
    }

    if (sound_volume !== undefined) {
      updateFields.push(`sound_volume = $${paramCount}`);
      values.push(sound_volume);
      paramCount++;
    }

    if (notifications_enabled !== undefined) {
      updateFields.push(`notifications_enabled = $${paramCount}`);
      values.push(notifications_enabled);
      paramCount++;
    }

    if (desktop_notifications !== undefined) {
      updateFields.push(`desktop_notifications = $${paramCount}`);
      values.push(desktop_notifications);
      paramCount++;
    }

    if (email_notifications !== undefined) {
      updateFields.push(`email_notifications = $${paramCount}`);
      values.push(email_notifications);
      paramCount++;
    }

    if (enter_to_send !== undefined) {
      updateFields.push(`enter_to_send = $${paramCount}`);
      values.push(enter_to_send);
      paramCount++;
    }

    if (mute_archived_chats !== undefined) {
      updateFields.push(`mute_archived_chats = $${paramCount}`);
      values.push(mute_archived_chats);
      paramCount++;
    }

    if (notify_types !== undefined) {
      // Whitelist doğrulama: yalnız bilinen tipler ve boolean kanal değerleri kabul edilir
      const allowedTypes = ['message', 'ticket', 'connection', 'webhook_error'];
      const allowedChannels = ['in_app', 'desktop', 'sound', 'push'];
      if (typeof notify_types !== 'object' || notify_types === null || Array.isArray(notify_types)) {
        return res.status(400).json({ success: false, error: 'notify_types geçersiz format' });
      }
      for (const [key, val] of Object.entries(notify_types)) {
        if (!allowedTypes.includes(key)) {
          return res.status(400).json({ success: false, error: `Geçersiz bildirim tipi: ${key}` });
        }
        if (typeof val !== 'object' || val === null) {
          return res.status(400).json({ success: false, error: `Geçersiz kanal objesi: ${key}` });
        }
        for (const [ch, enabled] of Object.entries(val)) {
          if (!allowedChannels.includes(ch) || typeof enabled !== 'boolean') {
            return res.status(400).json({ success: false, error: `Geçersiz kanal: ${key}.${ch}` });
          }
        }
      }
      updateFields.push(`notify_types = $${paramCount}::jsonb`);
      values.push(JSON.stringify(notify_types));
      paramCount++;
    }

    if (quiet_hours_start !== undefined) {
      updateFields.push(`quiet_hours_start = $${paramCount}`);
      values.push(quiet_hours_start || null); // boş string → NULL
      paramCount++;
    }

    if (quiet_hours_end !== undefined) {
      updateFields.push(`quiet_hours_end = $${paramCount}`);
      values.push(quiet_hours_end || null);
      paramCount++;
    }

    if (muted_sessions !== undefined) {
      if (!Array.isArray(muted_sessions) || muted_sessions.length > 500
          || !muted_sessions.every(s => typeof s === 'string' && s.length <= 120)) {
        return res.status(400).json({ success: false, error: 'muted_sessions geçersiz (max 500 string öğe, her biri max 120 karakter)' });
      }
      updateFields.push(`muted_sessions = $${paramCount}`);
      values.push(muted_sessions);
      paramCount++;
    }

    if (updateFields.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Güncellenecek alan belirtilmedi'
      });
    }

    values.push(userId); // Son parametre userId

    const result = await pool.query(
      `UPDATE user_preferences 
       SET ${updateFields.join(', ')}
       WHERE user_id = $${paramCount}
       RETURNING theme, font_size, language, sound_enabled, sound_volume,
                 notifications_enabled, desktop_notifications, email_notifications,
                 enter_to_send, mute_archived_chats,
                 notify_types, quiet_hours_start, quiet_hours_end, muted_sessions,
                 updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Kullanıcı ayarları bulunamadı'
      });
    }

    res.json({
      success: true,
      message: 'Ayarlar başarıyla güncellendi',
      preferences: result.rows[0]
    });

    // Audit log: ayarlar değiştirildi
    await logFromRequest(req, ACTIONS.SETTINGS_CHANGED, 'settings', userId, { changed_fields: Object.keys(req.body).filter(k => req.body[k] !== undefined) });

  } catch (error) {
    console.error('Update preferences error:', error.message);
    res.status(500).json({
      success: false,
      error: 'Ayarlar güncellenirken hata oluştu'
    });
  }
});

/**
 * @route   POST /api/preferences/reset
 * @desc    Kullanıcının tercihlerini varsayılana döndür
 * @access  Private
 */
router.post('/reset', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `UPDATE user_preferences 
       SET 
         theme = 'light',
         font_size = 100,
         language = 'tr',
         sound_enabled = true,
         sound_volume = 70,
         notifications_enabled = true,
         desktop_notifications = true,
         email_notifications = false,
         enter_to_send = true,
         mute_archived_chats = true
       WHERE user_id = $1
       RETURNING theme, font_size, language, sound_enabled, sound_volume,
                 notifications_enabled, desktop_notifications, email_notifications,
                 enter_to_send, mute_archived_chats,
                 notify_types, quiet_hours_start, quiet_hours_end, muted_sessions,
                 updated_at`,
      [userId]
    );

    res.json({
      success: true,
      message: 'Ayarlar varsayılana döndürüldü',
      preferences: result.rows[0]
    });

  } catch (error) {
    console.error('Reset preferences error:', error.message);
    res.status(500).json({
      success: false,
      error: 'Ayarlar sıfırlanırken hata oluştu'
    });
  }
});

module.exports = router;
