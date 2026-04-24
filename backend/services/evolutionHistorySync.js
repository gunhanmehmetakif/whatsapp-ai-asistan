/**
 * Evolution geçmiş senkronizasyon servisi.
 *
 * Sorumluluklar:
 *   1) syncChatList(userId, phone)    → Evolution'daki kişi/grup listesini
 *      `{userId}_people` tablosuna upsert eder. Yeni kişiler `history_synced_at
 *      = NULL` ile girer — UI'da "gri/henüz açılmamış" gösterilir.
 *   2) syncMessagesForPerson(...)     → Tek kişi için `findMessages`'ı çağırıp
 *      mesajları `processIncomingMessage`'a `silent:true` modda yedirir. Bitince
 *      `history_synced_at = NOW()` set eder ve socket `person_history_synced`
 *      yayınlar.
 *   3) fetchOlderBatch(...)           → Faz 3: DB'deki en eski mesajdan daha
 *      eskiye bir sayfa daha çeker. Evolution'da kalmadığında history_exhausted.
 *
 * Per-person mutex: Map<`${userId}:${personId}`, Promise> — aynı kişi için
 * paralel sync çağrıları tek kuyruğa düşer.
 */

const evolutionService          = require('./evolutionService');
const { parseEvolutionMessage } = require('./evolutionMessageParser');
const { processIncomingMessage } = require('./incomingMessageProcessor');
const { getUserDEK, encryptText } = require('../utils/encryption');

const DEFAULT_LIMIT = 40;   // ilk açılışta kaç mesaj çekilsin
const MAX_PAGES     = 25;   // emniyet (25*40 = 1000 mesaja kadar toplu sync)

// userId:personId → in-flight Promise
const inFlight = new Map();

function withLock(key, fn) {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const p = (async () => {
    try { return await fn(); }
    finally { inFlight.delete(key); }
  })();
  inFlight.set(key, p);
  return p;
}

/**
 * Evolution'daki sohbet listesini `{id}_people` tablosuna upsert eder.
 * Mevcut kayıtların `history_synced_at` değerine DOKUNMAZ (tekrar çağrı
 * senkron durumunu sıfırlamasın).
 *
 * @param {Pool}   pool
 * @param {number} userId
 * @param {object} phone — { id, evolution_instance_name, evolution_instance_key }
 * @returns {Promise<{ added, updated, skipped, total }>}
 */
async function syncChatList(pool, userId, phone) {
  const instanceName = phone.evolution_instance_name;
  const instanceKey  = phone.evolution_instance_key;
  if (!instanceName) throw new Error('Hat Evolution instance bilgisine sahip değil');

  const [chats, groups] = await Promise.all([
    evolutionService.findChats(instanceName, instanceKey),
    evolutionService.fetchAllGroups(instanceName, instanceKey).catch(err => {
      console.warn('[historySync] fetchAllGroups başarısız, pushName fallback:', err.message);
      return [];
    }),
  ]);
  const dek = await getUserDEK(pool, userId);

  // Grup JID → subject map (findChats.pushName grupta son mesaj atanın ismini
  // verebiliyor, o yüzden ayrı kaynaktan doğrulama şart).
  const groupSubjects = new Map();
  for (const g of groups) {
    if (g?.id && g?.subject) groupSubjects.set(g.id, String(g.subject).trim().slice(0, 100));
  }

  let added = 0, updated = 0, skipped = 0;

  for (const chat of chats) {
    const session_id = chat.remoteJid;
    if (!session_id) { skipped++; continue; }
    if (session_id === 'status@broadcast') { skipped++; continue; }

    const is_group = session_id.endsWith('@g.us');
    // Grup ise subject'i kullan; yoksa pushName'e düş. Normal kişi ise pushName.
    const rawName = is_group
      ? (groupSubjects.get(session_id) || (chat.pushName || '').trim().slice(0, 100))
      : (chat.pushName || '').trim().slice(0, 100);
    const encName = rawName ? encryptText(rawName, dek) : null;
    const picUrl  = chat.profilePicUrl || null;

    const existing = await pool.query(
      `SELECT id, name FROM "${userId}_people" WHERE session_id = $1 AND phone_number_id = $2`,
      [session_id, phone.id]
    );

    if (existing.rows.length === 0) {
      const cols = ['session_id', 'phone_number_id', 'is_group'];
      const vals = [session_id, phone.id, is_group];
      if (encName) { cols.push('name');            vals.push(encName); }
      if (picUrl)  { cols.push('profile_pic_url'); vals.push(picUrl); }
      const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
      await pool.query(
        `INSERT INTO "${userId}_people" (${cols.join(', ')}) VALUES (${placeholders})`,
        vals
      );
      added++;
    } else {
      // profile_pic_url ve is_group her zaman tazele.
      // Grup ismini (subject) Evolution tek kaynak kabul et — syncChatList her
      // çalıştığında üzerine yaz (grup adı değişirse yansısın, daha önce
      // yanlış pushName yazılmış olabilir).
      // Normal kişi adı: yalnızca boşsa doldur (kullanıcı manuel isim girmiş
      // olabilir, dokunma).
      const current = existing.rows[0];
      const setClauses = ['is_group = $1', 'profile_pic_url = COALESCE($2, profile_pic_url)'];
      const params     = [is_group, picUrl];
      if (is_group && encName) {
        setClauses.push(`name = $${params.length + 1}`);
        params.push(encName);
      } else if (!is_group && !current.name && encName) {
        setClauses.push(`name = $${params.length + 1}`);
        params.push(encName);
      }
      params.push(current.id);
      await pool.query(
        `UPDATE "${userId}_people" SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $${params.length}`,
        params
      );
      updated++;
    }
  }

  return { added, updated, skipped, total: chats.length };
}

/**
 * Bir kişi için Evolution mesaj geçmişini çeker ve DB'ye yazar.
 *
 * @param {object}  ctx               — { pool, io, app }
 * @param {number}  userId
 * @param {object}  phone             — { id, name, evolution_instance_name, evolution_instance_key }
 * @param {object}  person            — { id, session_id }
 * @param {object}  opts
 * @param {number}  opts.limit        — sayfa başı kayıt (default 40)
 * @param {number}  opts.maxPages     — azami sayfa (default 1; ilk açılış)
 * @param {boolean} opts.markSynced   — bitince history_synced_at=NOW() set et (default true)
 * @returns {Promise<{ inserted, duplicates, pages, total, exhausted }>}
 */
async function syncMessagesForPerson(ctx, userId, phone, person, opts = {}) {
  const { pool, io, app } = ctx;
  const limit       = Math.max(1, Math.min(opts.limit    || DEFAULT_LIMIT, 100));
  const maxPages    = Math.max(1, Math.min(opts.maxPages || 1, MAX_PAGES));
  const markSynced  = opts.markSynced !== false;

  const key = `${userId}:${person.id}`;
  return withLock(key, async () => {
    const instanceName = phone.evolution_instance_name;
    const instanceKey  = phone.evolution_instance_key;
    if (!instanceName) throw new Error('Hat Evolution instance bilgisine sahip değil');

    let inserted = 0, duplicates = 0, pagesFetched = 0, total = 0, exhausted = false;

    for (let page = 1; page <= maxPages; page++) {
      const batch = await evolutionService.findMessages(instanceName, instanceKey, person.session_id, { page, limit });
      pagesFetched = page;
      total        = batch.total;

      if (!batch.records || batch.records.length === 0) {
        exhausted = true;
        break;
      }

      // DESC geliyor → eski→yeni sırada işle (timestamp zaten kullanıldığı için
      // fonksiyonel olarak fark etmiyor, okunabilirlik ve olası side-effect
      // sırası için reverse).
      for (const rec of [...batch.records].reverse()) {
        const parsed = parseEvolutionMessage(rec);
        if (parsed.kind !== 'message') continue;

        // Media base64 fallback — findMessages inline base64 vermez; Evolution'a
        // tekrar çağrı atıp decrypt ettir.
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
              console.warn('[historySync] getBase64FromMedia başarısız:', e.message);
            }
          }
          if (!file_base64 && file_url && /(?:mmg\.whatsapp\.net|\.whatsapp\.net|media\.whatsapp)/.test(file_url)) {
            file_url = null;
          }
        }

        const result = await processIncomingMessage(pool, io, app, userId, phone.id, {
          session_id:       parsed.session_id,
          is_group:         parsed.is_group,
          message_type:     parsed.normalizedType,
          message_content:  parsed.message_content,
          sender_type:      parsed.sender_type,
          mesaj_id:         parsed.mesaj_id,
          context_id:       parsed.context_id,
          file_url,
          file_base64,
          file_name:        parsed.file_name,
          file_type:        parsed.file_type,
          latitude:         parsed.latitude,
          longitude:        parsed.longitude,
          location_name:    parsed.location_name,
          push_name:        parsed.push_name,
          message_timestamp: parsed.message_timestamp,
        }, phone.name, { silent: true, emitSocket: false });

        if (result?.duplicate) duplicates++;
        else if (result?.message) inserted++;
      }

      // Toplam sayfa sayısını geçtiysek bitir (Evolution total/pages veriyor).
      if (batch.pages && page >= batch.pages) { exhausted = true; break; }
    }

    if (markSynced) {
      const setClauses = ['history_synced_at = NOW()', 'updated_at = NOW()'];
      if (exhausted) setClauses.push('history_exhausted = TRUE');
      await pool.query(
        `UPDATE "${userId}_people" SET ${setClauses.join(', ')} WHERE id = $1`,
        [person.id]
      );
    }

    // Frontend'e "sohbet artık hazır, yeniden yükle" bildirimi.
    if (io) {
      io.to(`user_${userId}`).emit('person_history_synced', {
        person_id:       person.id,
        session_id:      person.session_id,
        phone_number_id: phone.id,
        inserted,
        duplicates,
        exhausted,
      });
    }

    return { inserted, duplicates, pages: pagesFetched, total, exhausted };
  });
}

module.exports = {
  syncChatList,
  syncMessagesForPerson,
};
