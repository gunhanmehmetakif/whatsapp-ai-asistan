import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BASE_API_URL, performRefresh } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const { user, logout } = useAuth();
  const socketRef = useRef(null);

  useEffect(() => {
    if (!user) {
      // Kullanıcı çıkış yaptıysa socket'i kapat
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
        setSocket(null);
        setConnected(false);
      }
      return;
    }

    // Socket.IO v4 auth callback: her (re)connection denemesinde çağrılır.
    // Bu sayede token reconnect sırasında fresh olur, closure'a takılmaz.
    // Stale token ile bağlanma imkansız — backend doğrulaması her zaman
    // güncel token'la yapılır.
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
    });

    newSocket.on('disconnect', () => {
      setConnected(false);
    });

    // Token süresi dolmuş → merkezi performRefresh kullan (tek dedup havuzu)
    newSocket.on('connect_error', async (error) => {
      setConnected(false);
      if (error.message?.includes('Authentication')) {
        // Kendi refresh'imizi yapmıyoruz — api.js'teki performRefresh hem dedup'lı
        // hem de backend grace cache'ine uyumlu. Yarış durumu yok.
        const newToken = await performRefresh();
        if (!newToken) {
          // performRefresh null dönerse handleAuthFailure çoktan tetiklendi,
          // session-expired event yayınlandı. Burada ek bir şey yapmıyoruz.
          return;
        }
        // Auth callback reconnect'te otomatik fresh token okur — manuel set gereksiz.
        newSocket.connect();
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

    // Proaktif token yenilemesinde socket'e yeni token'ı bildir
    const handleTokenRefreshed = (e) => {
      const { token: newToken } = e.detail || {};
      if (!newToken || !socketRef.current) return;
      socketRef.current.emit('auth:reauth', { token: newToken });
    };
    window.addEventListener('auth:token-refreshed', handleTokenRefreshed);

    return () => {
      newSocket.close();
      socketRef.current = null;
      window.removeEventListener('auth:token-refreshed', handleTokenRefreshed);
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
