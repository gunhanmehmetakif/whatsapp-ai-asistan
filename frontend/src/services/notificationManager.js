/**
 * notificationManager — Unified notification dispatch (Faz 5 + Faz 9)
 *
 * Tüm bildirim kanallarının (ses, masaüstü, in-app) tek giriş noktası.
 * Module-level singleton — tek audio element, tek izin akışı.
 * Faz 9: BroadcastChannel ile sekme-arası koordinasyon — ses/masaüstü
 *         yalnızca doğru sekme tarafından çalınır/gösterilir.
 *
 * Kullanım:
 *   import * as notificationManager from '../../services/notificationManager';
 *   notificationManager.handleIncoming(message, settings);
 *   notificationManager.playSound(70);
 *   notificationManager.showDesktop('Başlık', 'İçerik');
 *   await notificationManager.ensurePermission();
 */

import * as bc from './broadcastChannel';

// ─── Audio ──────────────────────────────────────────────────────────────────

let _audio = null;

function _getAudio() {
  if (_audio) return _audio;
  if (typeof document === 'undefined') return null;
  _audio = document.createElement('audio');
  _audio.preload = 'auto';
  // TODO: Ses dosyalarını kendi domain'de barındır — üçüncü taraf CDN kontrolümüz dışında
  const s1 = document.createElement('source');
  s1.src = 'https://assets.mixkit.co/active_storage/sfx/2354/2354-preview.mp3';
  s1.type = 'audio/mpeg';
  const s2 = document.createElement('source');
  s2.src = 'https://notificationsounds.com/storage/sounds/file-sounds-1150-pristine.mp3';
  s2.type = 'audio/mpeg';
  _audio.appendChild(s1);
  _audio.appendChild(s2);
  return _audio;
}

export function playSound(volume = 70) {
  try {
    const audio = _getAudio();
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(1, volume / 100));
    // currentTime sıfırla — aynı ses hemen tekrar çalabilsin
    try { audio.currentTime = 0; } catch { /* ignore */ }
    audio.play().catch(() => _playBeep(volume));
  } catch { /* silent */ }
}

function _playBeep(volume = 70) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    osc.type = 'sine';
    gain.gain.setValueAtTime((volume / 100) * 0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* silent */ }
}

// ─── Desktop Notification ────────────────────────────────────────────────────

export function showDesktop(title, body, icon) {
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const tag = `kodbox-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const notif = new Notification(title, {
      body,
      icon: icon || '/favicon-48x48.png',
      badge: '/favicon-48x48.png',
      tag,
      requireInteraction: !!document.hidden,
      silent: false,
      renotify: true,
    });
    notif.onclick = () => { window.focus(); notif.close(); };
    setTimeout(() => { try { notif.close(); } catch { /* ignore */ } }, document.hidden ? 10000 : 5000);
  } catch { /* silent */ }
}

// ─── Permission ──────────────────────────────────────────────────────────────

let _permissionRequested = false;

/**
 * Bildirim iznini bir kez iste.
 * useNotifications + usePushNotifications her ikisi de bunu çağırabilir —
 * tarayıcı diyaloğu yalnızca bir kez gösterilir.
 * @returns {Promise<NotificationPermission>}
 */
export async function ensurePermission() {
  if (!('Notification' in window)) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  if (_permissionRequested) {
    // Zaten istendi, mevcut durumu dön
    return Notification.permission;
  }
  _permissionRequested = true;
  return Notification.requestPermission();
}

// ─── Unified Dispatch ────────────────────────────────────────────────────────

// ─── Ses talebi deduplikasyonu (Faz 9) ──────────────────────────────────────
// claim-sound mesajı aldığında başka bir sekme sesi çalıyorsa bu sekme çalmaz.
const _claimedIds = new Set();
bc.on('claim-sound', ({ msgId }) => { if (msgId) _claimedIds.add(msgId); });

/**
 * Gelen mesaj (new_message socket event) için ses + masaüstü kanallarını tetikle.
 *
 * Faz 9 kuralları:
 *  - Ses:        yalnızca odaklanmış (hasFocus) sekmede çalar.
 *                Birden fazla sekme varsa, hasFocus olan talep eder (claim-sound).
 *  - Masaüstü:   yalnızca arka planda (document.hidden) sekmede görünür.
 *                Kullanıcı aktif sekmedeyse masaüstü bildirimi gereksiz.
 *
 * @param {object} message  - new_message payload (mesaj_turu, mesaj, vb.)
 * @param {object} settings - kullanıcı uygulama ayarları (appPreferences)
 */
export function handleIncoming(message, settings) {
  if (!settings?.notificationsEnabled) return;

  // msgId: deduplikasyon anahtarı — yoksa timestamp kullan
  const msgId = message?.id ?? message?.mesaj_id ?? String(Date.now());

  // Ses: sadece odaklanmış sekmede
  if (settings.soundEnabled && document.hasFocus()) {
    if (!_claimedIds.has(msgId)) {
      bc.broadcast('claim-sound', { msgId });
      playSound(settings.soundVolume ?? 70);
    }
  }

  // Masaüstü: sadece arka planda olan sekmede
  if (settings.desktopNotifications && Notification.permission === 'granted' && document.hidden) {
    let body = '';
    if (message.mesaj_turu === 'image')    body = '📷 Fotoğraf';
    else if (message.mesaj_turu === 'video')    body = '🎥 Video';
    else if (message.mesaj_turu === 'audio')    body = '🎵 Ses kaydı';
    else if (message.mesaj_turu === 'file')     body = '📎 Dosya';
    else if (message.mesaj_turu === 'location') body = '📍 Konum';
    else if (message.mesaj_turu === 'sticker')  body = '🏷️ Sticker';
    else {
      const text = message.mesaj || '';
      body = text.length > 50 ? text.substring(0, 50) + '…' : text;
    }
    showDesktop('Yeni Mesaj', body);
  }
}
