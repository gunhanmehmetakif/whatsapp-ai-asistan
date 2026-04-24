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
const { parseEvolutionMessage } = require('../services/evolutionMessageParser');
const systemSettings = require('../services/systemSettings');
const evolutionService = require('../services/evolutionService');
const historySync = require('../services/evolutionHistorySync');
const { getUserDEK, encryptJSON, decryptJSON } = require('../utils/encryption');

// Hat bağlantısı 'open' olduğunda syncChatList'i kendiliğinden tetikle.
// In-memory cooldown: aynı hat için 5 dakika içinde ikinci kez koşmasın.
// (Sunucu restart olursa cooldown sıfırlanır — tekrar sync olması zararsız.)
const autoSyncLastAt = new Map(); // phoneNumberId → ts
const AUTO_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
// Yeni bağlanan hatta Evolution WhatsApp chat listesini hemen doldurmuyor
// (Baileys senkron sürüyor). İlk sync'i küçük bir delay ile çalıştır, sonuç
// boşsa tek retry.
const INITIAL_SYNC_DELAY_MS = 5 * 1000;
const RETRY_SYNC_DELAY_MS   = 30 * 1000;

function runSyncWithRetry(pool, userId, phone, delayMs, isRetry) {
  setTimeout(() => {
    historySync.syncChatList(pool, userId, phone)
      .then(r => {
        const tag = isRetry ? ' (retry)' : '';
        console.log(`[autoSync] hat=${phone.id} added=${r.added} updated=${r.updated} total=${r.total}${tag}`);
        // Evolution henüz chat'leri doldurmamışsa (toplam 0) bir kez daha dene.
        if (!isRetry && r.total === 0) {
          runSyncWithRetry(pool, userId, phone, RETRY_SYNC_DELAY_MS, true);
        }
      })
      .catch(err => console.error(`[autoSync] hat=${phone.id} başarısız:`, err.message));
  }, delayMs);
}

function maybeAutoSyncChats(pool, userId, phone) {
  const now = Date.now();
  const last = autoSyncLastAt.get(phone.id) || 0;
  if (now - last < AUTO_SYNC_COOLDOWN_MS) return;
  autoSyncLastAt.set(phone.id, now);
  runSyncWithRetry(pool, userId, phone, INITIAL_SYNC_DELAY_MS, false);
}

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
  // Tanı: webhook ulaşıp ulaşmadığını görmek için kısa log. Özellikle medya
  // payload boyutunu izlemek için content-length'e bakılıyor.
  const cl = req.headers['content-length'] || '?';
  console.log(`[evolutionWebhook] evt=${event || '?'} inst=${instance || '?'} size=${cl}B`);
  if (!event || !instance) {
    forwardUnknown('missing_event_or_instance', req);
    return res.status(400).json({ error: 'event ve instance gerekli' });
  }

  // instance adından hat bilgilerini al
  const phoneResult = await pool.query(
    `SELECT id, user_id, name, evolution_instance_name, evolution_instance_key
       FROM phone_numbers WHERE evolution_instance_name = $1 AND is_active = TRUE`,
    [instance]
  );

  if (phoneResult.rows.length === 0) {
    forwardUnknown('unknown_instance', req);
    return res.status(200).json({ success: true, ignored: true });
  }

  const {
    id:                       phoneNumberId,
    user_id:                  userId,
    name:                     phoneName,
    evolution_instance_name:  instanceName,
    evolution_instance_key:   instanceKey,
  } = phoneResult.rows[0];
  const io = req.app.get('io');

  try {
    if (event === 'messages.upsert') {
      await handleMessagesUpsert(req.app, pool, io, userId, phoneNumberId, phoneName, data, req, instanceName, instanceKey);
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

async function handleMessagesUpsert(app, pool, io, userId, phoneNumberId, phoneName, data, req, instanceName, instanceKey) {
  const parsed = parseEvolutionMessage(data);

  if (parsed.kind === 'ignore') {
    // no_key_or_message / broadcast / no_remote_jid — sessizce atla.
    return;
  }

  if (parsed.kind === 'reaction') {
    if (!parsed.target_wa_id) return;
    await handleReactionUpsert(
      pool, io, userId, phoneNumberId, parsed.session_id,
      { key: { id: parsed.target_wa_id }, text: parsed.emoji },
      parsed.fromMe
    );
    return;
  }

  if (parsed.unknownType && req) {
    forwardUnknown(`unknown_messageType:${data.messageType}`, req);
  }

  // Echo short-circuit: kendi gönderdiğimiz mesaj (fromMe=true) Evolution
  // tarafından webhook'a geri gelebiliyor. whatsapp_message_id UNIQUE olduğu
  // için DB'de çakışmıyor ama base64 decrypt / R2 upload gereksiz çalışıyor.
  if (parsed.fromMe && parsed.mesaj_id) {
    const existing = await pool.query(
      `SELECT 1 FROM "${userId}_chat" WHERE whatsapp_message_id = $1 LIMIT 1`,
      [parsed.mesaj_id]
    );
    if (existing.rows.length > 0) return;
  }

  // Medya base64 fallback — büyük dosyalarda webhook'ta base64 gelmez; Evolution
  // sunucu tarafında decrypt edip ham binary'yi döndürsün. WhatsApp CDN URL'si
  // AES şifreli olduğundan base64 elde edilemezse file_url düşürülür.
  let file_url    = parsed.file_url;
  let file_base64 = parsed.file_base64;
  if (['image', 'file', 'video', 'audio', 'sticker'].includes(parsed.normalizedType)) {
    if (!file_base64 && instanceName) {
      try {
        file_base64 = await evolutionService.getBase64FromMedia(instanceName, instanceKey, {
          key:         parsed.rawKey,
          message:     parsed.rawMessage,
          messageType: parsed.rawMessageType,
        });
      } catch (e) {
        console.error('[evolutionWebhook] getBase64FromMedia başarısız:', e.message);
      }
    }
    if (!file_base64 && file_url && /(?:mmg\.whatsapp\.net|\.whatsapp\.net|media\.whatsapp)/.test(file_url)) {
      console.warn('[evolutionWebhook] Medya decrypt edilemedi, dosya atlanıyor (wa_id=', parsed.mesaj_id, ')');
      file_url = null;
    }
  }

  await processIncomingMessage(pool, io, app, userId, phoneNumberId, {
    session_id:      parsed.session_id,
    is_group:        parsed.is_group,
    message_type:    parsed.normalizedType,
    message_content: parsed.message_content,
    sender_type:     parsed.sender_type,
    mesaj_id:        parsed.mesaj_id,
    context_id:      parsed.context_id,
    file_url,
    file_base64,
    file_name:       parsed.file_name,
    file_type:       parsed.file_type,
    latitude:        parsed.latitude,
    longitude:       parsed.longitude,
    location_name:   parsed.location_name,
    push_name:       parsed.push_name,
    message_timestamp: parsed.message_timestamp,
  }, phoneName);
}

// ─── CONNECTION_UPDATE ───────────────────────────────────────────────────────

async function handleConnectionUpdate(pool, io, userId, phoneNumberId, data, app) {
  const state       = data?.state;
  const statusReason = data?.statusReason;
  // 'qr' Evolution'ın QR ürettiği geçici durumdur — 'connecting' ile aynı
  // anlamda; frontend QR modal'ı bu durumda da "connecting" gibi davranmalı.
  const validStates = ['open', 'connecting', 'refused', 'close', 'qr'];
  const dbState     = state === 'qr' ? 'connecting' : state;
  const status      = validStates.includes(state) ? dbState : 'unknown';

  await pool.query(
    `UPDATE phone_numbers SET connection_status = $1, connection_status_reason = $2, connection_status_at = NOW() WHERE id = $3`,
    [status, statusReason || null, phoneNumberId]
  );

  // Bağlantı açıldığında kişi listesini arka planda Evolution'dan çek.
  if (status === 'open') {
    try {
      const { rows } = await pool.query(
        `SELECT id, name, evolution_instance_name, evolution_instance_key
           FROM phone_numbers WHERE id = $1`,
        [phoneNumberId]
      );
      if (rows[0]?.evolution_instance_name) {
        maybeAutoSyncChats(pool, userId, rows[0]);
      }
    } catch (e) {
      console.error('[autoSync] phone lookup başarısız:', e.message);
    }
  }

  // QR üretildiğinde frontend'e canlı push — modalı açık kullanıcı polling
  // yapmadan yeni QR'i görür.
  const qrBase64 = state === 'qr'
    ? (data?.qrcode?.base64 || data?.qr?.base64 || data?.base64 || null)
    : null;

  io.to(`user_${userId}`).emit('phone_connection_update', {
    phone_number_id:           phoneNumberId,
    connection_status:         status,
    connection_status_reason:  statusReason || null,
    connection_status_at:      new Date().toISOString(),
    ...(qrBase64 ? { qr_base64: qrBase64 } : {}),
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

  // Evolution/Baileys status kodları: 0=ERROR, 1=PENDING, 2=SERVER_ACK,
  // 3=DELIVERY_ACK, 4=READ, 5=PLAYED. Hem string hem numeric gelebiliyor.
  const NUMERIC_STATUS = { 2: 'SERVER_ACK', 3: 'DELIVERY_ACK', 4: 'READ', 5: 'PLAYED' };

  for (const update of updates) {
    const waId      = update.keyId || update.key?.id || null;
    let rawStatus   = update.status || update.update?.status || null;
    if (!waId || rawStatus == null) continue;

    if (typeof rawStatus === 'number') {
      rawStatus = NUMERIC_STATUS[rawStatus] || null;
    }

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

// ─── REACTION (messages.upsert içinden) ──────────────────────────────────────

async function handleReactionUpsert(pool, io, userId, phoneNumberId, session_id, reactionMessage, fromMe) {
  const targetWaId = reactionMessage?.key?.id;
  const emoji      = reactionMessage?.text || '';
  if (!targetWaId) return;

  const msgRes = await pool.query(
    `SELECT c.id, c.reactions, p.session_id
       FROM "${userId}_chat" c
       JOIN "${userId}_people" p ON p.id = c.person_id
      WHERE c.whatsapp_message_id = $1 AND p.phone_number_id = $2`,
    [targetWaId, phoneNumberId]
  );
  if (msgRes.rows.length === 0) return;

  const msg = msgRes.rows[0];
  const dek = await getUserDEK(pool, userId);
  const current = decryptJSON(msg.reactions, dek) || {};

  // `from` anahtarı: gönderen customer ise session_id; self ise 'self'.
  const from = fromMe ? 'self' : session_id;
  if (!emoji || emoji.trim() === '') {
    delete current[from];
  } else {
    current[from] = emoji;
  }

  const encReactions = Object.keys(current).length > 0 ? encryptJSON(current, dek) : '{}';
  await pool.query(
    `UPDATE "${userId}_chat" SET reactions = $1::jsonb WHERE id = $2`,
    [encReactions, msg.id]
  );

  io.to(`user_${userId}`).emit('reaction_update', {
    message_id:      msg.id,
    session_id:      msg.session_id,
    phone_number_id: phoneNumberId,
    reactions:       current,
  });
}

module.exports = router;
