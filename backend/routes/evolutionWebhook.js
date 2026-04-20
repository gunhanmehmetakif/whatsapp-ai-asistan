/**
 * POST /api/webhook/evolution
 * Evolution API → Backend direkt webhook endpoint'i.
 * Auth: apikey header == process.env.EVOLUTION_API_KEY
 *
 * events: messages.upsert | connection.update | messages.update
 */

const express = require('express');
const router  = express.Router();
const pool    = require('../config/database');
const { processIncomingMessage } = require('../services/incomingMessageProcessor');

function evolutionAuth(req, res, next) {
  const apikey = req.headers['apikey'] || req.headers['x-api-key'];
  if (!apikey || apikey !== process.env.EVOLUTION_API_KEY) {
    return res.status(401).json({ error: 'Geçersiz API key' });
  }
  next();
}

router.post('/', evolutionAuth, async (req, res) => {
  const { event, instance, data } = req.body;
  if (!event || !instance) {
    return res.status(400).json({ error: 'event ve instance gerekli' });
  }

  // instance adından hat bilgilerini al
  const phoneResult = await pool.query(
    `SELECT id, user_id, name FROM phone_numbers WHERE evolution_instance_name = $1 AND is_active = TRUE`,
    [instance]
  );

  if (phoneResult.rows.length === 0) {
    // Bilinmeyen instance — sessizce 200 döndür
    return res.status(200).json({ success: true, ignored: true });
  }

  const { id: phoneNumberId, user_id: userId, name: phoneName } = phoneResult.rows[0];
  const io = req.app.get('io');

  try {
    if (event === 'messages.upsert') {
      await handleMessagesUpsert(req.app, pool, io, userId, phoneNumberId, phoneName, data);
    } else if (event === 'connection.update') {
      await handleConnectionUpdate(pool, io, userId, phoneNumberId, data, req.app);
    } else if (event === 'messages.update') {
      await handleMessagesUpdate(pool, io, userId, data);
    }
    res.status(200).json({ success: true });
  } catch (err) {
    console.error('[evolutionWebhook] Hata:', err.message);
    res.status(500).json({ error: 'İşleme hatası' });
  }
});

// ─── MESSAGES_UPSERT ─────────────────────────────────────────────────────────

async function handleMessagesUpsert(app, pool, io, userId, phoneNumberId, phoneName, data) {
  if (!data) return;
  const { key, message, messageType, quoted } = data;
  if (!key || !message) return;

  const session_id  = key.remoteJid;
  const fromMe      = key.fromMe === true;
  const mesaj_id    = key.id;
  const sender_type = fromMe ? 'self' : 'customer';

  // messageType → normalizedType
  let normalizedType    = 'text';
  let message_content   = null;
  let file_url          = null;
  let file_name         = null;
  let latitude          = null;
  let longitude         = null;
  let location_name_val = null;

  switch (messageType) {
    case 'conversation':
      normalizedType  = 'text';
      message_content = message.conversation || null;
      break;
    case 'extendedTextMessage':
      normalizedType  = 'text';
      message_content = message.extendedTextMessage?.text || null;
      break;
    case 'imageMessage':
      normalizedType  = 'image';
      file_url        = message.imageMessage?.url || null;
      message_content = message.imageMessage?.caption || null;
      break;
    case 'documentMessage':
    case 'documentWithCaptionMessage':
      normalizedType  = 'file';
      file_url        = message.documentMessage?.url || message.documentWithCaptionMessage?.message?.documentMessage?.url || null;
      file_name       = message.documentMessage?.fileName || message.documentWithCaptionMessage?.message?.documentMessage?.fileName || null;
      break;
    case 'audioMessage':
    case 'pttMessage':
      normalizedType  = 'audio';
      file_url        = message.audioMessage?.url || message.pttMessage?.url || null;
      break;
    case 'videoMessage':
      normalizedType  = 'video';
      file_url        = message.videoMessage?.url || null;
      message_content = message.videoMessage?.caption || null;
      break;
    case 'stickerMessage':
      normalizedType  = 'sticker';
      file_url        = message.stickerMessage?.url || null;
      break;
    case 'locationMessage':
      normalizedType    = 'location';
      latitude          = message.locationMessage?.degreesLatitude;
      longitude         = message.locationMessage?.degreesLongitude;
      location_name_val = message.locationMessage?.name || null;
      break;
    default:
      normalizedType  = 'text';
      message_content = '[Desteklenmeyen mesaj tipi]';
  }

  const context_id = quoted?.key?.id || null;

  await processIncomingMessage(pool, io, app, userId, phoneNumberId, {
    session_id,
    message_type:    normalizedType,
    message_content,
    sender_type,
    mesaj_id,
    context_id,
    file_url,
    file_name,
    latitude,
    longitude,
    location_name:   location_name_val,
  }, phoneName);
}

// ─── CONNECTION_UPDATE ───────────────────────────────────────────────────────

async function handleConnectionUpdate(pool, io, userId, phoneNumberId, data, app) {
  const state       = data?.state;
  const statusReason = data?.statusReason;
  const validStates = ['open', 'connecting', 'refused', 'close'];
  const status      = validStates.includes(state) ? state : 'unknown';

  await pool.query(
    `UPDATE phone_numbers SET connection_status = $1, connection_status_reason = $2, connection_status_at = NOW() WHERE id = $3`,
    [status, statusReason || null, phoneNumberId]
  );

  io.to(`user_${userId}`).emit('phone_connection_update', {
    phone_number_id:           phoneNumberId,
    connection_status:         status,
    connection_status_reason:  statusReason || null,
    connection_status_at:      new Date().toISOString(),
  });

  try {
    const ns = app.get('notifService');
    if (ns && status !== 'connecting' && status !== 'unknown') {
      const pnRow    = await pool.query('SELECT name FROM phone_numbers WHERE id = $1', [phoneNumberId]);
      const phoneName = pnRow.rows[0]?.name || `Hat #${phoneNumberId}`;

      if (status === 'open') {
        await ns.create(userId, {
          type: 'connection_restored', severity: 'info',
          title: `"${phoneName}" hattı bağlandı`,
          metadata: { phone_number_id: phoneNumberId }, actionUrl: '/phones', channels: ['in_app'],
        });
      } else {
        const reasonCode = Number(statusReason);
        const reason = reasonCode === 401 ? 'Cihaz kaldırıldı'
          : reasonCode === 408 ? 'Zaman aşımı'
          : status === 'refused' ? 'QR süresi doldu'
          : 'Bağlantı kesildi';
        await ns.create(userId, {
          type: 'connection_lost', severity: 'error',
          title: `"${phoneName}" hattı bağlantısı kesildi`,
          body: reason,
          metadata: { phone_number_id: phoneNumberId, reason: statusReason },
          actionUrl: '/phones', channels: ['in_app'],
        });
      }
    }
  } catch {}
}

// ─── MESSAGES_UPDATE ─────────────────────────────────────────────────────────

async function handleMessagesUpdate(pool, io, userId, data) {
  if (!Array.isArray(data)) return;

  for (const update of data) {
    const { key, update: upd } = update;
    if (!key?.id || !upd?.status) continue;

    const waId        = key.id;
    const rawStatus   = upd.status;
    let   mesajDurumu = null;

    if (rawStatus === 'DELIVERY_ACK') mesajDurumu = 'delivered';
    else if (rawStatus === 'READ')    mesajDurumu = 'read';
    if (!mesajDurumu) continue;

    try {
      const result = await pool.query(
        `UPDATE "${userId}_chat" SET mesaj_durumu = $1 WHERE whatsapp_message_id = $2 RETURNING id, person_id`,
        [mesajDurumu, waId]
      );

      if (result.rows.length > 0) {
        const pRes = await pool.query(
          `SELECT session_id, phone_number_id FROM "${userId}_people" WHERE id = $1`,
          [result.rows[0].person_id]
        );
        if (pRes.rows.length > 0) {
          io.to(`user_${userId}`).emit('message_status_updated', {
            whatsapp_message_id: waId,
            mesaj_durumu:        mesajDurumu,
            session_id:          pRes.rows[0].session_id,
            phone_number_id:     pRes.rows[0].phone_number_id,
          });
        }
      }
    } catch (e) {
      console.error('[evolutionWebhook] messages.update hatası:', e.message);
    }
  }
}

module.exports = router;
