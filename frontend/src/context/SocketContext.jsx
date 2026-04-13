import { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BASE_API_URL } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';
import api from '../config/api';
import * as bc from '../services/broadcastChannel';

const SocketContext = createContext(null);

// Module-level: route geçişlerinde socket bağlantısını korur
let sharedSocket = null;
let sharedSocketUserId = null;
let notificationCountsFetched = false;
let phoneNumbersFetched = false;
let notificationsFetched = false;

const MAX_NOTIFICATIONS = 50;

// Geçiş dönemi: eski localStorage bildirimleri DB'ye aktarılana kadar okunur, sonra silinir
function drainLegacyNotifications() {
  try {
    const raw = localStorage.getItem('app_notifications');
    if (!raw) return [];
    const list = JSON.parse(raw);
    localStorage.removeItem('app_notifications');
    return list;
  } catch { return []; }
}

function makeNotification(type, title, body, meta = {}) {
  return {
    id: crypto.randomUUID(),
    type,
    title,
    body,
    read: false,
    createdAt: new Date().toISOString(),
    ...meta,
  };
}

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [notificationCounts, setNotificationCounts] = useState({ chat: 0, queue: 0, open_tickets: 0 });
  const [notifications, setNotifications] = useState([]);
  const [phoneNumbers, setPhoneNumbers] = useState([]);
  const { user, logout } = useAuth();
  const socketRef = useRef(null);
  const authRetryRef = useRef(0);

  // ─── Bildirim yönetimi (DB-backed, Faz 4) ───────────────────────────────────

  // Eski API (UserDashboard ve diğer bileşenler hâlâ çağırıyor — geçiş shim)
  const addNotification = useCallback((notification) => {
    setNotifications(prev => {
      if (prev.some(n => n.id === notification.id)) return prev;
      return [notification, ...prev].slice(0, MAX_NOTIFICATIONS);
    });
  }, []);

  const markRead = useCallback((id) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    // Sadece DB'deki bildirimleri API'ye gönder (local UUID'ler bigint cast başarısız olur)
    const isDbId = typeof id === 'number' || /^\d+$/.test(String(id));
    if (isDbId) {
      api.post('/notifications/read', { ids: [id] }).catch(() => {});
    }
    // Faz 9: diğer sekmelere bildir
    bc.broadcast('read', { ids: [id] });
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    api.post('/notifications/read-all').catch(() => {});
    bc.broadcast('read-all', {});
  }, []);

  const clearNotification = useCallback((id) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
    api.post(`/notifications/${id}/dismiss`).catch(() => {});
    bc.broadcast('dismiss', { id });
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
    api.post('/notifications/dismiss-all').catch(() => {});
    bc.broadcast('dismiss-all', {});
  }, []);

  const unreadCount = notifications.filter(n => !n.read).length;

  useEffect(() => {
    if (!user) {
      // Kullanıcı çıkış yaptıysa socket + BroadcastChannel kapat
      if (sharedSocket) {
        sharedSocket.close();
        sharedSocket = null;
        sharedSocketUserId = null;
        notificationCountsFetched = false;
        phoneNumbersFetched = false;
      }
      if (socketRef.current) {
        socketRef.current = null;
        setSocket(null);
        setConnected(false);
      }
      authRetryRef.current = 0;
      setNotificationCounts({ chat: 0, queue: 0, open_tickets: 0 });
      setPhoneNumbers([]);
      setNotifications([]);
      notificationsFetched = false;
      bc.close();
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

    // Telefon hatlarını çek (bağlantı durumu için global banner)
    if (!phoneNumbersFetched) {
      phoneNumbersFetched = true;
      api.get('/messages/phone-numbers')
        .then(res => setPhoneNumbers(res.data?.data || res.data || []))
        .catch(() => {});
    }

    // DB bildirimlerini çek — localStorage bağımlılığını kaldır (Faz 4)
    if (!notificationsFetched) {
      notificationsFetched = true;
      // Önce eski localStorage'ı boşalt (geçiş)
      const legacy = drainLegacyNotifications();
      api.get('/notifications?limit=50')
        .then(res => {
          const dbList = res.data || [];
          // Legacy bildirimleri DB listesinde olmayanlar ekle (geçici, sonra kaybolur)
          const legacyNew = legacy.filter(l => !dbList.some(d => d.id === l.id));
          setNotifications([...dbList, ...legacyNew].slice(0, MAX_NOTIFICATIONS));
        })
        .catch(() => {
          // DB erişimi yoksa legacy listesiyle devam et
          if (legacy.length > 0) setNotifications(legacy.slice(0, MAX_NOTIFICATIONS));
        });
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
      // Bağlandığında odak durumunu bildir (Faz 6 — cross-tab koordinasyon)
      newSocket.emit('device:focus', { focused: !document.hidden, viewingSession: null });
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

    // Yeni DB bildirimi geldi (Faz 4 — NotificationService'den)
    newSocket.on('notification:new', (notif) => {
      setNotifications(prev => {
        if (prev.some(n => n.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, MAX_NOTIFICATIONS);
      });
    });

    // Hat bağlantı durumu güncellemesi (global banner için)
    newSocket.on('phone_connection_update', (data) => {
      const { phone_number_id, connection_status, connection_status_reason, connection_status_at } = data;
      setPhoneNumbers(prev => {
        if (!prev.some(p => p.id === phone_number_id)) return prev;
        return prev.map(p =>
          p.id === phone_number_id
            ? { ...p, connection_status, connection_status_reason, connection_status_at }
            : p
        );
      });
    });

    setSocket(newSocket);

    // Cleanup: sadece component unmount'ta socket'i KAPATMA
    // Socket module-level'da yaşıyor, sadece ref'i temizle
    return () => {
      socketRef.current = null;
    };
  }, [user]);

  // Faz 9: Diğer sekmelerden gelen read/dismiss eventlerini dinle
  useEffect(() => {
    bc.on('read', ({ ids }) => {
      if (!ids?.length) return;
      setNotifications(prev => prev.map(n => ids.includes(n.id) ? { ...n, read: true } : n));
    });
    bc.on('read-all', () => {
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    });
    bc.on('dismiss', ({ id }) => {
      if (!id) return;
      setNotifications(prev => prev.filter(n => n.id !== id));
    });
    bc.on('dismiss-all', () => {
      setNotifications([]);
    });
    return () => {
      bc.off('read');
      bc.off('read-all');
      bc.off('dismiss');
      bc.off('dismiss-all');
    };
  }, []);

  // Faz 6: Window odak değiştiğinde backend'e bildir (cross-tab ses/masaüstü koordinasyonu)
  useEffect(() => {
    if (!socket) return;
    const onVisibilityChange = () => {
      socket.emit('device:focus', { focused: !document.hidden, viewingSession: null });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [socket]);

  // Manuel bildirim sayacı yenileme (sayfa geçişlerinde kullanılabilir)
  const refreshNotificationCounts = useCallback(() => {
    if (!user) return;
    api.get('/notifications/counts')
      .then(res => setNotificationCounts(res.data))
      .catch(() => {});
  }, [user]);

  // Hat bağlantı sorunu olan telefonlar (global banner için)
  const disconnectedPhones = phoneNumbers.filter(
    p => p.connection_type === 'evolution_qr' &&
         p.connection_status !== 'open' &&
         p.connection_status !== 'connecting' &&
         p.connection_status !== 'unknown'
  );

  const value = {
    socket,
    connected,
    notificationCounts,
    setNotificationCounts,
    refreshNotificationCounts,
    // Telefon hatları
    phoneNumbers,
    disconnectedPhones,
    // Uygulama bildirimleri
    notifications,
    unreadCount,
    addNotification,
    markRead,
    markAllRead,
    clearNotification,
    clearAll,
    makeNotification,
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
