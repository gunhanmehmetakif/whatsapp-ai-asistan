import { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BASE_API_URL } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';
import api from '../config/api';

const SocketContext = createContext(null);

// Module-level: route geçişlerinde socket bağlantısını korur
let sharedSocket = null;
let sharedSocketUserId = null;
let notificationCountsFetched = false;

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [notificationCounts, setNotificationCounts] = useState({ chat: 0, queue: 0, open_tickets: 0 });
  const { user, logout } = useAuth();
  const socketRef = useRef(null);
  const authRetryRef = useRef(0);

  useEffect(() => {
    if (!user) {
      // Kullanıcı çıkış yaptıysa socket'i kapat
      if (sharedSocket) {
        sharedSocket.close();
        sharedSocket = null;
        sharedSocketUserId = null;
        notificationCountsFetched = false;
      }
      if (socketRef.current) {
        socketRef.current = null;
        setSocket(null);
        setConnected(false);
      }
      authRetryRef.current = 0;
      setNotificationCounts({ chat: 0, queue: 0, open_tickets: 0 });
      return;
    }

    // Aynı kullanıcı için mevcut socket varsa tekrar bağlanma
    if (sharedSocket && sharedSocketUserId === user.id && sharedSocket.connected) {
      socketRef.current = sharedSocket;
      setSocket(sharedSocket);
      setConnected(true);
      return;
    }

    // Eski socket varsa kapat (farklı kullanıcı)
    if (sharedSocket && sharedSocketUserId !== user.id) {
      sharedSocket.close();
      sharedSocket = null;
      sharedSocketUserId = null;
      notificationCountsFetched = false;
    }

    // İlk yüklemede HTTP ile bildirim sayılarını çek (sadece 1 kez)
    if (!notificationCountsFetched) {
      notificationCountsFetched = true;
      api.get('/notifications/counts')
        .then(res => setNotificationCounts(res.data))
        .catch(() => {}); // Sessizce geç (bağlantı yoksa)
    }

    // Socket.IO v4 auth callback: her (re)connection denemesinde çağrılır.
    const newSocket = io(BASE_API_URL, {
      auth: (cb) => {
        const freshToken = tokenStorage.get();
        cb({ token: freshToken });
      },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    sharedSocket = newSocket;
    sharedSocketUserId = user.id;
    socketRef.current = newSocket;

    newSocket.on('connect', () => {
      setConnected(true);
      authRetryRef.current = 0; // Başarılı bağlantıda sayacı sıfırla
    });

    newSocket.on('disconnect', () => {
      setConnected(false);
    });

    // Auth hatası: 3 ardışık denemeden sonra oturumu sonlandır.
    // Geçici ağ sorunları / backend restart'ları için tolerans tanır.
    newSocket.on('connect_error', (error) => {
      setConnected(false);
      if (error.message?.includes('Authentication')) {
        authRetryRef.current += 1;
        if (authRetryRef.current >= 3) {
          authRetryRef.current = 0;
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
        }
        // Socket.IO otomatik reconnect yapacak (reconnectionAttempts: Infinity)
      }
    });

    // Uzak oturumdan çıkış sinyali (başka cihaz bu oturumu kapattı)
    newSocket.on('session:terminated', (data) => {
      const currentSid = (() => {
        try {
          const t = tokenStorage.get();
          if (!t) return null;
          const payload = t.split('.')[1];
          const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
          return decoded.sid;
        } catch { return null; }
      })();

      if (data.all || (data.sessionId && data.sessionId === currentSid)) {
        window.dispatchEvent(new CustomEvent('auth:session-expired'));
      }
    });

    // Bildirim sayacı güncellemesi (backend'den socket ile gelir)
    newSocket.on('notification:count', (counts) => {
      setNotificationCounts(counts);
    });

    setSocket(newSocket);

    // Cleanup: sadece component unmount'ta socket'i KAPATMA
    // Socket module-level'da yaşıyor, sadece ref'i temizle
    return () => {
      socketRef.current = null;
    };
  }, [user]);

  // Manuel bildirim sayacı yenileme (sayfa geçişlerinde kullanılabilir)
  const refreshNotificationCounts = useCallback(() => {
    if (!user) return;
    api.get('/notifications/counts')
      .then(res => setNotificationCounts(res.data))
      .catch(() => {});
  }, [user]);

  const value = {
    socket,
    connected,
    notificationCounts,
    refreshNotificationCounts,
  };

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return context;
};
