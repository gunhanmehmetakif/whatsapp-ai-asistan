import { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BASE_API_URL } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';
import api from '../config/api';
import * as bc from '../services/broadcastChannel';

const SocketContext = createContext(null);

const MAX_NOTIFICATIONS = 50;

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
  const { user } = useAuth();
  const socketRef = useRef(null);
  const authRetryRef = useRef(0);

  // ─── Bildirim yönetimi (DB-backed) ──────────────────────────────────────

  const addNotification = useCallback((notification) => {
    setNotifications(prev => {
      if (prev.some(n => n.id === notification.id)) return prev;
      return [notification, ...prev].slice(0, MAX_NOTIFICATIONS);
    });
  }, []);

  const markRead = useCallback((id) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    const isDbId = typeof id === 'number' || /^\d+$/.test(String(id));
    if (isDbId) {
      api.post('/notifications/read', { ids: [id] }).catch(() => {});
    }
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

  // ─── Socket bağlantısı ─────────────────────────────────────────────────
  // SocketProvider artık TEK SEFER mount oluyor (AuthLayout içinde).
  // Sayfa geçişlerinde unmount/remount OLMAZ → state korunur.

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
        setSocket(null);
        setConnected(false);
      }
      authRetryRef.current = 0;
      setNotificationCounts({ chat: 0, queue: 0, open_tickets: 0 });
      setPhoneNumbers([]);
      setNotifications([]);
      bc.close();
      return;
    }

    // İlk yüklemede HTTP ile verileri çek
    api.get('/notifications/counts')
      .then(res => setNotificationCounts(res.data))
      .catch(() => {});

    api.get('/messages/phone-numbers')
      .then(res => setPhoneNumbers(res.data?.data || res.data || []))
      .catch(() => {});

    api.get('/notifications?limit=50')
      .then(res => setNotifications((res.data || []).slice(0, MAX_NOTIFICATIONS)))
      .catch(() => {});

    // Socket.IO bağlantısı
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

    socketRef.current = newSocket;

    newSocket.on('connect', () => {
      setConnected(true);
      authRetryRef.current = 0;
      newSocket.emit('device:focus', { focused: !document.hidden, viewingSession: null });
      // Bağlantı (yeniden) kurulunca hat durumlarını DB'den senkronize et;
      // socket kopukken olan durum değişikliklerinin ekrana yansıması için gerekli.
      api.get('/messages/phone-numbers')
        .then(res => setPhoneNumbers(res.data?.data || res.data || []))
        .catch(() => {});
    });

    newSocket.on('disconnect', () => {
      setConnected(false);
    });

    newSocket.on('connect_error', (error) => {
      setConnected(false);
      if (error.message?.includes('Authentication')) {
        authRetryRef.current += 1;
        if (authRetryRef.current >= 3) {
          authRetryRef.current = 0;
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
        }
      }
    });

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

    // Yeni DB bildirimi geldi
    newSocket.on('notification:new', (notif) => {
      setNotifications(prev => {
        if (prev.some(n => n.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, MAX_NOTIFICATIONS);
      });
    });

    // Hat bağlantı durumu güncellemesi
    newSocket.on('phone_connection_update', (data) => {
      const { phone_number_id, connection_status, connection_status_reason, connection_status_at } = data;
      const id = Number(phone_number_id); // tip güvenliği: socket üzerinden string gelebilir
      setPhoneNumbers(prev => {
        if (!prev.some(p => p.id === id)) return prev;
        return prev.map(p =>
          p.id === id
            ? { ...p, connection_status, connection_status_reason, connection_status_at }
            : p
        );
      });
    });

    setSocket(newSocket);

    // Cleanup: user değişirse (logout) socket'i kapat
    return () => {
      newSocket.close();
      socketRef.current = null;
    };
  }, [user]);

  // Diğer sekmelerden gelen read/dismiss eventlerini dinle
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

  // Window odak değiştiğinde backend'e bildir (cross-tab koordinasyon)
  useEffect(() => {
    if (!socket) return;
    const onVisibilityChange = () => {
      socket.emit('device:focus', { focused: !document.hidden, viewingSession: null });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [socket]);

  // Manuel bildirim sayacı yenileme
  const refreshNotificationCounts = useCallback(() => {
    if (!user) return;
    api.get('/notifications/counts')
      .then(res => setNotificationCounts(res.data))
      .catch(() => {});
  }, [user]);

  // Hat bağlantı sorunu olan telefonlar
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
    phoneNumbers,
    disconnectedPhones,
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
