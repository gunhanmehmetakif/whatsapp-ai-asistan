/**
 * Evolution API mesaj parser'ı.
 *
 * Evolution `messages.upsert` webhook'u ve `/chat/findMessages` response'u aynı
 * format — her iki taraf da bu helper'ı kullansın ki normalize mantığı tek
 * yerde kalsın.
 *
 * Saf fonksiyon: I/O yok, ağ çağrısı yok. Medya base64 decrypt'ini (şifreli
 * WhatsApp CDN URL'leri için) caller yapar — burada sadece raw key/message
 * döndürülür.
 */

/**
 * @param {object} data — Evolution data: { key, message, messageType, quoted?, pushName?, messageTimestamp? }
 * @returns {object} — Şu şekillerden biri:
 *   - { kind: 'ignore', reason }
 *   - { kind: 'reaction', session_id, is_group, fromMe, target_wa_id, emoji }
 *   - { kind: 'message', session_id, is_group, fromMe, sender_type, mesaj_id,
 *       push_name, message_timestamp, normalizedType, message_content,
 *       file_url, file_name, file_type, file_base64, latitude, longitude,
 *       location_name, context_id, rawKey, rawMessage, rawMessageType }
 */
function parseEvolutionMessage(data) {
  if (!data) return { kind: 'ignore', reason: 'no_data' };
  const { key, message, messageType, quoted } = data;
  if (!key || !message) return { kind: 'ignore', reason: 'no_key_or_message' };

  const session_id = key.remoteJid;
  if (!session_id)                       return { kind: 'ignore', reason: 'no_remote_jid' };
  if (session_id === 'status@broadcast') return { kind: 'ignore', reason: 'broadcast' };

  const is_group = session_id.endsWith('@g.us');
  const fromMe   = key.fromMe === true;
  const mesaj_id = key.id;

  // Reaction — asıl mesajın üzerine eklenir, ayrı işlenir.
  if (messageType === 'reactionMessage' && message.reactionMessage) {
    return {
      kind:         'reaction',
      session_id,
      is_group,
      fromMe,
      target_wa_id: message.reactionMessage?.key?.id || null,
      emoji:        message.reactionMessage?.text || '',
    };
  }

  const sender_type       = fromMe ? 'self' : 'customer';
  const push_name         = data.pushName || null;
  const message_timestamp = typeof data.messageTimestamp === 'number' ? data.messageTimestamp : null;

  const typedNode = message[messageType] || null;

  let normalizedType   = 'text';
  let message_content  = null;
  let file_url         = null;
  let file_name        = null;
  let file_type        = null;
  let file_base64      = null;
  let latitude         = null;
  let longitude        = null;
  let location_name    = null;
  let unknownType      = false;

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
      normalizedType  = 'file';
      file_url        = docNode?.url || null;
      file_name       = docNode?.fileName || null;
      file_type       = docNode?.mimetype || 'application/octet-stream';
      message_content = docNode?.caption || null;
      break;
    }

    case 'audioMessage':
      // Evolution v2'de ptt ayrı tip değil; audioMessage.ptt=true ile ayırt edilir.
      normalizedType = 'audio';
      file_url       = typedNode?.url || null;
      file_type      = typedNode?.mimetype || 'audio/ogg';
      break;

    case 'videoMessage':
      normalizedType  = 'video';
      file_url        = typedNode?.url || null;
      file_type       = typedNode?.mimetype || 'video/mp4';
      message_content = typedNode?.caption || null;
      break;

    case 'stickerMessage':
      normalizedType = 'sticker';
      file_url       = typedNode?.url || null;
      file_type      = typedNode?.mimetype || 'image/webp';
      break;

    case 'locationMessage':
      normalizedType = 'location';
      latitude       = typedNode?.degreesLatitude;
      longitude      = typedNode?.degreesLongitude;
      location_name  = typedNode?.name || null;
      break;

    case 'contactMessage':
    case 'contactsArrayMessage': {
      normalizedType = 'text';
      const contactNode = message.contactMessage || message.contactsArrayMessage?.contacts?.[0] || null;
      const displayName = contactNode?.displayName || '';
      const vcard       = contactNode?.vcard || '';
      message_content = displayName && vcard
        ? `📇 ${displayName}\n${vcard}`
        : (displayName || vcard || '[Kişi kartı]');
      break;
    }

    default:
      normalizedType  = 'text';
      message_content = '[Desteklenmeyen mesaj tipi]';
      unknownType     = true;
  }

  // Base64: Evolution v2 base64:true ise inline binary. Çeşitli sürümlerde
  // farklı yerde oluyor; hepsine bak.
  if (['image', 'file', 'video', 'audio', 'sticker'].includes(normalizedType)) {
    file_base64 = message.base64
      || typedNode?.base64
      || data?.message?.mediaBase64
      || data?.base64
      || null;
  }

  // Reply (alıntı) — contextInfo bazı tiplerde üst seviyede, bazılarında tipin
  // içinde. İki yeri de tara.
  const ctxInfo =
       (typedNode && typeof typedNode === 'object' ? typedNode.contextInfo : null)
    || message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.audioMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || data.contextInfo
    || null;
  const context_id = ctxInfo?.stanzaId || quoted?.key?.id || null;

  return {
    kind: 'message',
    session_id,
    is_group,
    fromMe,
    sender_type,
    mesaj_id,
    push_name,
    message_timestamp,
    normalizedType,
    message_content,
    file_url,
    file_name,
    file_type,
    file_base64,
    latitude,
    longitude,
    location_name,
    context_id,
    unknownType,
    rawKey:         key,
    rawMessage:     message,
    rawMessageType: messageType,
  };
}

module.exports = { parseEvolutionMessage };
