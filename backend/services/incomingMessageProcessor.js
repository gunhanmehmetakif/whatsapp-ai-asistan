/**
 * Gelen mesajı işler: kişi upsert, dosya kaydet, chat yaz, socket emit, bildirim.
 * Hem /incoming (n8n / WhatsApp Business) hem de /webhook/evolution tarafından çağrılır.
 */

const path = require('path');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { getUserDEK, encryptText, decryptText, encryptJSON, decryptJSON, encryptFile } = require('../utils/encryption');
const storageService = require('./storageService');

async function processIncomingMessage(pool, io, app, userId, phoneNumberId, params, phoneName, options = {}) {
  const {
    session_id,
    is_group,
    message_type: rawType,
    message_content,
    sender_type: rawSenderType,
    mesaj_id,
    context_id,
    file_base64,
    file_url,
    file_name,
    file_type,
    latitude,
    longitude,
    location_name,
    push_name,
    message_timestamp,
  } = params;

  // silent: geçmiş senkron sırasında bildirim/push/unread_count'ı tetikleme.
  // emitSocket=false: socket yayını da yapma (toplu insert sonrası tek seferde
  // frontend'e `history_synced` event'i ile "sohbet yeniden yükle" denir).
  const silent     = options.silent === true;
  const emitSocket = options.emitSocket !== false;
  const groupFlag  = is_group === true || (typeof session_id === 'string' && session_id.endsWith('@g.us'));

  const message_type = rawType === 'document' ? 'file' : rawType;
  const senderType   = (rawSenderType === 'ai' || rawSenderType === 'self') ? rawSenderType : 'customer';
  const direction    = senderType === 'customer' ? 'in' : 'out';
  const mesajDurumu  = senderType === 'customer' ? 'delivered' : 'sent';

  const dek = await getUserDEK(pool, userId);

  // Kişi kontrolü ve upsert
  const peopleCheck = await pool.query(
    `SELECT id, is_blocked, name FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
    [session_id, phoneNumberId]
  );

  if (peopleCheck.rows.length > 0 && peopleCheck.rows[0].is_blocked === true) {
    return { blocked: true };
  }

  // pushName — sadece yeni kayıt ya da name boş ise doldur; kullanıcı manuel
  // isim girmişse üzerine yazma. KVKK: şifreli saklanır.
  const cleanPushName = push_name && typeof push_name === 'string' ? push_name.trim().slice(0, 100) : '';
  const encPushName   = cleanPushName ? encryptText(cleanPushName, dek) : null;

  let personId;
  if (peopleCheck.rows.length === 0) {
    // Kolonları dinamik kur — is_group her zaman set edilsin, push_name ve
    // last_message_at duruma göre. Eski dört-yollu if/else bloğu yerine tek
    // INSERT.
    const cols = ['session_id', 'phone_number_id', 'is_group'];
    const vals = [session_id, phoneNumberId, groupFlag];
    if (senderType === 'customer') {
      cols.push('last_message_at');
      vals.push(new Date());
    }
    if (encPushName) {
      cols.push('name');
      vals.push(encPushName);
    }
    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    const newPerson = await pool.query(
      `INSERT INTO "${userId}_people" (${cols.join(', ')})
       VALUES (${placeholders}) RETURNING id`,
      vals
    );
    personId = newPerson.rows[0].id;
  } else {
    personId = peopleCheck.rows[0].id;
    const nameEmpty = !peopleCheck.rows[0].name;
    if (senderType === 'customer') {
      if (nameEmpty && encPushName) {
        await pool.query(
          `UPDATE "${userId}_people" SET last_message_at = NOW(), updated_at = NOW(), name = $2 WHERE id = $1`,
          [personId, encPushName]
        );
      } else {
        await pool.query(
          `UPDATE "${userId}_people" SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [personId]
        );
      }
    } else {
      await pool.query(
        `UPDATE "${userId}_people" SET updated_at = NOW() WHERE id = $1`,
        [personId]
      );
    }
  }

  // Dosya işleme
  let fileId   = null;
  let fileInfo = null;

  if ((file_base64 || file_url) && ['image', 'file', 'video', 'audio', 'sticker'].includes(message_type)) {
    try {
      let fileBuffer;
      const fileName = file_name || 'file';
      const mimeType = file_type || 'application/octet-stream';

      if (file_base64) {
        fileBuffer = Buffer.from(file_base64, 'base64');
      } else if (file_url) {
        // Güvenlik: WhatsApp CDN URL'leri AES şifreli binary döner. Base64 elde
        // edilemeden bu URL'den indirmek bozuk dosyaya yol açar — atla.
        if (/(?:mmg\.whatsapp\.net|\.whatsapp\.net|media\.whatsapp)/.test(file_url)) {
          console.warn('[incomingProcessor] WhatsApp CDN URL base64 olmadan geldi, atlandı:', file_url.slice(0, 80));
        } else {
          const response = await axios.get(file_url, { responseType: 'arraybuffer', timeout: 30000 });
          fileBuffer = Buffer.from(response.data);
        }
      }

      const MAX_SIZE = 100 * 1024 * 1024;
      if (fileBuffer && fileBuffer.length > MAX_SIZE) {
        console.warn('[incomingProcessor] Dosya çok büyük, atlanıyor:', (fileBuffer.length / 1024 / 1024).toFixed(1), 'MB');
      } else if (fileBuffer) {
        const ext        = path.extname(fileName) || '.dat';
        const timestamp  = Date.now();
        const uuid       = uuidv4();
        const diskName   = `${timestamp}_${uuid}${ext}`;
        const storagePath = `uploads/${userId}/${diskName}`;

        const encryptedBuffer = encryptFile(fileBuffer, dek);
        await storageService.upload(storagePath, encryptedBuffer, mimeType);

        fileId = `${timestamp}_${uuid}`;
        const encOriginalName = encryptText(fileName, dek);
        const fileResult = await pool.query(
          `INSERT INTO "${userId}_files" (file_id, file_name, original_name, file_size, file_type, file_ext, storage_path)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
          [fileId, diskName, encOriginalName, fileBuffer.length, mimeType, ext.substring(1), storagePath]
        );
        fileInfo = fileResult.rows[0];
      }
    } catch (fileError) {
      console.error('[incomingProcessor] Dosya işleme hatası:', fileError.message);
    }
  }

  // Reply
  let repliedToId       = null;
  let repliedToSnapshot = null;
  if (context_id) {
    const repliedMsg = await pool.query(
      `SELECT id, direction, mesaj, mesaj_turu, file_id, sender_type FROM "${userId}_chat" WHERE whatsapp_message_id = $1`,
      [context_id]
    );
    if (repliedMsg.rows.length > 0) {
      const orig = repliedMsg.rows[0];
      repliedToId = orig.id;
      repliedToSnapshot = {
        direction:   orig.direction,
        sender_type: orig.sender_type,
        mesaj:       decryptText(orig.mesaj, dek),
        mesaj_turu:  orig.mesaj_turu,
        file_id:     orig.file_id || null,
      };
    }
  }

  // Konum geocoding
  let resolvedLocationName = location_name || null;
  if (message_type === 'location' && !resolvedLocationName && latitude != null && longitude != null) {
    try {
      const geoRes = await axios.get(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${parseFloat(latitude)}&lon=${parseFloat(longitude)}`,
        { headers: { 'User-Agent': 'WhatsAppAIAsistan/1.0 (+https://github.com/gunhanmehmetakif/whatsapp-ai-asistan)' }, timeout: 4000 }
      );
      resolvedLocationName = geoRes.data?.display_name || null;
    } catch {}
  }

  const msgMetadata  = message_type === 'location'
    ? { latitude: parseFloat(latitude), longitude: parseFloat(longitude), location_name: resolvedLocationName }
    : null;

  const encMesaj    = encryptText(message_content || null, dek);
  const encMetadata = msgMetadata ? encryptJSON(msgMetadata, dek) : '{}';
  const encSnapshot = repliedToSnapshot ? encryptJSON(repliedToSnapshot, dek) : null;

  // Zaman: gelen mesajın gerçek timestamp'i varsa onu kullan (offline iken
  // biriken mesajların sırası doğru çıksın); yoksa NOW().
  const zamanExpr = message_timestamp ? 'to_timestamp($12)' : 'NOW()';
  const zamanVals = message_timestamp ? [message_timestamp] : [];

  const chatResult = await pool.query(
    `INSERT INTO "${userId}_chat"
       (person_id, direction, mesaj_turu, mesaj, file_id, mesaj_durumu, whatsapp_message_id,
        replied_to_id, replied_to_snapshot, metadata, sender_type, zaman)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ${zamanExpr})
     ON CONFLICT (whatsapp_message_id) DO NOTHING
     RETURNING *`,
    [personId, direction, message_type, encMesaj, fileId, mesajDurumu,
     mesaj_id || null, repliedToId, encSnapshot, encMetadata, senderType,
     ...zamanVals]
  );

  if (!chatResult.rows[0]) {
    return { duplicate: true };
  }

  const newMessage = chatResult.rows[0];

  // silent modda unread_count artışı da yapılmaz — geçmiş senkron kullanıcıya
  // okunmamış mesaj sayısını şişirmemeli. (Canlı webhook: silent=false varsayılan.)
  if (direction === 'in' && !silent) {
    try {
      await pool.query(
        `UPDATE "${userId}_people" SET unread_count = unread_count + 1 WHERE id = $1`,
        [personId]
      );
    } catch {}
  }

  if (fileId) {
    await pool.query(
      `UPDATE "${userId}_files" SET message_id = $1 WHERE file_id = $2`,
      [newMessage.id, fileId]
    );
  }

  // Socket: new_message
  const socketMessage = {
    id:                  newMessage.id,
    session_id,
    phone_number_id:     phoneNumberId,
    direction:           newMessage.direction,
    sender_type:         newMessage.sender_type,
    mesaj_turu:          newMessage.mesaj_turu,
    mesaj:               message_content || null,
    file_id:             newMessage.file_id,
    mesaj_durumu:        newMessage.mesaj_durumu,
    zaman:               newMessage.zaman,
    replied_to_id:       newMessage.replied_to_id,
    replied_to_snapshot: repliedToSnapshot,
    metadata:            msgMetadata || {},
  };

  if (fileInfo) {
    socketMessage.file_name     = fileInfo.file_name;
    socketMessage.original_name = decryptText(fileInfo.original_name, dek);
    socketMessage.file_size     = fileInfo.file_size;
    socketMessage.file_type     = fileInfo.file_type;
    socketMessage.file_ext      = fileInfo.file_ext;
    socketMessage.storage_path  = fileInfo.storage_path;
    socketMessage.uploaded_at   = fileInfo.uploaded_at;
  }

  if (emitSocket) {
    io.to(`user_${userId}`).emit('new_message', socketMessage);
  }

  // silent modda notification/push yok — sync sırasında bildirim gürültüsü
  // çıkarmamak için. Aksi halde webhook eski davranış.
  if (!silent) {
    // Bildirim sayacı
    try {
      const getNotificationCounts = app.get('getNotificationCounts');
      if (getNotificationCounts) {
        const counts = await getNotificationCounts(userId);
        io.to(`user_${userId}`).emit('notification:count', counts);
      }
    } catch {}

    // NotificationService
    if (direction === 'in') {
      try {
        const ns = app.get('notifService');
        if (ns) {
          const msgPreview = message_content
            ? message_content.substring(0, 80) + (message_content.length > 80 ? '…' : '')
            : message_type !== 'text' ? `[${message_type}]` : '';
          await ns.create(userId, {
            type:      'message',
            severity:  'info',
            title:     'Yeni mesaj',
            body:      msgPreview || null,
            metadata:  { session_id, phone_number_id: phoneNumberId, message_id: newMessage.id, message_type },
            actionUrl: `/chat/${session_id}`,
            channels:  ['in_app'],
          });
        }
      } catch {}
    }
  }

  // Push bildirimi (kullanıcı offline ise) — silent modda yok.
  const room     = io.sockets.adapter.rooms.get(`user_${userId}`);
  const isOnline = room && room.size > 0;
  if (!silent && !isOnline && senderType === 'customer') {
    let senderName = session_id || 'Yeni mesaj';
    try {
      const nameRes = await pool.query(`SELECT name FROM "${userId}_people" WHERE id = $1`, [personId]);
      if (nameRes.rows[0]?.name) senderName = decryptText(nameRes.rows[0].name, dek);
    } catch {}

    const pushBody =
      message_type === 'text'     ? (message_content || '').substring(0, 120)
      : message_type === 'image'  ? '📷 Fotoğraf'
      : message_type === 'video'  ? '🎥 Video'
      : message_type === 'audio'  ? '🎤 Sesli mesaj'
      : message_type === 'location' ? '📍 Konum'
      : message_type === 'sticker' ? '🎭 Sticker'
      : '📎 Dosya';

    let phoneLabel = '';
    if (phoneName) {
      try {
        const hatCount = await pool.query(
          'SELECT COUNT(*) FROM phone_numbers WHERE user_id = $1 AND is_active = TRUE', [userId]
        );
        if (parseInt(hatCount.rows[0].count) > 1) phoneLabel = `[${phoneName}] `;
      } catch {}
    }

    const { sendPushToUser } = require('../routes/push');
    sendPushToUser(userId, {
      title: `${phoneLabel}${senderName}`,
      body:  pushBody,
      tag:   `msg-${session_id}-${phoneNumberId}`,
      url:   '/',
    }).catch(() => {});
  }

  return { message: newMessage, file: fileInfo };
}

module.exports = { processIncomingMessage };
