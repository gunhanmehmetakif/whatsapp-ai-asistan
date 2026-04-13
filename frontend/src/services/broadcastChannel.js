/**
 * broadcastChannel.js — Sekme-arası koordinasyon servisi (Faz 9)
 *
 * Aynı kullanıcının birden fazla açık sekmesi olduğunda:
 * - Ses yalnızca odaklanmış (focused) sekmede çalar
 * - Masaüstü bildirimleri yalnızca arka plandaki sekmeler gösterir
 * - Bir sekmede mark-read → diğer sekmeler de günceller
 *
 * BroadcastChannel API: aynı origin'deki sekmeler arası mesajlaşma.
 * Desteklenmeyen tarayıcıda sessizce degrade edilir.
 *
 * Mesaj tipleri:
 *   claim-sound   { msgId }          — Bu sesi ben çalıyorum; başkaları çalma
 *   read          { ids }            — Bu bildirim ID'leri okundu işaretlendi
 *   dismiss       { id }             — Bu bildirim listeden kaldırıldı
 *   dismiss-all   {}                 — Tüm bildirimler temizlendi
 */

const CHANNEL_NAME = 'kodbox-notifications';

let _bc = null;
const _handlers = new Map();

function _getBC() {
  if (_bc) return _bc;
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  _bc = new BroadcastChannel(CHANNEL_NAME);
  _bc.onmessage = ({ data }) => {
    if (data?.type) _handlers.get(data.type)?.(data);
  };
  _bc.onmessageerror = () => {}; // JSON parse hataları sessizce geç
  return _bc;
}

/**
 * Diğer sekmelere mesaj yayınla (kendi sekme bu mesajı ALMAZ).
 * @param {string} type
 * @param {object} payload
 */
export function broadcast(type, payload = {}) {
  try {
    _getBC()?.postMessage({ type, ...payload });
  } catch {
    // postMessage hatalarını yut (kapalı kanal vb.)
  }
}

/**
 * Belirli tip mesajlar için listener kaydet.
 * Aynı tip için ikinci çağrı öncekinin üzerine yazar.
 * @param {string} type
 * @param {(data: object) => void} handler
 */
export function on(type, handler) {
  _handlers.set(type, handler);
  _getBC(); // kanalı başlat
}

/**
 * Listener'ı kaldır.
 * @param {string} type
 */
export function off(type) {
  _handlers.delete(type);
}

/**
 * Kanalı kapat (logout / cleanup).
 */
export function close() {
  try { _bc?.close(); } catch {}
  _bc = null;
  _handlers.clear();
}
