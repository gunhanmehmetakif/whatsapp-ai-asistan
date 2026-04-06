import { useEffect, useRef, useCallback } from 'react';
import api from '../../../config/api';

// Module-level flag: component remount olsa bile tekrar abone olmayı engeller
let alreadySubscribed = false;

/**
 * Web Push aboneliğini yöneten hook.
 * - Service Worker hazır olduğunda VAPID public key'i çeker
 * - Kullanıcıyı push'a abone eder ve aboneliği backend'e kaydeder
 * - Sayfa kapatılmadan önce aboneliği silmez (kalıcı abonelik)
 *
 * NOT: Token parametresi kaldırıldı — API çağrıları `api` axios instance'ı
 * üzerinden gidiyor, interceptor Authorization header'ını otomatik ekliyor.
 */
export const usePushNotifications = () => {
  const subscriptionRef = useRef(null);

  const subscribeToPush = useCallback(async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (alreadySubscribed) return; // zaten abone

    try {
      // 1. VAPID public key al
      const { data } = await api.get('/push/vapid-public-key');
      const vapidPublicKey = data.publicKey;
      if (!vapidPublicKey) return;

      // 2. Service Worker kaydını bekle
      const registration = await navigator.serviceWorker.ready;

      // 3. Mevcut aboneliği kontrol et
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        // 4. Yeni abonelik oluştur
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      subscriptionRef.current = subscription;

      // 5. Aboneliği backend'e kaydet
      const sub = subscription.toJSON();
      await api.post('/push/subscribe', {
        endpoint: sub.endpoint,
        keys: sub.keys,
      });

      alreadySubscribed = true;
      console.log('✅ Push aboneliği aktif');
    } catch (err) {
      // Kullanıcı izin vermediyse veya SW yoksa sessizce geç
      if (err.name !== 'NotAllowedError') {
        console.warn('Push subscribe hatası:', err.message);
      }
    }
  }, []);

  useEffect(() => {
    // Bildirim izni iste ve abone ol
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        subscribeToPush();
      } else if (Notification.permission === 'default') {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') subscribeToPush();
        });
      }
    }
  }, [subscribeToPush]);

  return { subscribeToPush };
};

// Base64 URL → Uint8Array dönüşümü (Web Push VAPID için gerekli)
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}
