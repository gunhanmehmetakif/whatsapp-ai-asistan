const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const axios = require('axios');
const { verifyToken } = require('../middleware/auth');
const { verifyWebhookKey } = require('../middleware/webhookAuth');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const { sendPushToUser } = require('./push');
const storageService = require('../services/storageService');
const { getUserDEK, encryptText, decryptText, encryptJSON, decryptJSON, encryptFile, decryptFile } = require('../utils/encryption');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');
const { validateWebhookUrl, validateWebhookUrlStrict } = require('../utils/webhookValidator');

// ─── Webhook Yardımcı Fonksiyonları ───

/**
 * n8n'e gönderilecek payload'ı standart formatta oluşturur.
 * Tüm outbound webhook çağrıları bu fonksiyonu kullanmalıdır.
 */
function buildWebhookPayload({ session_id, message_type, message_content, context_message_id, file_base64, file_name, file_size, file_type, file_id, template_name, template_language, template_variables, timestamp }) {
  const payload = { session_id, message_type, timestamp };

  if (message_content != null) payload.message_content = message_content;
  if (context_message_id)   payload.context_message_id = context_message_id;
  if (file_base64)          payload.file_base64 = file_base64;
  if (file_name)            payload.file_name = file_name;
  if (file_size != null)    payload.file_size = file_size;
  if (file_type)            payload.file_type = file_type;
  if (file_id)              payload.file_id = file_id;
  if (template_name)        payload.template_name = template_name;
  if (template_language)    payload.template_language = template_language;
  if (template_variables)   payload.template_variables = template_variables;

  return payload;
}

/**
 * Webhook response'undan WhatsApp message ID'yi çıkarır.
 * n8n formatı: { message_id: "wamid..." }
 * WhatsApp API formatı: { messages: [{ id: "wamid..." }] }
 * Alternatif formatlar da desteklenir.
 */
function extractWhatsappMessageId(responseData) {
  if (!responseData) return null;
  // Format 1: n8n — { message_id: "wamid..." }
  if (responseData.message_id) return responseData.message_id;
  // Format 2: WhatsApp Cloud API — { messages: [{ id: "wamid..." }] }
  if (responseData.messages && responseData.messages[0]?.id) return responseData.messages[0].id;
  // Format 3: Düz ID — { id: "wamid..." }
  if (responseData.id && typeof responseData.id === 'string') return responseData.id;
  // Format 4: data wrapper — { data: { message_id: ... } }
  if (responseData.data) return extractWhatsappMessageId(responseData.data);
  // Format 5: result wrapper — { result: { message_id: ... } }
  if (responseData.result) return extractWhatsappMessageId(responseData.result);
  return null;
}

/**
 * Webhook'a istek gönderir, SSRF kontrolü yapar, WA message ID'yi DB'ye kaydeder.
 * Timeout ve hata durumlarını tek merkezden yönetir.
 * @returns {{ success: boolean, whatsappMessageId: string|null, error: string|null }}
 */
async function callWebhook(webhookUrl, payload, messageId, userId) {
  if (!webhookUrl) {
    console.warn(`User ${userId} has no webhook URL configured`);
    return { success: false, whatsappMessageId: null, error: 'Webhook URL tanımlanmamış' };
  }

  try {
    const urlCheck = await validateWebhookUrlStrict(webhookUrl);
    if (!urlCheck.safe) {
      console.warn(`⚠️ SSRF engellendi: userId=${userId}, reason=${urlCheck.reason}`);
      return { success: false, whatsappMessageId: null, error: 'Webhook URL güvenli değil' };
    }

    const webhookResponse = await axios.post(webhookUrl, payload, {
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' },
      // Büyük dosyalar için body limit artır
      maxContentLength: 150 * 1024 * 1024,
      maxBodyLength: 150 * 1024 * 1024,
    });

    const responseData = webhookResponse.data;

    // Webhook'tan hata yanıtı geldiyse: { "error": "..." }
    if (responseData && responseData.error) {
      const webhookError = String(responseData.error);
      console.warn(`⚠️ [callWebhook] Webhook hata döndürdü: User=${userId}, MsgID=${messageId}, Hata=${webhookError}`);
      if (messageId) {
        await pool.query(
          `UPDATE "${userId}_chat" SET mesaj_durumu = 'failed', webhook_error = $1 WHERE id = $2`,
          [webhookError, messageId]
        );
      }
      return { success: false, whatsappMessageId: null, mesaj_durumu: 'failed', webhookError, isTimeout: false };
    }

    const whatsappMessageId = extractWhatsappMessageId(responseData);

    // n8n'den message_id geldiyse mesaj WhatsApp'a ulaştı demektir → 'sent'
    if (whatsappMessageId) {
      console.log(`✅ [callWebhook] WhatsApp ID alındı: User=${userId}, MsgID=${messageId}, WaID=${whatsappMessageId}`);
    } else {
      console.warn(`⚠️ [callWebhook] WhatsApp ID alınamadı! User=${userId}, MsgID=${messageId}`);
      console.warn(`   Webhook yanıtı:`, JSON.stringify(responseData)?.substring(0, 500));
    }

    // Başarılıysa: whatsapp_message_id kaydet + durumu 'sent' yap
    if (messageId) {
      await pool.query(
        `UPDATE "${userId}_chat" SET whatsapp_message_id = $1, mesaj_durumu = 'sent' WHERE id = $2`,
        [whatsappMessageId, messageId]
      );
    }

    return { success: true, whatsappMessageId, mesaj_durumu: 'sent', webhookError: null };

  } catch (webhookErr) {
    console.error(`Webhook error (user ${userId}):`, webhookErr.message);
    const error = webhookErr.message;

    // Timeout: n8n yavaş yanıt verdi ama mesajı göndermiş olabilir.
    // 'failed' YAPMA — durum null (pending) kalsın.
    // Gerçek hata (4xx/5xx, ağ hatası): failed yap.
    const isTimeout = webhookErr.code === 'ECONNABORTED' ||
                      webhookErr.message?.includes('timeout');

    if (messageId) {
      if (!isTimeout) {
        await pool.query(
          `UPDATE "${userId}_chat" SET mesaj_durumu = 'failed', webhook_error = $1 WHERE id = $2`,
          [error, messageId]
        );
      } else {
        console.warn(`⚠️ Webhook timeout: User ${userId}, message ${messageId} — pending olarak bırakıldı`);
      }
    }

    return { success: false, whatsappMessageId: null, mesaj_durumu: isTimeout ? null : 'failed', webhookError: isTimeout ? null : error, isTimeout };
  }
}

/**
 * phone_number_id doğrulama yardımcısı
 * Verilen değeri integer olarak parse eder ve kullanıcıya ait olduğunu doğrular.
 * @returns {{ valid: boolean, phoneNumberId: number|null, error: string|null }}
 */
const validatePhoneNumberId = async (rawValue, userId) => {
  const parsed = parseInt(rawValue, 10);
  if (!parsed || isNaN(parsed)) {
    return { valid: false, phoneNumberId: null, error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' };
  }
  const check = await pool.query(
    'SELECT id FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
    [parsed, userId]
  );
  if (check.rows.length === 0) {
    return { valid: false, phoneNumberId: null, error: 'Bu hat size ait değil veya aktif değil' };
  }
  return { valid: true, phoneNumberId: parsed, error: null };
};

// Pasif hatlar dahil sahiplik kontrolü (silme işlemleri için)
const validatePhoneNumberIdAllowInactive = async (rawValue, userId) => {
  const parsed = parseInt(rawValue, 10);
  if (!parsed || isNaN(parsed)) {
    return { valid: false, phoneNumberId: null, error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' };
  }
  const check = await pool.query(
    'SELECT id FROM phone_numbers WHERE id = $1 AND user_id = $2',
    [parsed, userId]
  );
  if (check.rows.length === 0) {
    return { valid: false, phoneNumberId: null, error: 'Bu hat size ait değil' };
  }
  return { valid: true, phoneNumberId: parsed, error: null };
};

// Multer yapılandırması — Tamamen R2, disk kullanılmıyor
const multerStorage = multer.memoryStorage();

// Dosya filtresi (güvenlik - sadece tehlikeli dosyaları engelle)
const fileFilter = (req, file, cb) => {
  // Tehlikeli dosya uzantılarını engelle
  const blockedExtensions = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.scr', '.vbs', '.js', '.jar'];
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (blockedExtensions.includes(ext)) {
    cb(new Error('Bu dosya tipi güvenlik nedeniyle engellendi'), false);
  } else {
    // WhatsApp'tan gelen tüm diğer dosya türlerini kabul et
    cb(null, true);
  }
};

const upload = multer({
  storage: multerStorage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100 MB limit (WhatsApp'ın maksimum döküman limiti)
  }
});

/**
 * POST /api/messages/incoming
 * Dışarıdan gelen mesajları kabul eder (webhook endpoint)
 * GÜVENLİK: Kullanıcıya özel API key ile kimlik doğrulama
 * Body: {
 *   session_id, message_type, message_content?,
 *   file_base64?, file_url?, file_name?, file_type?
 * }
 * NOT: session_id zorunludur. phone_number_id webhook auth middleware'den gelir.
 */
router.post('/incoming', verifyWebhookKey, [
  body('session_id').notEmpty().withMessage('session_id gerekli').isString(),
  body('message_type').isIn(['text', 'image', 'file', 'document', 'video', 'audio', 'location', 'sticker']).withMessage('Geçersiz mesaj formatı'),
  body('sender_type').optional().isIn(['customer', 'ai', 'self']).withMessage('Geçersiz sender_type — customer, ai veya self olmalı'),
  body('mesaj_id').optional().isString(),
  body('context_id').optional().isString(), // Yanıtlanan mesajın whatsapp_message_id'si
  body('message_content').optional().isString(),
  body('latitude').optional().isFloat({ min: -90, max: 90 }),
  body('longitude').optional().isFloat({ min: -180, max: 180 }),
  body('location_name').optional().isString(), // Adres/yer adı (opsiyonel)
  body('file_base64').optional().isString(),
  body('file_url').optional().isString(),
  body('file_name').optional().isString(),
  body('file_type').optional().isString(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  // Kullanıcı kimliği API key'den gelir (middleware tarafından set edilir)
  const kullancı_id = req.webhookUser.id;
  const phone_number_id = req.webhookUser.phone_number_id;

  const {
    session_id, mesaj_id, message_content,
    file_base64, file_url, file_name, file_type, context_id,
    latitude, longitude, location_name
  } = req.body;
  // WhatsApp 'document' → sistemde 'file' olarak normalize et
  const message_type = req.body.message_type === 'document' ? 'file' : req.body.message_type;
  // Gönderici tipi:
  //   'customer' — müşteriden gelen mesaj (default)
  //   'ai'       — n8n AI bot cevabı, giden
  //   'self'     — Evolution QR hatlarda telefondan/Telegram'dan gönderilmiş mesaj, giden
  const rawSenderType = req.body.sender_type;
  const senderType = (rawSenderType === 'ai' || rawSenderType === 'self') ? rawSenderType : 'customer';
  const direction  = senderType === 'customer' ? 'in' : 'out';
  const mesajDurumu = senderType === 'customer' ? 'delivered' : 'sent';

  if (senderType === 'self') {
    const logId = session_id ? session_id.replace(/.(?=.{4})/g, '*') : '???';
    console.log(`📱 [self] Telefondan gönderilen mesaj alındı — session: ${logId}, hat: ${req.webhookUser.phone_number_id}, tür: ${message_type}`);
  }

  // Konum mesajı için lat/lng zorunlu
  if (message_type === 'location' && (latitude == null || longitude == null)) {
    return res.status(400).json({ error: 'Konum mesajı için latitude ve longitude gereklidir' });
  }

  try {
    // Kullanıcı varlığı API key middleware'i tarafından doğrulandı

    // People tablosunda kişi var mı kontrol et (session_id + phone_number_id ile)
    const peopleCheck = await pool.query(
      `SELECT id, is_blocked FROM "${kullancı_id}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // Engelleme kontrolü - eğer kişi engellenmiş ise mesaj kabul etme
    if (peopleCheck.rows.length > 0 && peopleCheck.rows[0].is_blocked === true) {
      const logId = session_id.replace(/.(?=.{4})/g, '*');
      console.log(`🚫 Engellenmiş kişiden mesaj engellendi: ${logId}`);
      return res.status(403).json({ error: 'Bu kişi engellenmiş, mesaj kabul edilmedi.' });
    }

    let personId;
    if (peopleCheck.rows.length === 0) {
      // Yeni kişi ekle (session_id + phone_number_id)
      const insertCols = senderType === 'customer'
        ? `(session_id, phone_number_id, last_message_at)`
        : `(session_id, phone_number_id)`;
      const newPerson = await pool.query(
        `INSERT INTO "${kullancı_id}_people" ${insertCols}
         VALUES ($1, $2${senderType === 'customer' ? ', NOW()' : ''}) RETURNING id`,
        [session_id, phone_number_id]
      );
      personId = newPerson.rows[0].id;
    } else {
      personId = peopleCheck.rows[0].id;
      if (senderType === 'customer') {
        await pool.query(
          `UPDATE "${kullancı_id}_people" SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [personId]
        );
      } else {
        await pool.query(
          `UPDATE "${kullancı_id}_people" SET updated_at = NOW() WHERE id = $1`,
          [personId]
        );
      }
    }

    let fileId = null;
    let fileInfo = null;

    // KVKK: Şifreleme anahtarını al (dosya + mesaj şifreleme için gerekli)
    const dek = await getUserDEK(pool, kullancı_id);

    // Dosya işleme (base64 veya URL)
    if ((file_base64 || file_url) && (message_type === 'image' || message_type === 'file' || message_type === 'video' || message_type === 'audio' || message_type === 'sticker')) {
      try {
        let fileBuffer;
        let fileName = file_name || 'file';
        let mimeType = file_type || 'application/octet-stream';
        
        // Base64'den decode et
        if (file_base64) {
          console.log('🔄 Base64 decode ediliyor... Uzunluk:', file_base64.length);
          fileBuffer = Buffer.from(file_base64, 'base64');
          console.log('✅ Dosya decode edildi. Boyut:', fileBuffer.length, 'bytes');
        } 
        // URL'den indir
        else if (file_url) {
          console.log('🔄 URL\'den indiriliyor...');
          const response = await axios.get(file_url, { 
            responseType: 'arraybuffer',
            timeout: 30000 
          });
          fileBuffer = Buffer.from(response.data);
          console.log('✅ Dosya indirildi. Boyut:', fileBuffer.length, 'bytes');
        }
        
        // 100MB limit kontrolü (WhatsApp maksimum dosya boyutu)
        const MAX_SIZE = 100 * 1024 * 1024; // 100MB
        if (fileBuffer && fileBuffer.length > MAX_SIZE) {
          console.log('❌ Dosya çok büyük:', (fileBuffer.length / 1024 / 1024).toFixed(2), 'MB');
          return res.status(413).json({ 
            error: 'Dosya boyutu 100MB\'dan büyük olamaz',
            file_size: fileBuffer.length,
            max_size: MAX_SIZE
          });
        }

        if (fileBuffer) {
          // Dosya adı ve uzantı belirleme
          const ext = path.extname(fileName) || '.dat';
          const timestamp = Date.now();
          const { v4: uuidv4 } = require('uuid');
          const uuid = uuidv4();
          const diskFileName = `${timestamp}_${uuid}${ext}`;
          const storagePath = `uploads/${kullancı_id}/${diskFileName}`;
          
          // KVKK: Dosyayı şifrele → R2'ye yükle
          const encryptedBuffer = encryptFile(fileBuffer, dek);
          await storageService.upload(storagePath, encryptedBuffer, mimeType);
          
          // File ID oluştur
          fileId = `${timestamp}_${uuid}`;

          // Files tablosuna kaydet (message_id sonra güncellenecek)
          // KVKK: Dosya adını şifrele
          const encOriginalName = encryptText(fileName, dek);
          const fileResult = await pool.query(
            `INSERT INTO "${kullancı_id}_files" 
             (file_id, file_name, original_name, file_size, file_type, file_ext, storage_path) 
             VALUES ($1, $2, $3, $4, $5, $6, $7) 
             RETURNING *`,
            [
              fileId,
              diskFileName,
              encOriginalName,
              fileBuffer.length,
              mimeType,
              ext.substring(1),
              storagePath
            ]
          );

          fileInfo = fileResult.rows[0];
        }

      } catch (fileError) {
        console.error('File processing error:', fileError.message);
        // Dosya hatası olursa sadece text mesaj olarak kaydet
      }
    }

    // Mesajı chat tablosuna kaydet (in = gelen)
    // ON CONFLICT: aynı whatsapp_message_id tekrar gelirse sessizce geç

    // Reply: context_id ile yanıtlanan mesajı bul
    let repliedToId = null;
    let repliedToSnapshot = null;
    if (context_id) {
      const repliedMsg = await pool.query(
        `SELECT id, direction, mesaj, mesaj_turu, file_id, sender_type FROM "${kullancı_id}_chat" WHERE whatsapp_message_id = $1`,
        [context_id]
      );
      if (repliedMsg.rows.length > 0) {
        const orig = repliedMsg.rows[0];
        repliedToId = orig.id;
        repliedToSnapshot = {
          direction: orig.direction,
          sender_type: orig.sender_type,
          mesaj: decryptText(orig.mesaj, dek),
          mesaj_turu: orig.mesaj_turu,
          file_id: orig.file_id || null,
        };
      }
    }

    // Konum mesajı için metadata oluştur
    let resolvedLocationName = location_name || null;
    if (message_type === 'location' && !resolvedLocationName) {
      try {
        const geoRes = await axios.get(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${parseFloat(latitude)}&lon=${parseFloat(longitude)}`,
          {
            headers: { 'User-Agent': 'KodboxChat/1.0 (contact@kodbox.com.tr)' },
            timeout: 4000
          }
        );
        resolvedLocationName = geoRes.data?.display_name || null;
      } catch (geoErr) {
        console.warn('[Nominatim] Reverse geocoding başarısız, koordinatlar kaydediliyor:', geoErr.message);
      }
    }
    const msgMetadata = message_type === 'location'
      ? { latitude: parseFloat(latitude), longitude: parseFloat(longitude), location_name: resolvedLocationName }
      : null;

    // KVKK: Hassas verileri şifrele
    const encMesaj = encryptText(message_content || null, dek);
    const encMetadata = msgMetadata ? encryptJSON(msgMetadata, dek) : '{}';
    const encSnapshot = repliedToSnapshot ? encryptJSON(repliedToSnapshot, dek) : null;

    const chatResult = await pool.query(
      `INSERT INTO "${kullancı_id}_chat" (person_id, direction, mesaj_turu, mesaj, file_id, mesaj_durumu, whatsapp_message_id, replied_to_id, replied_to_snapshot, metadata, sender_type, zaman)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (whatsapp_message_id) DO NOTHING
       RETURNING *`,
      [personId, direction, message_type, encMesaj, fileId, mesajDurumu, mesaj_id || null, repliedToId, encSnapshot, encMetadata, senderType]
    );

    // Mesaj zaten varsa (duplicate) erken dön
    if (!chatResult.rows[0]) {
      return res.status(200).json({ success: true, message: 'Mesaj zaten mevcut, tekrar kaydedilmedi' });
    }

    const newMessage = chatResult.rows[0];

    // Gelen mesajda (direction='in') people.unread_count artır (Migration 13+)
    if (direction === 'in') {
      try {
        await pool.query(
          `UPDATE "${kullancı_id}_people" SET unread_count = unread_count + 1 WHERE id = $1`,
          [personId]
        );
      } catch { /* kolon yoksa sessizce geç */ }
    }

    // Files tablosunda message_id güncelle
    if (fileId) {
      await pool.query(
        `UPDATE "${kullancı_id}_files" SET message_id = $1 WHERE file_id = $2`,
        [newMessage.id, fileId]
      );
    }

    // Socket.IO ile kullanıcıya real-time bildirim gönder
    const io = req.app.get('io');
    const socketMessage = {
      id: newMessage.id,
      session_id: session_id,
      phone_number_id: phone_number_id,
      direction: newMessage.direction,
      sender_type: newMessage.sender_type,
      mesaj_turu: newMessage.mesaj_turu,
      mesaj: message_content || null,
      file_id: newMessage.file_id,
      mesaj_durumu: newMessage.mesaj_durumu,
      zaman: newMessage.zaman,
      replied_to_id: newMessage.replied_to_id,
      replied_to_snapshot: repliedToSnapshot,
      metadata: msgMetadata || {},
    };

    // File bilgilerini mesajın içine flat ekle (original_name çözülmüş gönder)
    if (fileInfo) {
      socketMessage.file_name = fileInfo.file_name;
      socketMessage.original_name = decryptText(fileInfo.original_name, dek);
      socketMessage.file_size = fileInfo.file_size;
      socketMessage.file_type = fileInfo.file_type;
      socketMessage.file_ext = fileInfo.file_ext;
      socketMessage.storage_path = fileInfo.storage_path;
      socketMessage.uploaded_at = fileInfo.uploaded_at;
    }

    io.to(`user_${kullancı_id}`).emit('new_message', socketMessage);

    // Bildirim sayacını güncelle ve socket ile yayınla
    try {
      const getNotificationCounts = req.app.get('getNotificationCounts');
      if (getNotificationCounts) {
        const counts = await getNotificationCounts(kullancı_id);
        io.to(`user_${kullancı_id}`).emit('notification:count', counts);
      }
    } catch (notifErr) {
      console.error('[Notification] Count emit error:', notifErr.message);
    }

    // DB bildirim kaydı oluştur (Faz 4 — NotificationService)
    if (direction === 'in') {
      try {
        const ns = req.app.get('notifService');
        if (ns) {
          const title = `Yeni mesaj`;
          const msgPreview = message_content
            ? message_content.substring(0, 80) + (message_content.length > 80 ? '…' : '')
            : message_type !== 'text' ? `[${message_type}]` : '';
          await ns.create(kullancı_id, {
            type: 'message',
            severity: 'info',
            title,
            body: msgPreview || null,
            metadata: { session_id, phone_number_id, message_id: newMessage.id, message_type },
            actionUrl: `/chat/${session_id}`,
            channels: ['in_app'],
          });
        }
      } catch (nsErr) {
        console.error('[NotificationService] Message notification error:', nsErr.message);
      }
    }
    const room = io.sockets.adapter.rooms.get(`user_${kullancı_id}`);
    const isOnline = room && room.size > 0;
    if (!isOnline && senderType === 'customer') {
      // Kişi adını bul → KVKK: şifreli name'i çöz
      let senderName = session_id || 'Yeni mesaj';
      try {
        const nameRes = await pool.query(
          `SELECT name FROM "${kullancı_id}_people" WHERE id = $1`,
          [personId]
        );
        if (nameRes.rows[0]?.name) senderName = decryptText(nameRes.rows[0].name, dek);
      } catch (_) {}

      const pushBody =
        message_type === 'text' ? (message_content || '').substring(0, 120)
        : message_type === 'image' ? '📷 Fotoğraf'
        : message_type === 'video' ? '🎥 Video'
        : message_type === 'audio' ? '🎤 Sesli mesaj'
        : message_type === 'location' ? '📍 Konum'
        : message_type === 'sticker' ? '🎭 Sticker'
        : '📎 Dosya';

      // Hat adını ekle (birden fazla hat varsa)
      let phoneLabel = '';
      try {
        const hatCount = await pool.query(
          'SELECT COUNT(*) FROM phone_numbers WHERE user_id = $1 AND is_active = TRUE', [kullancı_id]
        );
        if (parseInt(hatCount.rows[0].count) > 1 && req.webhookUser.phone_name) {
          phoneLabel = `[${req.webhookUser.phone_name}] `;
        }
      } catch (_) {}

      sendPushToUser(kullancı_id, {
        title: `${phoneLabel}${senderName}`,
        body: pushBody,
        tag: `msg-${session_id}-${phone_number_id}`,
        url: '/',
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: 'Mesaj başarıyla alındı',
      data: {
        message: newMessage,
        file: fileInfo
      }
    });

  } catch (error) {
    console.error('Incoming message error:', error.message);
    res.status(500).json({ error: 'Mesaj kaydedilemedi' });
  }
});

/**
 * POST /api/messages/reaction
 * Müşteriden gelen WhatsApp reaction'ı kaydeder
 * GÜVENLİK: Kullanıcıya özel API key ile kimlik doğrulama
 * Body: { whatsapp_message_id, from, emoji }
 * emoji boş string ise reaction kaldırılmış demektir
 */
router.post('/reaction', verifyWebhookKey, [
  body('whatsapp_message_id').notEmpty().withMessage('whatsapp_message_id gerekli'),
  body('from').notEmpty().withMessage('from gerekli'),
  body('emoji').isString().withMessage('emoji string olmalı'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const kullancı_id = req.webhookUser.id;
  const { whatsapp_message_id, from, emoji } = req.body;

  try {
    // Mesajı whatsapp_message_id ile bul
    const msgCheck = await pool.query(
      `SELECT c.id, p.session_id, c.reactions
       FROM "${kullancı_id}_chat" c
       JOIN "${kullancı_id}_people" p ON p.id = c.person_id
       WHERE c.whatsapp_message_id = $1`,
      [whatsapp_message_id]
    );

    if (msgCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Mesaj bulunamadı' });
    }

    const msg = msgCheck.rows[0];
    const dek = await getUserDEK(pool, kullancı_id);

    // Mevcut reactions'ı çöz
    let currentReactions = decryptJSON(msg.reactions, dek) || {};

    // Reaction ekle/kaldır
    if (!emoji || emoji.trim() === '') {
      delete currentReactions[from];
    } else {
      currentReactions[from] = emoji;
    }

    // Şifrele ve kaydet
    const encReactions = Object.keys(currentReactions).length > 0
      ? encryptJSON(currentReactions, dek)
      : '{}';

    await pool.query(
      `UPDATE "${kullancı_id}_chat" 
       SET reactions = $1::jsonb 
       WHERE whatsapp_message_id = $2`,
      [encReactions, whatsapp_message_id]
    );

    // Socket.IO ile kullanıcıya real-time bildirim gönder
    const io = req.app.get('io');
    io.to(`user_${kullancı_id}`).emit('reaction_update', {
      message_id: msg.id,
      session_id: msg.session_id,
      phone_number_id: req.webhookUser.phone_number_id,
      reactions: currentReactions
    });

    res.status(200).json({
      success: true,
      message: emoji ? 'Reaction kaydedildi' : 'Reaction kaldırıldı',
      data: { message_id: msg.id, reactions: currentReactions }
    });

  } catch (error) {
    console.error('Reaction error:', error.message);
    res.status(500).json({ error: 'Reaction kaydedilemedi' });
  }
});

/**
 * GET /api/messages/templates
 * Kullanıcının WhatsApp template listesini getirir
 * Webhook'a message_type: "template_info" isteği atar
 */
router.get('/templates', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const phone_number_id = parseInt(req.query.phone_number_id, 10);

  try {
    if (!phone_number_id || isNaN(phone_number_id)) {
      return res.status(400).json({ error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' });
    }

    // Hattın webhook URL ve connection_type'ını al
    const phoneResult = await pool.query(
      'SELECT webhook, connection_type FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
      [phone_number_id, userId]
    );

    if (phoneResult.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı veya aktif değil' });
    }

    const { webhook, connection_type } = phoneResult.rows[0];

    if (connection_type !== 'whatsapp_business') {
      return res.status(403).json({ error: 'Template sistemi sadece WhatsApp Business API kullanıcıları içindir' });
    }

    if (!webhook) {
      return res.status(400).json({ error: 'Webhook URL tanımlanmamış' });
    }

    // Webhook'a template listesi isteği at (SSRF: DNS rebinding koruması dahil)
    const urlCheck = await validateWebhookUrlStrict(webhook);
    if (!urlCheck.safe) {
      return res.status(400).json({ error: 'Webhook URL güvenli değil' });
    }

    console.log('[TEMPLATE] Webhook isteği atılıyor | userId:', userId);
    const templatePayload = buildWebhookPayload({ message_type: 'template_info' });
    const webhookResponse = await axios.post(webhook, templatePayload, {
      timeout: 15000,
      headers: { 'Content-Type': 'application/json' }
    });

    // Gelen veri: [ { name, components: [...], language, status, category, id, ... }, ... ]
    const data = webhookResponse.data;

    // Webhook dizi veya obje döndürebilir
    let rawTemplates = [];
    if (Array.isArray(data)) {
      rawTemplates = data;
    } else {
      rawTemplates = data.value || data.templates || data.data || [];
    }
    console.log('[TEMPLATE] Dönen ham template sayısı:', rawTemplates.length);

    // components dizisinden header_text, body_text, footer_text, body_example çıkar
    const templates = rawTemplates.map(t => {
      const header = t.components?.find(c => c.type === 'HEADER');
      const body = t.components?.find(c => c.type === 'BODY');
      const footer = t.components?.find(c => c.type === 'FOOTER');
      const bodyExample = body?.example?.body_text?.[0] || null; // ["John","25 Ocak ..."]

      return {
        id: t.id,
        name: t.name,
        language: t.language,
        status: t.status,
        category: t.category,
        header_text: header?.text || null,
        body_text: body?.text || null,
        footer_text: footer?.text || null,
        body_example: bodyExample,
      };
    });
    console.log('[TEMPLATE] İşlenmiş template sayısı:', templates.length);

    // KVKK: Outbound webhook audit log
    logFromRequest(req, ACTIONS.WEBHOOK_OUTBOUND, 'webhook', null, {
      type: 'template_list', success: true, templateCount: templates.length
    });

    res.json({
      success: true,
      templates: templates,
      count: templates.length
    });

  } catch (error) {
    logFromRequest(req, ACTIONS.WEBHOOK_OUTBOUND, 'webhook', null, {
      type: 'template_list', success: false, error: error.message
    });
    console.error('Templates fetch error:', error.message);
    res.status(500).json({ error: 'Template listesi alınamadı' });
  }
});

/**
 * POST /api/messages/send-template
 * WhatsApp template mesajı gönder (24 saat kuralı YOK)
 * Body: { session_id, template_name, template_language, template_variables[] }
 */
router.post('/send-template', verifyToken, [
  body('session_id').notEmpty().withMessage('Session ID gerekli'),
  body('template_name').notEmpty().withMessage('Template adı gerekli'),
  body('template_language').notEmpty().withMessage('Template dili gerekli'),
  body('template_variables').optional().isArray(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const userId = req.user.id;
  const { session_id, template_name, template_language, template_variables = [], rendered_text } = req.body;
  const phone_number_id = parseInt(req.body.phone_number_id, 10);

  try {
    if (!phone_number_id || isNaN(phone_number_id)) {
      return res.status(400).json({ error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' });
    }

    // Hattın bilgilerini al
    const phoneResult = await pool.query(
      'SELECT webhook, connection_type FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
      [phone_number_id, userId]
    );

    if (phoneResult.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı veya aktif değil' });
    }

    const { webhook, connection_type } = phoneResult.rows[0];

    if (connection_type !== 'whatsapp_business') {
      return res.status(403).json({ error: 'Template sistemi sadece WhatsApp Business API kullanıcıları içindir' });
    }

    // Engelleme kontrolü
    const peopleResult = await pool.query(
      `SELECT id, is_blocked FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );
    if (peopleResult.rows.length > 0 && peopleResult.rows[0].is_blocked) {
      return res.status(403).json({ error: 'Bu kişi engellenmiş.' });
    }

    const personId = peopleResult.rows.length > 0 ? peopleResult.rows[0].id : null;
    // KVKK: Şifreleme anahtarını al
    const dek = await getUserDEK(pool, userId);
    const templateText = rendered_text || `[Template: ${template_name}]`;
    const encMesaj = encryptText(templateText, dek);

    // Mesajı DB'ye kaydet
    const chatResult = await pool.query(
      `INSERT INTO "${userId}_chat" (person_id, direction, mesaj_turu, mesaj, mesaj_durumu, sender_ip, sender_type, zaman)
       VALUES ($1, 'out', 'template', $2, NULL, $3, 'agent', NOW())
       RETURNING *`,
      [personId, encMesaj, (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim()]
    );
    const newMessage = chatResult.rows[0];

    // People updated_at güncelle
    await pool.query(
      `INSERT INTO "${userId}_people" (session_id, phone_number_id, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (session_id, phone_number_id) WHERE session_id IS NOT NULL DO UPDATE SET updated_at = NOW()`,
      [session_id, phone_number_id]
    );

    // Webhook'a template gönder isteği at
    const webhookPayload = buildWebhookPayload({
      session_id,
      message_type: 'template_send',
      template_name,
      template_language,
      template_variables,
      timestamp: newMessage.zaman,
    });

    const webhookResult = await callWebhook(webhook, webhookPayload, newMessage.id, userId);
    if (webhookResult.mesaj_durumu) {
      newMessage.mesaj_durumu = webhookResult.mesaj_durumu;
    }
    if (webhookResult.whatsappMessageId) {
      newMessage.whatsapp_message_id = webhookResult.whatsappMessageId;
    }

    // KVKK: Outbound webhook audit log
    logFromRequest(req, ACTIONS.WEBHOOK_OUTBOUND, 'webhook', String(newMessage.id), {
      type: 'template_send', success: webhookResult.success, template: template_name,
      ...(webhookResult.webhookError && { error: webhookResult.webhookError })
    });

    // Socket.IO ile bildir
    const io = req.app.get('io');
    io.to(`user_${userId}`).emit('message_sent', {
      id: newMessage.id,
      session_id: session_id,
      phone_number_id: phone_number_id,
      direction: newMessage.direction,
      sender_type: newMessage.sender_type,
      mesaj_turu: newMessage.mesaj_turu,
      mesaj: templateText,
      mesaj_durumu: newMessage.mesaj_durumu,
      webhook_error: webhookResult.webhookError || null,
      zaman: newMessage.zaman
    });

    res.status(201).json({
      success: true,
      message: 'Template mesajı gönderildi',
      data: { ...newMessage, mesaj: templateText },
      webhook: { configured: !!webhook, success: webhookResult.success, error: webhookResult.error }
    });

  } catch (error) {
    console.error('Send template error:', error.message);
    res.status(500).json({ error: 'Template gönderilemedi' });
  }
});

/**
 * POST /api/messages/send
 * Kullanıcının mesaj göndermesi
 * Body: { session_id, message_type, message_content }
 */
router.post('/send', verifyToken, [
  body('session_id').notEmpty().withMessage('Session ID gerekli'),
  body('message_type').optional().isIn(['text', 'image', 'file', 'document', 'video', 'audio']).withMessage('Geçersiz mesaj formatı'),
  body('message_content').notEmpty().withMessage('Mesaj içeriği boş olamaz'),
  body('replied_to_whatsapp_id').optional().isString(), // Operatörün yanıtladığı mesajın whatsapp_message_id'si
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const userId = req.user.id;
  const { session_id, message_type: mesaj_formatı = 'text', message_content: mesaj_içeriği, replied_to_whatsapp_id } = req.body;
  const phone_number_id = parseInt(req.body.phone_number_id, 10);

  try {
    if (!phone_number_id || isNaN(phone_number_id)) {
      return res.status(400).json({ error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' });
    }

    // Hattın bilgilerini al
    const phoneResult = await pool.query(
      'SELECT webhook, connection_type FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
      [phone_number_id, userId]
    );
    if (phoneResult.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı veya aktif değil' });
    }
    const webhookUrl = phoneResult.rows[0].webhook;
    const connectionType = phoneResult.rows[0].connection_type;

    // KVKK: Şifreleme anahtarını al
    const dek = await getUserDEK(pool, userId);

    // Kişi bilgilerini al
    const peopleResult = await pool.query(
      `SELECT id, last_message_at, is_blocked FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // Engelleme kontrolü (her iki sistemde de geçerli)
    if (peopleResult.rows.length > 0 && peopleResult.rows[0].is_blocked) {
      return res.status(403).json({ 
        error: 'Bu kişi engellenmiş. Engellenmiş kişilere mesaj gönderemezsiniz.' 
      });
    }

    // 24 saat kuralı - sadece WhatsApp Business API için geçerli
    if (connectionType === 'whatsapp_business') {
      if (peopleResult.rows.length === 0 || !peopleResult.rows[0].last_message_at) {
        return res.status(403).json({ 
          error: 'Karşı taraf henüz size mesaj göndermedi. Önce karşı tarafın mesaj göndermesini bekleyin.' 
        });
      }

      const lastMessageTime = new Date(peopleResult.rows[0].last_message_at);
      const now = new Date();
      const diffHours = (now - lastMessageTime) / (1000 * 60 * 60);

      if (diffHours > 24) {
        return res.status(403).json({ 
          error: 'Karşı taraf son 24 saatte mesaj göndermedi. 24 saat içinde mesaj göndermelisiniz.' 
        });
      }
    }

    // Mesajı chat tablosuna kaydet (out = giden, durum başlangıçta null - saat ikonu)
    const personId = peopleResult.rows.length > 0 ? peopleResult.rows[0].id : null;

    // Reply: replied_to_whatsapp_id ile yanıtlanan mesajı bul
    let repliedToId = null;
    let repliedToSnapshot = null;
    if (replied_to_whatsapp_id) {
      const repliedMsg = await pool.query(
        `SELECT id, direction, mesaj, mesaj_turu, file_id, sender_type FROM "${userId}_chat" WHERE whatsapp_message_id = $1`,
        [replied_to_whatsapp_id]
      );
      if (repliedMsg.rows.length > 0) {
        const orig = repliedMsg.rows[0];
        repliedToId = orig.id;
        repliedToSnapshot = {
          direction: orig.direction,
          sender_type: orig.sender_type,
          mesaj: decryptText(orig.mesaj, dek),
          mesaj_turu: orig.mesaj_turu,
          file_id: orig.file_id || null,
        };
      }
    }

    // KVKK: Hassas verileri şifrele
    const encMesaj = encryptText(mesaj_içeriği, dek);
    const encSnapshot = repliedToSnapshot ? encryptJSON(repliedToSnapshot, dek) : null;

    const chatResult = await pool.query(
      `INSERT INTO "${userId}_chat" (person_id, direction, mesaj_turu, mesaj, mesaj_durumu, replied_to_id, replied_to_snapshot, sender_ip, sender_type, zaman)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'agent', NOW())
       RETURNING *`,
      [personId, 'out', mesaj_formatı, encMesaj, null, repliedToId, encSnapshot, (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim()]
    );

    const newMessage = chatResult.rows[0];

    // People updated_at güncelle — last_message_at GÜNCELLEME (sadece gelen mesajda güncellenir)
    await pool.query(
      `UPDATE "${userId}_people" SET updated_at = NOW() WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // Webhook'a POST isteği gönder
    const webhookPayload = buildWebhookPayload({
      session_id,
      message_type: mesaj_formatı,
      message_content: mesaj_içeriği,
      context_message_id: replied_to_whatsapp_id || null,
      timestamp: newMessage.zaman,
    });

    const webhookResult = await callWebhook(webhookUrl, webhookPayload, newMessage.id, userId);
    if (webhookResult.mesaj_durumu) {
      newMessage.mesaj_durumu = webhookResult.mesaj_durumu;
    }
    if (webhookResult.whatsappMessageId) {
      newMessage.whatsapp_message_id = webhookResult.whatsappMessageId;
    }

    // KVKK: Outbound webhook audit log
    if (webhookUrl) {
      logFromRequest(req, ACTIONS.WEBHOOK_OUTBOUND, 'webhook', String(newMessage.id), {
        type: 'text_send', success: webhookResult.success,
        ...(webhookResult.webhookError && { error: webhookResult.webhookError })
      });
    }

    // Socket.IO ile kullanıcının kendi client'ına da bildir (multi-device için)
    const io = req.app.get('io');
    io.to(`user_${userId}`).emit('message_sent', {
      id: newMessage.id,
      session_id: session_id,
      phone_number_id: phone_number_id,
      direction: newMessage.direction,
      sender_type: newMessage.sender_type,
      mesaj_turu: newMessage.mesaj_turu,
      mesaj: mesaj_içeriği,
      mesaj_durumu: newMessage.mesaj_durumu,
      webhook_error: webhookResult.webhookError || null,
      zaman: newMessage.zaman,
      replied_to_id: newMessage.replied_to_id,
      replied_to_snapshot: repliedToSnapshot,
    });

    res.status(201).json({
      success: true,
      message: 'Mesaj gönderildi',
      data: { ...newMessage, mesaj: mesaj_içeriği, replied_to_snapshot: repliedToSnapshot },
      webhook: {
        configured: !!webhookUrl,
        success: webhookResult.success,
        error: webhookResult.error
      }
    });

  } catch (error) {
    console.error('Send message error:', error.message);
    res.status(500).json({ error: 'Mesaj gönderilemedi' });
  }
});

/**
 * POST /api/messages/new-chat
 * Yeni sohbet başlat — telefon numarasıyla kişi oluştur veya varsa döndür
 * Body: { phone_number, name? }
 */
router.post('/new-chat', verifyToken, [
  body('phone_number')
    .notEmpty().withMessage('Telefon numarası gerekli')
    .matches(/^[1-9]\d{6,14}$/).withMessage('Geçersiz numara formatı (ülke kodu + yerel numara, 0 veya + olmadan)'),
  body('name').optional().isString().trim().isLength({ max: 100 }),
  body('phone_number_id').notEmpty().withMessage('phone_number_id gerekli').isInt(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const userId = req.user.id;
  const { phone_number, name, phone_number_id } = req.body;
  const displayName = (name && name.trim()) ? name.trim() : phone_number;

  try {
    // Hattın kullanıcıya ait ve aktif olduğunu doğrula
    const phoneCheck = await pool.query(
      'SELECT id FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
      [phone_number_id, userId]
    );
    if (phoneCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı veya aktif değil' });
    }

    // KVKK: Kişi adını şifrele
    const dek = await getUserDEK(pool, userId);
    const encDisplayName = encryptText(displayName, dek);

    // Kişi varsa döndür, yoksa oluştur (composite unique: session_id + phone_number_id)
    const result = await pool.query(
      `INSERT INTO "${userId}_people" (session_id, phone_number_id, name, created_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT (session_id, phone_number_id) WHERE session_id IS NOT NULL DO UPDATE
         SET updated_at = NOW(),
             name = COALESCE(EXCLUDED.name, "${userId}_people".name)
       RETURNING *`,
      [phone_number, phone_number_id, encDisplayName]
    );

    const person = result.rows[0];

    // unread_count ve last_message_data ekle (people endpoint ile aynı format)
    const extraResult = await pool.query(
      `SELECT
        COALESCE(p.unread_count, 0)::integer AS unread_count,
        (SELECT json_build_object(
            'mesaj', c.mesaj,
            'direction', c.direction,
            'mesaj_turu', c.mesaj_turu,
            'mesaj_durumu', c.mesaj_durumu
          )
          FROM "${userId}_chat" c
          WHERE c.person_id = $1
          ORDER BY c.zaman DESC LIMIT 1
        ) AS last_message_data
       FROM "${userId}_people" p WHERE p.id = $1`,
      [person.id]
    );

    const extra = extraResult.rows[0];
    const decryptedLastMsg = extra.last_message_data ? {
      ...extra.last_message_data,
      mesaj: decryptText(extra.last_message_data.mesaj, dek),
    } : null;

    // Hat adını al
    const phoneNameResult = await pool.query(
      'SELECT name as phone_number_name, phone as phone_number_phone, connection_type FROM phone_numbers WHERE id = $1',
      [phone_number_id]
    );
    const phoneInfo = phoneNameResult.rows[0] || {};

    const fullPerson = {
      ...person,
      name: decryptText(person.name, dek),
      bilgi: decryptText(person.bilgi, dek),
      unread_count: extra.unread_count,
      last_message_data: decryptedLastMsg,
      phone_number_name: phoneInfo.phone_number_name || null,
      phone_number_phone: phoneInfo.phone_number_phone || null,
      connection_type: phoneInfo.connection_type || null,
    };

    res.json({ success: true, data: fullPerson });

  } catch (error) {
    console.error('New chat error:', error.message);
    res.status(500).json({ error: 'Sohbet başlatılamadı' });
  }
});

/**
 * GET /api/messages/people
 * Kullanıcının kişi listesini getirir
 */
router.get('/people', verifyToken, async (req, res) => {
  const userId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT
        p.*,
        pn.name as phone_number_name,
        pn.phone as phone_number_phone,
        pn.connection_type as connection_type,
        COALESCE(p.unread_count, 0)::integer as unread_count,
        (
          SELECT json_build_object(
            'mesaj', c.mesaj,
            'direction', c.direction,
            'mesaj_turu', c.mesaj_turu,
            'mesaj_durumu', c.mesaj_durumu
          )
          FROM "${userId}_chat" c
          WHERE c.person_id = p.id
          ORDER BY c.zaman DESC
          LIMIT 1
        ) as last_message_data
       FROM "${userId}_people" p
       LEFT JOIN phone_numbers pn ON pn.id = p.phone_number_id
       ORDER BY p.last_message_at DESC NULLS LAST, p.created_at DESC`
    );

    // KVKK: Kişi bilgilerini ve son mesaj önizlemesini çöz
    const dek = await getUserDEK(pool, userId);
    const decryptedRows = result.rows.map(row => {
      const decrypted = {
        ...row,
        name: decryptText(row.name, dek),
        bilgi: decryptText(row.bilgi, dek),
        phone_number_id: row.phone_number_id,
        phone_number_name: row.phone_number_name,
        phone_number_phone: row.phone_number_phone,
      };
      if (row.last_message_data && row.last_message_data.mesaj) {
        decrypted.last_message_data = {
          ...row.last_message_data,
          mesaj: decryptText(row.last_message_data.mesaj, dek),
        };
      }
      return decrypted;
    });

    res.json({
      success: true,
      data: decryptedRows
    });

  } catch (error) {
    console.error('Get people error:', error.message);
    res.status(500).json({ error: 'Kişi listesi alınamadı' });
  }
});

/**
 * GET /api/messages/chat/:session_id
 * Belirli bir session'ın mesajlarını getirir (cursor-based pagination)
 * Query params:
 *   - limit: Kaç mesaj getirilecek (varsayılan: 30)
 *   - before: Bu ID'den önceki mesajları getir (yukarı scroll için)
 */
router.get('/chat/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const limit = Math.min(parseInt(req.query.limit, 10) || 30, 100); // Maks 100
  const before = req.query.before ? parseInt(req.query.before, 10) : null;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.query.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // Person kaydını al (person_id üzerinden sorgular için)
    const personRecord = await pool.query(
      `SELECT id FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );
    const personId = personRecord.rows.length > 0 ? personRecord.rows[0].id : null;

    let result;

    if (before) {
      // Eski mesajları getir (yukarı scroll): before ID'den önceki mesajlar
      result = await pool.query(
        `SELECT * FROM (
          SELECT 
            c.*,
            f.file_name,
            f.original_name,
            f.file_size,
            f.file_type,
            f.file_ext,
            f.storage_path,
            f.uploaded_at
          FROM "${userId}_chat" c
          LEFT JOIN "${userId}_files" f ON c.file_id = f.file_id
          WHERE c.person_id = $1 AND c.id < $2
          ORDER BY c.zaman DESC 
          LIMIT $3
        ) sub ORDER BY sub.zaman ASC`,
        [personId, before, limit]
      );
    } else {
      // İlk yükleme: Son N mesajı getir
      result = await pool.query(
        `SELECT * FROM (
          SELECT 
            c.*,
            f.file_name,
            f.original_name,
            f.file_size,
            f.file_type,
            f.file_ext,
            f.storage_path,
            f.uploaded_at
          FROM "${userId}_chat" c
          LEFT JOIN "${userId}_files" f ON c.file_id = f.file_id
          WHERE c.person_id = $1 
          ORDER BY c.zaman DESC 
          LIMIT $2
        ) sub ORDER BY sub.zaman ASC`,
        [personId, limit]
      );

      // İlk yüklemede mesajları "read" olarak işaretle (gelen mesajlar için)
      await pool.query(
        `UPDATE "${userId}_chat" 
         SET mesaj_durumu = 'read' 
         WHERE person_id = $1 AND direction = 'in' AND mesaj_durumu != 'read'`,
        [personId]
      );
    }

    // Daha eski mesaj var mı kontrol et
    const oldestId = result.rows.length > 0 ? result.rows[0].id : null;
    let hasMore = false;
    if (oldestId) {
      const olderCheck = await pool.query(
        `SELECT EXISTS(
          SELECT 1 FROM "${userId}_chat" 
          WHERE person_id = $1 AND id < $2
        ) as has_more`,
        [personId, oldestId]
      );
      hasMore = olderCheck.rows[0].has_more;
    }

    // KVKK: Mesajları ve dosya adlarını çöz
    const dek = await getUserDEK(pool, userId);
    const decryptedRows = result.rows.map(row => ({
      ...row,
      mesaj: decryptText(row.mesaj, dek),
      metadata: decryptJSON(row.metadata, dek),
      replied_to_snapshot: decryptJSON(row.replied_to_snapshot, dek),
      reactions: decryptJSON(row.reactions, dek),
      original_name: decryptText(row.original_name, dek),
    }));

    res.json({
      success: true,
      data: decryptedRows,
      count: decryptedRows.length,
      hasMore,
      oldestId
    });

  } catch (error) {
    console.error('❌ Get chat error:', error.message);
    res.status(500).json({ error: 'Mesajlar alınamadı' });
  }
});

/**
 * PUT /api/messages/people/:session_id
 * Kişi bilgilerini güncelle (ad, bilgi, rol)
 */
router.put('/people/:session_id', verifyToken, [
  body('name').optional().isString().withMessage('Geçerli bir isim girin'),
  body('bilgi').optional().isString(),
  body('rol').optional().isString(),
  body('phone_number_id').notEmpty().withMessage('phone_number_id gerekli'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const userId = req.user.id;
  const { session_id } = req.params;
  const { name, bilgi, rol, phone_number_id } = req.body;

  try {
    const updates = [];
    const values = [];
    let paramIndex = 1;

    // KVKK: Kişi bilgilerini şifrele
    const dek = await getUserDEK(pool, userId);
    if (name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(encryptText(name, dek));
    }
    if (bilgi !== undefined) {
      updates.push(`bilgi = $${paramIndex++}`);
      values.push(encryptText(bilgi, dek));
    }
    if (rol !== undefined) {
      updates.push(`rol = $${paramIndex++}`);
      values.push(rol);
    }

    updates.push(`updated_at = NOW()`);
    values.push(session_id);
    values.push(phone_number_id);

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET ${updates.join(', ')}
       WHERE session_id = $${paramIndex} AND phone_number_id = $${paramIndex + 1}
       RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    // KVKK: Dönen veriyi çöz
    const person = result.rows[0];
    res.json({
      success: true,
      message: 'Kişi bilgileri güncellendi',
      data: { ...person, name: decryptText(person.name, dek), bilgi: decryptText(person.bilgi, dek) }
    });

  } catch (error) {
    console.error('Update person error:', error.message);
    res.status(500).json({ error: 'Kişi güncellenemedi' });
  }
});

/**
 * PUT /api/messages/people/:session_id/favorite
 * Kişiyi favorilere ekle/çıkar (toggle)
 */
router.put('/people/:session_id/favorite', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // Önce mevcut durumu al
    const current = await pool.query(
      `SELECT is_favorite FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    // Toggle yap
    const newFavoriteStatus = !current.rows[0].is_favorite;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_favorite = $1, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newFavoriteStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newFavoriteStatus ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı',
      data: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle favorite error:', error.message);
    res.status(500).json({ error: 'Favori durumu değiştirilemedi' });
  }
});

/**
 * POST /api/messages/upload
 * Dosya yükle ve mesaj olarak gönder
 */
router.post('/upload', verifyToken, upload.single('file'), async (req, res) => {
  const userId = req.user.id;
  const { session_id, mesaj } = req.body;
  const phone_number_id = parseInt(req.body.phone_number_id, 10);

  if (!req.file) {
    return res.status(400).json({ error: 'Dosya yüklenemedi' });
  }

  if (!session_id) {
    return res.status(400).json({ error: 'Session ID gerekli' });
  }

  if (!phone_number_id || isNaN(phone_number_id)) {
    return res.status(400).json({ error: 'phone_number_id gerekli ve geçerli bir tam sayı olmalı' });
  }

  try {
    // Hattın bilgilerini al
    const phoneResult = await pool.query(
      'SELECT webhook, connection_type FROM phone_numbers WHERE id = $1 AND user_id = $2 AND is_active = TRUE',
      [phone_number_id, userId]
    );
    if (phoneResult.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı veya aktif değil' });
    }
    const connectionType = phoneResult.rows[0].connection_type;
    const webhookUrl = phoneResult.rows[0].webhook;

    // Kişi bilgilerini al (person_id + engel + 24h kont)
    const peopleResult = await pool.query(
      `SELECT id, last_message_at, is_blocked FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // Engelleme kontrolü (her iki sistemde de geçerli)
    if (peopleResult.rows.length > 0 && peopleResult.rows[0].is_blocked) {
      return res.status(403).json({ 
        error: 'Bu kişi engellenmiş. Engellenmiş kişilere dosya gönderemezsiniz.' 
      });
    }

    // 24 saat kuralı - sadece WhatsApp Business API için geçerli
    if (connectionType === 'whatsapp_business') {
      if (peopleResult.rows.length === 0 || !peopleResult.rows[0].last_message_at) {
        return res.status(403).json({ 
          error: 'Karşı taraf henüz size mesaj göndermedi. Önce karşı tarafın mesaj göndermesini bekleyin.' 
        });
      }

      const lastMessageTime = new Date(peopleResult.rows[0].last_message_at);
      const now = new Date();
      const diffHours = (now - lastMessageTime) / (1000 * 60 * 60);

      if (diffHours > 24) {
        return res.status(403).json({ 
          error: 'Karşı taraf son 24 saatte mesaj göndermedi. 24 saat içinde mesaj göndermelisiniz.' 
        });
      }
    }
    // Dosya türünü belirle
    let mesajTuru = 'file';
    if (req.file.mimetype.startsWith('image/')) {
      mesajTuru = 'image';
    } else if (req.file.mimetype.startsWith('video/')) {
      mesajTuru = 'video';
    } else if (req.file.mimetype.startsWith('audio/')) {
      mesajTuru = 'audio';
    }

    console.log('📤 Upload:', {
      filename: req.file.originalname,
      mimetype: req.file.mimetype,
      mesaj_turu: mesajTuru,
      size: req.file.size
    });

    // 1. Mesaj kaydı oluştur (durum başlangıçta null - saat ikonu)
    const personId = peopleResult.rows.length > 0 ? peopleResult.rows[0].id : null;
    // KVKK: Şifreleme anahtarını al
    const dek = await getUserDEK(pool, userId);
    const encMesaj = encryptText(mesaj || null, dek);

    const messageResult = await pool.query(
      `INSERT INTO "${userId}_chat"
       (person_id, direction, mesaj_turu, mesaj, mesaj_durumu, sender_type, zaman)
       VALUES ($1, $2, $3, $4, $5, 'agent', NOW())
       RETURNING *`,
      [personId, 'out', mesajTuru, encMesaj, null]
    );

    const message = messageResult.rows[0];
    const messageId = message.id;
    
    // 2. Dosya ID ve path oluştur
    const timestamp = Date.now();
    const uuidShort = uuidv4().split('-')[0];
    const ext = path.extname(req.file.originalname);
    const diskFileName = `${timestamp}_${uuidShort}${ext}`;
    const fileId = `${timestamp}_${uuidShort}`;
    const storagePath = `uploads/${userId}/${diskFileName}`;

    // KVKK: Dosyayı şifrele → R2'ye yükle
    const encryptedFileBuffer = encryptFile(req.file.buffer, dek);
    await storageService.upload(storagePath, encryptedFileBuffer, req.file.mimetype);

    // 3. Files tablosuna kaydet (KVKK: dosya adı şifreli)
    const encUploadOriginalName = encryptText(req.file.originalname, dek);
    const fileResult = await pool.query(
      `INSERT INTO "${userId}_files" 
       (file_id, message_id, file_name, original_name, file_size, file_type, file_ext, storage_path) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
       RETURNING *`,
      [
        fileId,
        messageId,
        diskFileName,
        encUploadOriginalName,
        req.file.size,
        req.file.mimetype,
        ext.substring(1),
        storagePath
      ]
    );

    // 4. Mesaj kaydını file_id ile güncelle
    await pool.query(
      `UPDATE "${userId}_chat" SET file_id = $1 WHERE id = $2`,
      [fileId, messageId]
    );

    // People updated_at güncelle — last_message_at GÜNCELLEME (sadece gelen mesajda güncellenir)
    await pool.query(
      `UPDATE "${userId}_people" SET updated_at = NOW() WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // 5. Webhook'a gönder (varsa)
    const fileBase64 = webhookUrl ? req.file.buffer.toString('base64') : null;

    const webhookPayload = buildWebhookPayload({
      session_id,
      message_type: message.mesaj_turu,
      message_content: mesaj || `[Dosya: ${req.file.originalname}]`,
      file_id: fileId,
      file_name: req.file.originalname,
      file_size: req.file.size,
      file_type: req.file.mimetype,
      file_base64: fileBase64,
      timestamp: message.zaman,
    });

    const webhookResult = await callWebhook(webhookUrl, webhookPayload, messageId, userId);

    // KVKK: Outbound webhook audit log
    if (webhookUrl) {
      logFromRequest(req, ACTIONS.WEBHOOK_OUTBOUND, 'webhook', String(messageId), {
        type: 'file_send', success: webhookResult.success, fileType: req.file?.mimetype,
        ...(webhookResult.webhookError && { error: webhookResult.webhookError })
      });
    }

    // 6. Socket.IO emit
    const io = req.app.get('io');
    const fileInfo = fileResult.rows[0];

    io.to(`user_${userId}`).emit('message_sent', {
      ...message,
      mesaj: mesaj || null,
      session_id: session_id,
      phone_number_id: phone_number_id,
      mesaj_durumu: webhookResult.mesaj_durumu || message.mesaj_durumu || null,
      webhook_error: webhookResult.webhookError || null,
      file_id: fileId,
      file_name: fileInfo.file_name,
      original_name: decryptText(fileInfo.original_name, dek),
      file_size: fileInfo.file_size,
      file_type: fileInfo.file_type,
      file_ext: fileInfo.file_ext,
      storage_path: fileInfo.storage_path,
      uploaded_at: fileInfo.uploaded_at
    });

    res.status(201).json({
      success: true,
      message: 'Dosya yüklendi',
      data: {
        message: message,
        file: fileResult.rows[0]
      },
      webhook: {
        configured: !!webhookUrl,
        success: webhookResult.success,
        error: webhookResult.error
      }
    });

  } catch (error) {
    console.error('File upload error:', error.message);
    res.status(500).json({ error: 'Dosya yüklenemedi' });
  }
});

/**
 * GET /api/messages/file/:file_id
 * Dosya indir
 */
router.get('/file/:file_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { file_id } = req.params;
  
  try {
    const result = await pool.query(
      `SELECT * FROM "${userId}_files" WHERE file_id = $1`,
      [file_id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Dosya bulunamadı' });
    }
    
    const file = result.rows[0];
    // KVKK: Şifreli dosya adını çöz
    const dek = await getUserDEK(pool, userId);
    const decOriginalName = decryptText(file.original_name, dek);
    const downloadFileName = decOriginalName || file.file_name || `file_${file_id}`;

    // Path traversal koruması — storage_path uploads/ ile başlamalı
    const storagePath = file.storage_path.replace(/\\/g, '/');
    if (!storagePath.startsWith('uploads/')) {
      console.error('⚠️ [KVKK] Path traversal girişimi engellendi:', storagePath);
      return res.status(403).json({ error: 'Erişim reddedildi' });
    }

    const r2Object = await storageService.getObject(storagePath);

    // KVKK: Dosyayı çöz
    const chunks = [];
    for await (const chunk of r2Object.Body) {
      chunks.push(chunk);
    }
    const encryptedBuffer = Buffer.concat(chunks);

    let fileBuffer;
    try {
      fileBuffer = decryptFile(encryptedBuffer, dek);
    } catch (_decErr) {
      // Eski şifresiz dosya — olduğu gibi gönder
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadFileName)}"`);
      res.setHeader('Content-Type', file.file_type || 'application/octet-stream');
      res.setHeader('Content-Length', encryptedBuffer.length);
      return res.end(encryptedBuffer);
    }

    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadFileName)}"`);
    res.setHeader('Content-Type', file.file_type || 'application/octet-stream');
    res.setHeader('Content-Length', fileBuffer.length);

    // Audit log: dosya indirildi
    await logFromRequest(req, ACTIONS.FILE_DOWNLOADED, 'file', file_id, { file_type: file.file_type, file_size: fileBuffer.length });

    res.end(fileBuffer);
    
  } catch (error) {
    // R2'de olmayan eski dosyalar (deploy öncesi disktekilerin kayıtları)
    if (error.Code === 'NoSuchKey' || error.name === 'NoSuchKey') {
      return res.status(404).json({ error: 'Dosya bulunamadı (eski kayıt)' });
    }
    // Tablo yok (user tabloları oluşturulmamış / geçersiz JWT)
    if (error.code === '42P01') {
      return res.status(404).json({ error: 'Dosya bulunamadı' });
    }
    console.error('File download error:', error.message);
    res.status(500).json({ error: 'Dosya indirilemedi' });
  }
});

/**
 * GET /api/messages/file-info/:file_id
 * Dosya bilgilerini getir (indirmeden)
 */
router.get('/file-info/:file_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { file_id } = req.params;
  
  try {
    const result = await pool.query(
      `SELECT id, file_id, file_name, original_name, file_size, file_type, file_ext, uploaded_at 
       FROM "${userId}_files" 
       WHERE file_id = $1`,
      [file_id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Dosya bulunamadı' });
    }
    
    // KVKK: Dosya adını çöz
    const dek = await getUserDEK(pool, userId);
    const fileData = result.rows[0];
    res.json({
      success: true,
      data: { ...fileData, original_name: decryptText(fileData.original_name, dek) }
    });
    
  } catch (error) {
    console.error('File info error:', error.message);
    res.status(500).json({ error: 'Dosya bilgisi alınamadı' });
  }
});

/**
 * POST /api/messages/favorite/:session_id
 * Favorilere ekle/çıkar (toggle)
 */
router.post('/favorite/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { is_favorite } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const checkPerson = await pool.query(
      `SELECT session_id, is_favorite FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (checkPerson.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    const newFavoriteStatus = is_favorite !== undefined
      ? is_favorite
      : !checkPerson.rows[0].is_favorite;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_favorite = $1, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newFavoriteStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newFavoriteStatus ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı',
      is_favorite: newFavoriteStatus,
      data: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle favorite error:', error.message);
    res.status(500).json({ error: 'Favori durumu değiştirilemedi' });
  }
});

/**
 * POST /api/messages/archive/:session_id
 * Sohbeti arşivle/arşivden çıkar (toggle)
 */
router.post('/archive/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { is_archived } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const checkPerson = await pool.query(
      `SELECT session_id, is_archived FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (checkPerson.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    const newStatus = is_archived !== undefined
      ? is_archived
      : !checkPerson.rows[0].is_archived;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_archived = $1, archived_at = ${newStatus ? 'NOW()' : 'NULL'}, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newStatus ? 'Sohbet arşivlendi' : 'Sohbet arşivden çıkarıldı',
      is_archived: newStatus,
      data: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle archive error:', error.message);
    res.status(500).json({ error: 'Arşiv durumu değiştirilemedi' });
  }
});

/**
 * POST /api/messages/mute/:session_id
 * Sohbeti sessiz al/sesi aç (toggle)
 */
router.post('/mute/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { is_muted } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const checkPerson = await pool.query(
      `SELECT session_id, is_muted FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (checkPerson.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    const newStatus = is_muted !== undefined
      ? is_muted
      : !checkPerson.rows[0].is_muted;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_muted = $1, muted_at = ${newStatus ? 'NOW()' : 'NULL'}, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newStatus ? 'Sohbet sessiz alındı' : 'Bildirimleri açıldı',
      is_muted: newStatus,
      data: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle mute error:', error.message);
    res.status(500).json({ error: 'Sessiz durumu değiştirilemedi' });
  }
});

/**
 * POST /api/messages/pin/:session_id
 * Sohbeti sabitle/sabitlemeyi kaldır (toggle)
 */
router.post('/pin/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { is_pinned } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const checkPerson = await pool.query(
      `SELECT session_id, is_pinned FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (checkPerson.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    const newStatus = is_pinned !== undefined
      ? is_pinned
      : !checkPerson.rows[0].is_pinned;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_pinned = $1, pinned_at = ${newStatus ? 'NOW()' : 'NULL'}, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newStatus ? 'Sohbet sabitlendi' : 'Sabitleme kaldırıldı',
      is_pinned: newStatus,
      data: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle pin error:', error.message);
    res.status(500).json({ error: 'Sabitleme durumu değiştirilemedi' });
  }
});

/**
 * POST /api/messages/mark-read/:session_id
 * Sohbeti okundu olarak işaretle
 */
router.post('/mark-read/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // Gelen mesajları "read" olarak işaretle (NULL mesaj_durumu da dahil)
    const result = await pool.query(
      `UPDATE "${userId}_chat"
       SET mesaj_durumu = 'read'
       WHERE person_id = (SELECT id FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2)
         AND direction = 'in'
         AND (mesaj_durumu IS NULL OR mesaj_durumu != 'read')
       RETURNING *`,
      [session_id, phone_number_id]
    );

    // people.unread_count sıfırla (Migration 13+)
    pool.query(
      `UPDATE "${userId}_people" SET unread_count = 0
       WHERE session_id = $1 AND phone_number_id = $2 AND unread_count > 0`,
      [session_id, phone_number_id]
    ).catch(() => {}); // kolon yoksa sessizce geç

    // Güncel sayıları hesapla (HTTP yanıtına ve socket'e aynı anda gönder)
    let counts = null;
    try {
      const getNotificationCounts = req.app.get('getNotificationCounts');
      if (getNotificationCounts) {
        counts = await getNotificationCounts(userId);
      }
    } catch (notifErr) {
      console.error('[Notification] Mark-read count error:', notifErr.message);
    }

    res.json({
      success: true,
      message: 'Sohbet okundu olarak işaretlendi',
      updated_count: result.rowCount,
      counts,
    });

    // Socket ile de yayınla (diğer sekmeler / cihazlar için)
    try {
      const io = req.app.get('io');
      if (io && counts) {
        io.to(`user_${userId}`).emit('notification:count', counts);
      }
    } catch (emitErr) {
      console.error('[Notification] Mark-read count emit error:', emitErr.message);
    }

  } catch (error) {
    console.error('Mark read error:', error.message);
    res.status(500).json({ error: 'Okundu işareti eklenemedi' });
  }
});

/**
 * POST /api/messages/mark-unread/:session_id
 * Sohbeti okunmadı olarak işaretle
 */
router.post('/mark-unread/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const result = await pool.query(
      `UPDATE "${userId}_chat"
       SET mesaj_durumu = 'delivered'
       WHERE person_id = (SELECT id FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2)
         AND direction = 'in' AND mesaj_durumu = 'read'
       RETURNING *`,
      [session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: 'Sohbet okunmadı olarak işaretlendi',
      updated_count: result.rowCount
    });

    // Bildirim sayacını güncelle ve socket ile yayınla (response sonrası, async)
    try {
      const io = req.app.get('io');
      const getNotificationCounts = req.app.get('getNotificationCounts');
      if (io && getNotificationCounts) {
        const counts = await getNotificationCounts(userId);
        io.to(`user_${userId}`).emit('notification:count', counts);
      }
    } catch (notifErr) {
      console.error('[Notification] Mark-unread count emit error:', notifErr.message);
    }

  } catch (error) {
    console.error('Mark unread error:', error.message);
    res.status(500).json({ error: 'Okunmadı işareti eklenemedi' });
  }
});

/**
 * POST /api/messages/block/:session_id
 * Kişiyi engelle/engeli kaldır (toggle)
 */
router.post('/block/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { is_blocked } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    const checkPerson = await pool.query(
      `SELECT session_id, is_blocked FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    if (checkPerson.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    const newStatus = is_blocked !== undefined
      ? is_blocked
      : !checkPerson.rows[0].is_blocked;

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET is_blocked = $1, blocked_at = ${newStatus ? 'NOW()' : 'NULL'}, updated_at = NOW()
       WHERE session_id = $2 AND phone_number_id = $3
       RETURNING *`,
      [newStatus, session_id, phone_number_id]
    );

    res.json({
      success: true,
      message: newStatus ? 'Kişi engellendi' : 'Engel kaldırıldı',
      is_blocked: newStatus,
      data: result.rows[0]
    });

    // Audit log: kişi engelleme
    if (newStatus) {
      await logFromRequest(req, ACTIONS.CONTACT_BLOCKED, 'contact', session_id, { blocked: newStatus });
    }

  } catch (error) {
    console.error('Toggle block error:', error.message);
    res.status(500).json({ error: 'Engelleme durumu değiştirilemedi' });
  }
});

/**
 * DELETE /api/messages/chat/:session_id
 * Sohbeti tamamen sil (mesajlar + dosyalar + kişi kaydı)
 */
router.delete('/chat/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberIdAllowInactive(req.query.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // Kişi ID'sini al
    const personRecord = await pool.query(
      `SELECT id FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );
    const personId = personRecord.rows[0]?.id;

    // Bu kişiye ait dosyaları bul
    if (personId) {
      const filesResult = await pool.query(
        `SELECT f.file_id, f.storage_path
         FROM "${userId}_files" f
         JOIN "${userId}_chat" c ON c.file_id = f.file_id
         WHERE c.person_id = $1`,
        [personId]
      );

      // Dosyaları R2'den sil
      for (const file of filesResult.rows) {
        try {
          await storageService.deleteObject(file.storage_path.replace(/\\/g, '/'));
        } catch (e) {
          console.warn('Dosya silinemedi (devam ediliyor):', file.file_id, e.message);
        }
      }

      // Files tablosundan sil
      await pool.query(
        `DELETE FROM "${userId}_files"
         WHERE file_id IN (
           SELECT f.file_id FROM "${userId}_files" f
           JOIN "${userId}_chat" c ON c.file_id = f.file_id
           WHERE c.person_id = $1
         )`,
        [personId]
      );
    }

    // Mesajları sil
    const deletedMessages = await pool.query(
      `DELETE FROM "${userId}_chat" WHERE person_id = $1 RETURNING id`,
      [personId || -1]
    );

    // Kişi kaydını sil
    const deletedPerson = await pool.query(
      `DELETE FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2 RETURNING *`,
      [session_id, phone_number_id]
    );

    // Audit log: sohbet silindi
    await logFromRequest(req, ACTIONS.CHAT_DELETED, 'chat', session_id, { deleted_messages: deletedMessages.rowCount });

    res.json({
      success: true,
      message: 'Sohbet tamamen silindi',
      deleted_messages: deletedMessages.rowCount,
      deleted_person: deletedPerson.rowCount > 0
    });

  } catch (error) {
    console.error('Delete chat error:', error.message);
    res.status(500).json({ error: 'Sohbet silinemedi' });
  }
});

/**
 * POST /api/messages/update-person/:session_id
 * Kişi bilgilerini güncelle (isim ve hakkında)
 */
router.post('/update-person/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;
  const { name, about } = req.body;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberId(req.body.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // KVKK: Kişi bilgilerini şifrele
    const dek = await getUserDEK(pool, userId);
    const encName = encryptText(name, dek);
    const encAbout = encryptText(about, dek);

    const result = await pool.query(
      `UPDATE "${userId}_people"
       SET name = $1, bilgi = $2
       WHERE session_id = $3 AND phone_number_id = $4
       RETURNING *`,
      [encName, encAbout, session_id, phone_number_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kişi bulunamadı' });
    }

    // KVKK: Dönen veriyi çöz
    const person = result.rows[0];
    res.json({
      success: true,
      message: 'Kişi bilgileri güncellendi',
      data: { ...person, name: decryptText(person.name, dek), bilgi: decryptText(person.bilgi, dek) }
    });

  } catch (error) {
    console.error('Update person error:', error.message);
    res.status(500).json({ error: 'Kişi bilgileri güncellenemedi' });
  }
});

/**
 * DELETE /api/messages/clear/:session_id
 * Sohbetteki tüm mesajları sil (kişi kaydı kalır, dosyalar temizlenir)
 */
router.delete('/clear/:session_id', verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { session_id } = req.params;

  try {
    const { valid, phoneNumberId: phone_number_id, error: pnError } = await validatePhoneNumberIdAllowInactive(req.query.phone_number_id, userId);
    if (!valid) return res.status(400).json({ error: pnError });

    // Kişi ID'sini al
    const personRecord = await pool.query(
      `SELECT id FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );
    const personId = personRecord.rows[0]?.id;

    // Bu kişiye ait dosyaları bul ve fiziksel olarak sil
    if (personId) {
      const filesResult = await pool.query(
        `SELECT f.file_id, f.storage_path
         FROM "${userId}_files" f
         JOIN "${userId}_chat" c ON c.file_id = f.file_id
         WHERE c.person_id = $1`,
        [personId]
      );

      for (const file of filesResult.rows) {
        try {
          await storageService.deleteObject(file.storage_path.replace(/\\/g, '/'));
        } catch (e) {
          console.warn('Dosya silinemedi (devam ediliyor):', file.file_id, e.message);
        }
      }

      // Files tablosundan sil
      await pool.query(
        `DELETE FROM "${userId}_files"
         WHERE file_id IN (
           SELECT f.file_id FROM "${userId}_files" f
           JOIN "${userId}_chat" c ON c.file_id = f.file_id
           WHERE c.person_id = $1
         )`,
        [personId]
      );
    }

    // Mesajları sil
    const deletedMessages = await pool.query(
      `DELETE FROM "${userId}_chat" WHERE person_id = $1 RETURNING id`,
      [personId || -1]
    );

    // Kişi kaydını güncelle (son mesaj bilgilerini temizle)
    await pool.query(
      `UPDATE "${userId}_people" SET last_message_at = NULL WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone_number_id]
    );

    // Audit log: sohbet temizlendi
    await logFromRequest(req, ACTIONS.CHAT_DELETED, 'chat', session_id, { cleared: true, deleted_messages: deletedMessages.rowCount });

    res.json({
      success: true,
      message: 'Sohbet temizlendi',
      deleted_messages: deletedMessages.rowCount
    });

  } catch (error) {
    console.error('Clear chat error:', error.message);
    res.status(500).json({ error: 'Sohbet temizlenemedi' });
  }
});

/**
 * POST /api/messages/webhook/status
 * WhatsApp'tan gelen mesaj durum güncellemelerini işler
 * (okundu, iletildi, hata, vb.)
 * GÜVENLİK: Kullanıcıya özel API key ile kimlik doğrulama
 * 
 * Format 1 (n8n - optimize): { whatsapp_message_id, status }
 * Format 2 (WhatsApp direkt): { entry: [...] }
 */
router.post('/webhook/status', verifyWebhookKey, async (req, res) => {
  const kullancı_id = req.webhookUser.id;
  try {
    console.log('📥 WhatsApp Status Webhook alındı:', JSON.stringify(req.body, null, 2));

    // Format 1: n8n'den gelen optimize format (whatsapp_message_id + status)
    if (req.body.whatsapp_message_id) {
      const { whatsapp_message_id, status } = req.body;
      
      console.log(`📱 Mesaj durumu güncelleniyor: User ${kullancı_id}, WhatsApp ID ${whatsapp_message_id} -> ${status}`);

      // Mesaj durumunu mapping (WhatsApp -> Sistemimiz)
      let mesajDurumu = 'sent';
      switch (status) {
        case 'sent':
          mesajDurumu = 'sent';
          break;
        case 'delivered':
          mesajDurumu = 'delivered';
          break;
        case 'read':
          mesajDurumu = 'read';
          break;
        case 'failed':
          mesajDurumu = 'failed';
          break;
        default:
          mesajDurumu = status;
      }

      try {
        // Direkt kullanıcının tablosunu güncelle (çok hızlı!)
        const updateResult = await pool.query(
          `UPDATE "${kullancı_id}_chat"
           SET mesaj_durumu = $1
           FROM "${kullancı_id}_people"
           WHERE "${kullancı_id}_chat".person_id = "${kullancı_id}_people".id
             AND "${kullancı_id}_chat".whatsapp_message_id = $2
           RETURNING "${kullancı_id}_chat".id,
                     "${kullancı_id}_people".session_id,
                     "${kullancı_id}_people".phone_number_id,
                     "${kullancı_id}_chat".mesaj_durumu`,
          [mesajDurumu, whatsapp_message_id]
        );

        if (updateResult.rowCount > 0) {
          const updatedMessage = updateResult.rows[0];
          console.log(`✅ Mesaj durumu güncellendi: User ${kullancı_id}, Message ID ${updatedMessage.id} -> ${mesajDurumu}, session=${updatedMessage.session_id}, phone_number_id=${updatedMessage.phone_number_id}`);

          // Socket.IO ile gerçek zamanlı güncelleme gönder
          // phone_number_id: mesajın gerçek hattını kullan (webhook auth hattı değil)
          const io = req.app.get('io');
          io.to(`user_${kullancı_id}`).emit('message_status_updated', {
            message_id: updatedMessage.id,
            whatsapp_message_id: whatsapp_message_id,
            session_id: updatedMessage.session_id,
            mesaj_durumu: mesajDurumu,
            phone_number_id: updatedMessage.phone_number_id
          });

          return res.status(200).json({ success: true, message: 'Mesaj durumu güncellendi' });
        } else {
          // Detaylı debug: DB'de hangi whatsapp_message_id'ler var?
          try {
            const debugResult = await pool.query(
              `SELECT id, whatsapp_message_id, mesaj_durumu, direction FROM "${kullancı_id}_chat"
               WHERE whatsapp_message_id IS NOT NULL AND direction = 'out'
               ORDER BY zaman DESC LIMIT 5`
            );
            console.warn(`⚠️ Mesaj bulunamadı: User ${kullancı_id}, WhatsApp ID "${whatsapp_message_id}"`);
            console.warn(`   Son 5 outbound mesaj WA ID'leri:`, debugResult.rows.map(r => `[${r.id}] ${r.whatsapp_message_id} (${r.mesaj_durumu})`));
          } catch (_) {}
          return res.status(404).json({ error: 'Mesaj bulunamadı' });
        }
      } catch (error) {
        console.error('❌ Mesaj güncelleme hatası:', error.message);
        return res.status(500).json({ error: 'Mesaj güncellenemedi' });
      }
    }

    // Format 2: WhatsApp'tan gelen orijinal format
    // API key ile kullanıcı zaten biliniyor — sadece o kullanıcının tablosunu tara
    const { entry } = req.body;
    
    if (!entry || !Array.isArray(entry)) {
      return res.status(400).json({ error: 'Geçersiz webhook formatı' });
    }

    // WhatsApp webhook formatı: entry[].changes[].value.statuses[]
    for (const entryItem of entry) {
      const changes = entryItem.changes || [];
      
      for (const change of changes) {
        const statuses = change.value?.statuses || [];
        
        for (const status of statuses) {
          const whatsappMessageId = status.id; // WhatsApp message ID
          const messageStatus = status.status; // read, delivered, sent, failed
          const timestamp = status.timestamp;

          console.log(`📱 Mesaj durumu güncelleniyor (WhatsApp format): ${whatsappMessageId} -> ${messageStatus}`);

          // Mesaj durumunu mapping (WhatsApp -> Sistemimiz)
          let mesajDurumu = 'sent';
          switch (messageStatus) {
            case 'sent':
              mesajDurumu = 'sent';
              break;
            case 'delivered':
              mesajDurumu = 'delivered';
              break;
            case 'read':
              mesajDurumu = 'read';
              break;
            case 'failed':
              mesajDurumu = 'failed';
              break;
            default:
              mesajDurumu = messageStatus;
          }

          // API key'den gelen kullanıcının tablosunda güncelle
          try {
            const updateResult = await pool.query(
              `UPDATE "${kullancı_id}_chat"
               SET mesaj_durumu = $1
               FROM "${kullancı_id}_people"
               WHERE "${kullancı_id}_chat".person_id = "${kullancı_id}_people".id
                 AND "${kullancı_id}_chat".whatsapp_message_id = $2
               RETURNING "${kullancı_id}_chat".id,
                         "${kullancı_id}_people".session_id,
                         "${kullancı_id}_people".phone_number_id,
                         "${kullancı_id}_chat".mesaj_durumu`,
              [mesajDurumu, whatsappMessageId]
            );

            if (updateResult.rowCount > 0) {
              const updatedMessage = updateResult.rows[0];
              console.log(`✅ Mesaj durumu güncellendi: User ${kullancı_id}, Message ID ${updatedMessage.id} -> ${mesajDurumu}, phone_number_id=${updatedMessage.phone_number_id}`);

              // Socket.IO ile gerçek zamanlı güncelleme gönder
              // phone_number_id: mesajın gerçek hattını kullan (webhook auth hattı değil)
              const io = req.app.get('io');
              io.to(`user_${kullancı_id}`).emit('message_status_updated', {
                message_id: updatedMessage.id,
                whatsapp_message_id: whatsappMessageId,
                session_id: updatedMessage.session_id,
                mesaj_durumu: mesajDurumu,
                phone_number_id: updatedMessage.phone_number_id,
                timestamp: timestamp
              });
            } else {
              console.warn(`⚠️ Mesaj bulunamadı: User ${kullancı_id}, ${whatsappMessageId}`);
            }
          } catch (error) {
            console.error(`❌ Mesaj güncelleme hatası: User ${kullancı_id}`, error.message);
          }
        }
      }
    }

    // WhatsApp'a 200 OK döndür (webhook teslim alındı)
    res.status(200).json({ success: true, message: 'Webhook işlendi' });

  } catch (error) {
    console.error('❌ Webhook işleme hatası:', error.message);
    res.status(500).json({ error: 'Webhook işlenemedi' });
  }
});

/**
 * GET /api/messages/webhook/status
 * WhatsApp webhook verification endpoint
 */
router.get('/webhook/status', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  // Webhook verification (WhatsApp webhook kurulumu için)
  // NOT: Bu endpoint şu an kullanılmıyor — WhatsApp bağlantısı n8n üzerinden.
  // Meta doğrudan bu backend'e bağlanmaz. Yine de endpoint korunuyor.
  const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'kodbox_webhook_2026';

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('✅ Webhook doğrulandı');
    res.status(200).send(challenge);
  } else {
    console.error('❌ Webhook doğrulaması başarısız');
    res.sendStatus(403);
  }
});

/**
 * GET /api/messages/phone-numbers
 * Kullanıcının aktif telefon hatlarını listeler (bağlantı durumu dahil)
 */
router.get('/phone-numbers', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, connection_type,
              connection_status, connection_status_reason, connection_status_at
       FROM phone_numbers WHERE user_id = $1 AND is_active = TRUE ORDER BY id`,
      [req.user.id]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('Get phone numbers error:', error.message);
    res.status(500).json({ error: 'Hatlar getirilemedi' });
  }
});

/**
 * POST /api/messages/connection-update
 * n8n → backend: Evolution API connection.update olayını alır,
 * ilgili hattın bağlantı durumunu günceller ve socket ile frontend'e iletir.
 *
 * Auth: verifyWebhookKey (hattın API key'i → phone_number_id + user_id otomatik)
 * Body: { state: "open"|"connecting"|"refused"|"close", statusReason: 200|401|408|428|503 }
 */
router.post('/connection-update', verifyWebhookKey, async (req, res) => {
  const { state, statusReason } = req.body;
  const { phone_number_id, id: user_id } = req.webhookUser;

  const validStates = ['open', 'connecting', 'refused', 'close'];
  const status = validStates.includes(state) ? state : 'unknown';

  try {
    await pool.query(
      `UPDATE phone_numbers
       SET connection_status = $1, connection_status_reason = $2, connection_status_at = NOW()
       WHERE id = $3`,
      [status, statusReason || null, phone_number_id]
    );

    const io = req.app.get('io');
    const eventData = {
      phone_number_id,
      connection_status: status,
      connection_status_reason: statusReason || null,
      connection_status_at: new Date().toISOString(),
    };
    io.to(`user_${user_id}`).emit('phone_connection_update', eventData);

    // Hat kopma / kurulma bildirimi (Faz 4)
    try {
      const ns = req.app.get('notifService');
      if (ns && status !== 'connecting' && status !== 'unknown') {
        // Hat adını al
        const pnRow = await pool.query('SELECT name FROM phone_numbers WHERE id = $1', [phone_number_id]);
        const phoneName = pnRow.rows[0]?.name || `Hat #${phone_number_id}`;

        if (status === 'open') {
          await ns.create(user_id, {
            type: 'connection_restored',
            severity: 'info',
            title: `"${phoneName}" hattı bağlandı`,
            metadata: { phone_number_id },
            actionUrl: '/phones',
            channels: ['in_app'],
          });
        } else {
          const reasonCode = Number(statusReason);
          const reason = reasonCode === 401 ? 'Cihaz kaldırıldı'
            : reasonCode === 408 ? 'Zaman aşımı'
            : status === 'refused' ? 'QR süresi doldu'
            : 'Bağlantı kesildi';
          await ns.create(user_id, {
            type: 'connection_lost',
            severity: 'error',
            title: `"${phoneName}" hattı bağlantısı kesildi`,
            body: reason,
            metadata: { phone_number_id, reason: statusReason },
            actionUrl: '/phones',
            channels: ['in_app'],
          });
        }
      }
    } catch (nsErr) {
      console.error('[NotificationService] Connection notification error:', nsErr.message);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Connection update error:', error.message);
    res.status(500).json({ error: 'Durum güncellenemedi' });
  }
});

/**
 * POST /api/messages/phone-numbers/:id/reconnect
 * Kullanıcı "Yeni QR" butonuna bastığında çağrılır.
 * Hattın mevcut webhook URL'sine { action: "connect" } gönderir,
 * n8n Evolution API'yi çağırır ve QR kodu (veya "zaten bağlı") döner.
 *
 * Yanıt A — zaten bağlı:
 *   { connected: true }
 * Yanıt B — QR kodu:
 *   { connected: false, qr: "data:image/png;base64,..." }
 */
router.post('/phone-numbers/:id/reconnect', verifyToken, async (req, res) => {
  const phoneId = parseInt(req.params.id, 10);
  if (!phoneId) return res.status(400).json({ error: 'Geçersiz hat ID' });

  try {
    const result = await pool.query(
      `SELECT id, webhook, connection_type FROM phone_numbers
       WHERE id = $1 AND user_id = $2 AND is_active = TRUE`,
      [phoneId, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Hat bulunamadı' });
    }

    const { webhook, connection_type } = result.rows[0];

    if (connection_type !== 'evolution_qr') {
      return res.status(400).json({ error: 'Bu hat QR bağlantı tipinde değil' });
    }

    if (!webhook) {
      return res.status(400).json({ error: 'Hat webhook URL tanımlı değil' });
    }

    // n8n webhook'una connect isteği gönder
    const evoRes = await axios.post(webhook, { action: 'connect' }, {
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' },
    });

    // n8n'den gelen yanıt dizi içinde gelebilir
    const data = Array.isArray(evoRes.data) ? evoRes.data[0] : evoRes.data;
    const inner = data?.data || data;

    // Zaten bağlı
    if (inner?.instance?.state === 'open') {
      return res.json({ connected: true });
    }

    // QR kodu
    if (inner?.base64) {
      return res.json({ connected: false, qr: inner.base64 });
    }

    // Beklenmedik yanıt
    return res.json({ connected: false, qr: null });
  } catch (error) {
    console.error('Reconnect error:', error.message);
    res.status(500).json({ error: 'Bağlantı isteği gönderilemedi' });
  }
});

module.exports = router;
