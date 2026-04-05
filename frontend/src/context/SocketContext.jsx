import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BASE_API_URL } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const { user, logout } = useAuth();
  const socketRef = useRef(null);
  const authRetryRef = useRef(0);

  useEffect(() => {
    if (!user) {
      // Kullanıcı çıkış yaptıysa socket'i kapat
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
        setSocket(null);
        setConnected(false);
      }
      authRetryRef.current = 0;
      return;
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

    setSocket(newSocket);

    return () => {
      newSocket.close();
      socketRef.current = null;
    };
  }, [user]);

  const value = {
    socket,
    connected,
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
