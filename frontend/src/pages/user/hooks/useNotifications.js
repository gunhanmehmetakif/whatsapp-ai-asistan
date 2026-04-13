import { useRef } from 'react';
import * as notificationManager from '../../../services/notificationManager';

/**
 * useNotifications — Ses + masaüstü bildirim yardımcıları.
 *
 * İzin isteği bu hook'ta YOK — notificationManager.ensurePermission()
 * üzerinden AppShell tarafından bir kez yapılır (Faz 5).
 *
 * notificationAudioRef: UserDashboard'daki görünmez <audio> elemanıyla
 * geriye dönük uyumluluk için korunuyor — asıl ses artık notificationManager
 * üzerinden çalıyor (bir audio element, çift çalma yok).
 */
export const useNotifications = () => {
  // Geriye dönük uyumluluk: UserDashboard hâlâ ref'i <audio> elemana bağlıyor.
  // Ses notificationManager'dan çalındığı için bu element artık kullanılmıyor
  // ama ref'i kaldırmak UserDashboard refactoru gerektirir — şimdilik bırakıyoruz.
  const notificationAudioRef = useRef(null);

  const playNotificationSound = (volume = 70) => {
    notificationManager.playSound(volume);
  };

  const showDesktopNotification = (title, body, icon) => {
    notificationManager.showDesktop(title, body, icon);
  };

  return { notificationAudioRef, playNotificationSound, showDesktopNotification };
};
