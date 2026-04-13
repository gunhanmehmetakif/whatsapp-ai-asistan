import { useRef, useEffect } from 'react';
import Navbar from './Navbar';
import ConnectionBanner from './ConnectionBanner';
import { MobileNavProvider } from '../context/MobileNavContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useAppSettings } from '../pages/user/hooks/useAppSettings';
import { usePushNotifications } from '../pages/user/hooks/usePushNotifications';
import { useTitleBadge } from '../hooks/useTitleBadge';
import * as notificationManager from '../services/notificationManager';

/**
 * AppShell — Multi-panel layout wrapper.
 * Desktop: sol navbar + içerik
 * Mobile: header'lardaki hamburger butonu + drawer
 *
 * Burada tetiklenenler tüm korumalı sayfalarda geçerlidir:
 * - useAppSettings: tema + yazı boyutu DB'den sync (login sonrası her sayfada)
 * - usePushNotifications: Web Push aboneliği + izin isteği (ensurePermission ile)
 * - useTitleBadge: sekme başlığında "(N) Kodbox Sohbet"
 * - Global bildirim: hangi sayfada olursa olsun gelen mesajda ses + masaüstü bildirimi
 */
const AppShell = ({ children }) => {
  const { user } = useAuth();
  const { settings } = useAppSettings(user);
  const { socket, disconnectedPhones } = useSocket();
  usePushNotifications();
  useTitleBadge();
  const hasBanner = disconnectedPhones.length > 0;

  // Mevcut ayarları ref'te tut — socket callback'inde stale closure olmasın
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; }, [settings]);

  // Global bildirim: hangi sayfada olursa olsun gelen mesajda ses + masaüstü bildirimi
  useEffect(() => {
    if (!socket) return;

    const handleGlobalNewMessage = (message) => {
      notificationManager.handleIncoming(message, settingsRef.current);
    };

    socket.on('new_message', handleGlobalNewMessage);
    return () => socket.off('new_message', handleGlobalNewMessage);
  }, [socket]);

  return (
    <MobileNavProvider>
      {/* Global hat bağlantı banner — tüm sayfalarda sabit, kapatılamaz */}
      <ConnectionBanner />
      <div className={`flex w-screen overflow-hidden bg-gray-100 dark:bg-[#0b141a] ${hasBanner ? 'h-[calc(100vh-44px)] mt-[44px]' : 'h-screen'}`}>
        <Navbar />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {children}
        </main>
      </div>
    </MobileNavProvider>
  );
};

export default AppShell;
