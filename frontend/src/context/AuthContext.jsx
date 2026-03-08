import { createContext, useState, useContext, useEffect, useCallback } from 'react';
import api, { scheduleProactiveRefresh, cancelProactiveRefresh } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Oturumu tamamen temizle
  const clearSession = useCallback(() => {
    tokenStorage.clear();
    cancelProactiveRefresh();
    setUser(null);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      // IndexedDB'den localStorage'a restore et (mobilde LS temizlenmiş olabilir)
      await tokenStorage.restore();

      const storedUser = tokenStorage.getUser();
      const token = tokenStorage.get();
      const refreshToken = tokenStorage.getRefresh();
    
      if (storedUser && token) {
        // Önce localStorage'dan yükle (hızlı render)
        try {
          setUser(JSON.parse(storedUser));
        } catch {
          // JSON parse hatası
        }

        // Sonra backend'den taze veri çek
        try {
          const res = await api.get('/auth/me');
          tokenStorage.setUser(res.data);
          setUser(res.data);
          // Proaktif token yenilemeyi başlat
          scheduleProactiveRefresh(token);
        } catch (err) {
          // 401 alırsa interceptor otomatik refresh deneyecek
          // Refresh da başarısızsa session-expired event'i tetiklenir
          if (err.response && (err.response.status === 401 || err.response.status === 403)) {
            // interceptor zaten temizlemiş olabilir, bir kez daha kontrol
            if (!tokenStorage.get()) {
              clearSession();
            }
          }
        } finally {
          setLoading(false);
        }
      } else if (refreshToken) {
        // Access token yok ama refresh token var → yenilemeyi dene
        try {
          const res = await api.post('/auth/refresh-token', { refreshToken });
          const { token: newToken, refreshToken: newRefresh, user: userData } = res.data;
          tokenStorage.set(newToken);
          tokenStorage.setRefresh(newRefresh);
          tokenStorage.setUser(userData);
          setUser(userData);
          scheduleProactiveRefresh(newToken);
        } catch {
          clearSession();
        } finally {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };

    initAuth();

    // api.js interceptor'dan gelen oturum süresi doldu event'i
    const handleSessionExpired = () => {
      clearSession();
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => window.removeEventListener('auth:session-expired', handleSessionExpired);
  }, [clearSession]);

  const login = async (userNumber, password) => {
    const response = await api.post('/auth/login', { userNumber, password });
    const { token, refreshToken, user: userData } = response.data;
    
    tokenStorage.set(token);
    tokenStorage.setRefresh(refreshToken);
    tokenStorage.setUser(userData);
    setUser(userData);
    scheduleProactiveRefresh(token);
    
    return userData;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const response = await api.post('/auth/change-password', { 
      currentPassword, 
      newPassword 
    });
    
    const { token, refreshToken, user: userData } = response.data;
    
    if (token && userData) {
      tokenStorage.set(token);
      if (refreshToken) tokenStorage.setRefresh(refreshToken);
      tokenStorage.setUser(userData);
      setUser(userData);
    }
    
    return response.data;
  };

  const logout = async () => {
    // Backend'de refresh token'ı iptal et
    try {
      const refreshToken = tokenStorage.getRefresh();
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // Çıkış hatası olsa bile devam et
    }
    clearSession();
  };

  const value = {
    user,
    setUser,
    login,
    changePassword,
    logout,
    loading,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'admin',
    isFirstLogin: user?.isFirstLogin === true,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
