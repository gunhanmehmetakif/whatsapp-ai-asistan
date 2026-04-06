import { useRef, useEffect } from 'react';
import Navbar from './Navbar';
import { MobileNavProvider } from '../context/MobileNavContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useAppSettings } from '../pages/user/hooks/useAppSettings';
import { usePushNotifications } from '../pages/user/hooks/usePushNotifications';
import { useNotifications } from '../pages/user/hooks/useNotifications';

/**
 * AppShell — Multi-panel layout wrapper.
 * Desktop: sol navbar + içerik
 * Mobile: header'lardaki hamburger butonu + drawer
 *
 * Burada tetiklenenler tüm korumalı sayfalarda geçerlidir:
 * - useAppSettings: tema + yazı boyutu DB'den sync (login sonrası her sayfada)
 * - usePushNotifications: Web Push aboneliği (sohbet paneline girmeden başlar)
 * - Global bildirim: hangi sayfada olursa olsun gelen mesajda ses + masaüstü bildirimi
 */
const AppShell = ({ children }) => {
  const { user } = useAuth();
  const { settings } = useAppSettings(user);
  const { socket } = useSocket();
  const { notificationAudioRef, playNotificationSound, showDesktopNotification } = useNotifications();
  usePushNotifications();

  // Mevcut ayarları ref'te tut — socket callback'inde stale closure olmasın
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; }, [settings]);

  // Global bildirim: hangi sayfada olursa olsun gelen mesajda ses + masaüstü bildirimi
  useEffect(() => {
    if (!socket) return;

    const handleGlobalNewMessage = (message) => {
      const s = settingsRef.current;
      if (!s?.notificationsEnabled) return;

      // Ses çal
      if (s.soundEnabled) {
        playNotificationSound(s.soundVolume);
      }

      // Masaüstü bildirimi
      if (s.desktopNotifications && Notification.permission === 'granted') {
        let body = '';
        if (message.mesaj_turu === 'image') body = '📷 Fotoğraf';
        else if (message.mesaj_turu === 'video') body = '🎥 Video';
        else if (message.mesaj_turu === 'audio') body = '🎵 Ses kaydı';
        else if (message.mesaj_turu === 'file') body = '📎 Dosya';
        else if (message.mesaj_turu === 'location') body = '📍 Konum';
        else if (message.mesaj_turu === 'sticker') body = '🏷️ Sticker';
        else body = (message.mesaj || '').substring(0, 50) + ((message.mesaj?.length || 0) > 50 ? '...' : '');

        showDesktopNotification('Yeni Mesaj', body);
      }
    };

    socket.on('new_message', handleGlobalNewMessage);
    return () => socket.off('new_message', handleGlobalNewMessage);
  }, [socket, playNotificationSound, showDesktopNotification]);

  return (
    <MobileNavProvider>
      <div className="flex w-screen h-screen overflow-hidden bg-gray-100 dark:bg-[#0b141a]">
        <Navbar />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {children}
        </main>
      </div>
      {/* Global audio element — tüm sayfalarda ses çalabilir */}
      <audio ref={notificationAudioRef} preload="auto">
        <source src="https://assets.mixkit.co/active_storage/sfx/2354/2354-preview.mp3" type="audio/mpeg" />
        <source src="https://notificationsounds.com/storage/sounds/file-sounds-1150-pristine.mp3" type="audio/mpeg" />
      </audio>
    </MobileNavProvider>
  );
};

export default AppShell;
