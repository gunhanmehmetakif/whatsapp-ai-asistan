import { useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import ConnectionBanner from './ConnectionBanner';
import FloatingNotifications from './FloatingNotifications';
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
 * Bu bileşen AuthLayout altında TEK SEFER render edilir.
 * Sayfa geçişlerinde unmount OLMAZ — tüm global state korunur.
 *
 * Burada tetiklenenler tüm korumalı sayfalarda geçerlidir:
 * - useAppSettings: tema + yazı boyutu DB'den sync
 * - usePushNotifications: Web Push aboneliği + izin isteği
 * - useTitleBadge: sekme başlığında "(N) Kodbox Sohbet"
 * - Global bildirim: gelen mesajda ses + masaüstü bildirimi
 * - FloatingNotifications: tüm sayfalarda açılan bildirim widget'ı
 */
const AppShell = ({ children }) => {
  const { user } = useAuth();
  const { settings } = useAppSettings(user);
  const { socket, disconnectedPhones, notificationCounts } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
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
      <ConnectionBanner onNavigateToPhones={() => {
        if (location.pathname === '/m/chat') {
          window.dispatchEvent(new CustomEvent('navigate:view-mode', { detail: { mode: 'phones' } }));
        } else {
          navigate('/m/chat', { state: { viewMode: 'phones' } });
        }
      }} />
      <div className={`flex w-screen overflow-hidden bg-gray-100 dark:bg-[#0b141a] ${hasBanner ? 'h-[calc(100vh-44px)] mt-[44px]' : 'h-screen'}`}>
        <Navbar />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {children}
        </main>
      </div>

      {/* Global Floating Bildirim Widget — tüm sayfalarda görünür */}
      <FloatingNotifications
        notificationCounts={notificationCounts}
        onNavigateToChat={(sessionId, phoneNumberId) => {
          // Sohbet sayfasındaysak query param ile oturumu seç
          if (location.pathname === '/m/chat' && sessionId) {
            // UserDashboard custom event ile dinleyecek
            window.dispatchEvent(new CustomEvent('navigate:chat-session', {
              detail: { sessionId, phoneNumberId }
            }));
          } else {
            navigate('/m/chat', sessionId ? { state: { sessionId, phoneNumberId } } : undefined);
          }
        }}
        onNavigateToPhones={() => {
          if (location.pathname === '/m/chat') {
            window.dispatchEvent(new CustomEvent('navigate:view-mode', { detail: { mode: 'phones' } }));
          } else {
            navigate('/m/chat', { state: { viewMode: 'phones' } });
          }
        }}
        onNavigateToTicket={() => {
          if (location.pathname === '/m/chat') {
            window.dispatchEvent(new CustomEvent('navigate:view-mode', { detail: { mode: 'tickets' } }));
          } else {
            navigate('/m/chat', { state: { viewMode: 'tickets' } });
          }
        }}
      />
    </MobileNavProvider>
  );
};

export default AppShell;
