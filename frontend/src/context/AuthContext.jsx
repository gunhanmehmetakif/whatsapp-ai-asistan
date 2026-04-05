import { createContext, useState, useContext, useEffect, useCallback } from 'react';
import api, { resetSessionFlag } from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';
import SessionToast from '../components/SessionToast';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionToast, setSessionToast] = useState(null);

  // Oturumu tamamen temizle
  const clearSession = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      // Önce senkron localStorage kontrolü
      const token = tokenStorage.get();
      const storedUser = tokenStorage.getUser();

      // Token yoksa → giriş yapılmamış
      if (!token && !storedUser) {
        setLoading(false);
        return;
      }

      // IndexedDB'den restore et (mobil PWA'da LS temizlenmiş olabilir)
      await tokenStorage.restore();

      const restoredToken = tokenStorage.get();
      const restoredUser = tokenStorage.getUser();
    
      if (restoredUser && restoredToken) {
        // localStorage'dan yükle (hızlı render)
        try {
          setUser(JSON.parse(restoredUser));
        } catch {
          // JSON parse hatası
        }

        // Backend'den taze veri çek
        try {
          const res = await api.get('/auth/me');
          tokenStorage.setUser(res.data);
          setUser(res.data);
        } catch (err) {
          // 401/403: token geçersiz → oturumu temizle
          if (err.response?.status === 401 || err.response?.status === 403) {
            clearSession();
          }
        } finally {
          setLoading(false);
        }
      } else {
        // Token yok → giriş yapılmamış
        clearSession();
        setLoading(false);
      }
    };

    initAuth();

    // api.js interceptor'dan gelen oturum sona erdi event'i
    let expireTimer = null;
    const handleSessionExpired = () => {
      setSessionToast('Oturumunuz sona erdi. Tekrar giriş yapmanız gerekiyor.');
      expireTimer = setTimeout(() => {
        clearSession();
        setSessionToast(null);
      }, 1500);
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => {
      window.removeEventListener('auth:session-expired', handleSessionExpired);
      if (expireTimer) clearTimeout(expireTimer);
    };
  }, [clearSession]);

  const login = async (userNumber, password) => {
    resetSessionFlag();

    const response = await api.post('/auth/login', { userNumber, password });
    const { token, user: userData } = response.data;

    tokenStorage.set(token);
    tokenStorage.setUser(userData);
    setUser(userData);

    return userData;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const response = await api.post('/auth/change-password', { 
      currentPassword, 
      newPassword 
    });
    
    const { token, user: userData } = response.data;
    
    if (token && userData) {
      tokenStorage.set(token);
      tokenStorage.setUser(userData);
      setUser(userData);
    }
    
    return response.data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Çıkış hatası olsa bile devam et
    }
    clearSession();
  };

  // Modül erişim kontrolü
  const modules = user?.modules || [];
  const hasModule = useCallback((moduleId) => {
    if (user?.role === 'admin') return true;
    return modules.includes(moduleId);
  }, [user?.role, modules]);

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
    modules,
    hasModule,
  };

  return (
    <AuthContext.Provider value={value}>
      {sessionToast && (
        <SessionToast
          message={sessionToast}
          onClose={() => setSessionToast(null)}
        />
      )}
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
