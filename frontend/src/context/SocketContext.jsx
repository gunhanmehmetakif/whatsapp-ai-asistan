import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { useAuth } from './AuthContext';
import { BASE_API_URL } from '../config/api';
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

    const token = tokenStorage.get();

    const newSocket = io(BASE_API_URL, {
      auth: { token },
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

    // Token süresi dolmuş → refresh token ile yenile, socket'i yeniden bağla
    newSocket.on('connect_error', async (error) => {
      setConnected(false);
      if (error.message?.includes('Authentication')) {
        const refreshToken = tokenStorage.getRefresh();
        if (!refreshToken) {
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
          return;
        }
        try {
          const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
          const response = await axios.post(`${API_URL}/auth/refresh-token`, { refreshToken });
          const { token: newToken, refreshToken: newRefreshToken, user: userData } = response.data;
          tokenStorage.set(newToken);
          tokenStorage.setRefresh(newRefreshToken);
          if (userData) tokenStorage.setUser(userData);
          // Yeni token ile socket'i yeniden bağla
          newSocket.auth.token = newToken;
          newSocket.connect();
        } catch {
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
        }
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
