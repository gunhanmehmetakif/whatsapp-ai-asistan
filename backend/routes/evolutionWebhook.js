/**
 * POST /api/webhook/evolution
 * Evolution API → Backend direkt webhook endpoint'i.
 * Auth: apikey header == process.env.EVOLUTION_API_KEY
 *
 * events: messages.upsert | connection.update | messages.update
 */

const express = require('express');
const axios   = require('axios');
const router  = express.Router();
const pool    = require('../config/database');
const { processIncomingMessage } = require('../services/incomingMessageProcessor');
const systemSettings = require('../services/systemSettings');

// Bilinmeyen/hatalı Evolution webhook payload'larını debug amaçlı n8n'e forward eder.
// EVOLUTION_DEBUG_WEBHOOK_URL set edilmemişse no-op. Fire-and-forget: response'u bekletmez.
function forwardUnknown(reason, req) {
  const url = process.env.EVOLUTION_DEBUG_WEBHOOK_URL;
  if (!url) return;
  const cleanIP = (req.ip || '').replace(/^::ffff:/, '');
  axios.post(url, {
    reason,
    ip: cleanIP,
    path: req.originalUrl || req.path,
    headers: {
      'content-type': req.headers['content-type'],
      'user-agent':   req.headers['user-agent'],
      'apikey':       req.headers['apikey'] ? '[present]' : undefined,
    },
    body: req.body,
    at: new Date().toISOString(),
  }, { timeout: 5000 }).catch(() => { /* sessiz */ });
}

// Evolution API genellikle Docker network içinden POST atar; apikey header'ını
// setWebhook payload'ında biz inject ediyoruz. İki katmanlı doğrulama:
// 1) Docker iç ağı / localhost ise direkt geçir.
// 2) Dış IP ise apikey header EVOLUTION_API_KEY ile eşleşmeli.
function evolutionAuth(req, res, next) {
  const cleanIP = (req.ip || req.connection?.remoteAddress || '').replace(/^::ffff:/, '');
  const isInternal =
    cleanIP === '127.0.0.1' || cleanIP === '::1' ||
    /^10\./.test(cleanIP) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(cleanIP) ||
    /^192\.168\./.test(cleanIP);

  if (isInternal) return next();

  const apikey = req.headers['apikey'] || req.headers['x-api-key'];
  if (apikey && apikey === process.env.EVOLUTION_API_KEY) return next();

  console.warn(`[evolutionWebhook] Reddedildi: ip=${cleanIP} apikey=${apikey ? 'mevcut' : 'yok'}`);
  forwardUnknown('auth_failed', req);
  return res.status(401).json({ error: 'Geçersiz API key veya IP' });
}

router.post('/', evolutionAuth, async (req, res) => {
  // Admin panelden "tüm istekleri n8n'e aynala" toggle'ı açıksa her payload'ı forward et.
  try {
    if (await systemSettings.get('evolution_debug_mirror_all') === true) {
      forwardUnknown('mirror_all', req);
    }
  } catch { /* ayar okunamazsa webhook'u engelleme */ }

  const { event, instance, data } = req.body;
  if (!event || !instance) {
    forwardUnknown('missing_event_or_instance', req);
    return res.status(400).json({ error: 'event ve instance gerekli' });
  }

  // instance adından hat bilgilerini al
  const phoneResult = await pool.query(
    `SELECT id, user_id, name FROM phone_numbers WHERE evolution_instance_name = $1 AND is_active = TRUE`,
    [instance]
  );

  if (phoneResult.rows.length === 0) {
    forwardUnknown('unknown_instance', req);
    return res.status(200).json({ success: true, ignored: true });
  }

  const { id: phoneNumberId, user_id: userId, name: phoneName } = phoneResult.rows[0];
  const io = req.app.get('io');

  try {
    if (event === 'messages.upsert') {
      await handleMessagesUpsert(req.app, pool, io, userId, phoneNumberId, phoneName, data, req);
    } else if (event === 'connection.update') {
      await handleConnectionUpdate(pool, io, userId, phoneNumberId, data, req.app);
    } else if (event === 'messages.update') {
      await handleMessagesUpdate(pool, io, userId, data);
    } else {
      forwardUnknown(`unknown_event:${event}`, req);
    }
    res.status(200).json({ success: true });
  } catch (err) {
    console.error('[evolutionWebhook] Hata:', err.message);
    forwardUnknown(`handler_exception:${err.message}`, req);
    res.status(500).json({ error: 'İşleme hatası' });
  }
});

// ─── MESSAGES_UPSERT ─────────────────────────────────────────────────────────

async function handleMessagesUpsert(app, pool, io, userId, phoneNumberId, phoneName, data, req) {
  if (!data) return;
  const { key, message, messageType, quoted } = data;
  if (!key || !message) return;

  const session_id  = key.remoteJid;
  const fromMe      = key.fromMe === true;
  const mesaj_id    = key.id;
  const sender_type = fromMe ? 'self' : 'customer';

  // Evolution v2 (base64=true) ile gelen ham içerik:
  // - data.message.base64           (en yaygın)
  // - data.message.{type}.base64    (bazı sürümlerde)
  let normalizedType    = 'text';
  let message_content   = null;
  let file_url          = null;
  let file_name         = null;
  let file_type         = null;
  let file_base64       = null;
  let latitude          = null;
  let longitude         = null;
  let location_name_val = null;

  const typedNode = message?.[messageType] || null;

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
      file_url        = typedNode?.url || null;
      file_type       = typedNode?.mimetype || 'image/jpeg';
      message_content = typedNode?.caption || null;
      break;
    case 'documentMessage':
    case 'documentWithCaptionMessage': {
      const docNode = message.documentMessage
        || message.documentWithCaptionMessage?.message?.documentMessage
        || null;
      normalizedType = 'file';
      file_url       = docNode?.url || null;
      file_name      = docNode?.fileName || null;
      file_type      = docNode?.mimetype || 'application/octet-stream';
      message_content = docNode?.caption || null;
      break;
    }
    case 'audioMessage':
    case 'pttMessage':
      normalizedType  = 'audio';
      file_url        = typedNode?.url || null;
      file_type       = typedNode?.mimetype || 'audio/ogg';
      break;
    case 'videoMessage':
      normalizedType  = 'video';
      file_url        = typedNode?.url || null;
      file_type       = typedNode?.mimetype || 'video/mp4';
      message_content = typedNode?.caption || null;
      break;
    case 'stickerMessage':
      normalizedType  = 'sticker';
      file_url        = typedNode?.url || null;
      file_type       = typedNode?.mimetype || 'image/webp';
      break;
    case 'locationMessage':
      normalizedType    = 'location';
      latitude          = typedNode?.degreesLatitude;
      longitude         = typedNode?.degreesLongitude;
      location_name_val = typedNode?.name || null;
      break;
    default:
      normalizedType  = 'text';
      message_content = '[Desteklenmeyen mesaj tipi]';
      if (req) forwardUnknown(`unknown_messageType:${messageType}`, req);
  }

  // Base64 yakalama: Evolution v2 base64 etkinse ham binary buradan gelir.
  // WhatsApp medya URL'leri AES ile şifreli olduğu için file_url'i indirmeye
  // çalışmak işe yaramaz; base64 önceliklidir.
  if (['image', 'file', 'video', 'audio', 'sticker'].includes(normalizedType)) {
    file_base64 = message?.base64
      || typedNode?.base64
      || data?.message?.mediaBase64
      || data?.base64
      || null;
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
    file_base64,
    file_name,
    file_type,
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
  // Evolution v2 iki farklı format gönderebiliyor:
  //   a) Düz object: { keyId, status, fromMe, remoteJid, ... }
  //   b) Baileys dizi: [{ key: { id, fromMe }, update: { status } }]
  // İkisini de aynı iç formata normalize et.
  const updates = Array.isArray(data) ? data : (data ? [data] : []);

  for (const update of updates) {
    const waId      = update.keyId || update.key?.id || null;
    const rawStatus = update.status || update.update?.status || null;
    if (!waId || !rawStatus) continue;

    let mesajDurumu = null;
    if (rawStatus === 'DELIVERY_ACK' || rawStatus === 'SERVER_ACK') mesajDurumu = 'delivered';
    else if (rawStatus === 'READ' || rawStatus === 'PLAYED')        mesajDurumu = 'read';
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
            message_id:          result.rows[0].id,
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
