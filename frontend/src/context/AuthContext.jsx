import { createContext, useState, useContext, useEffect, useCallback } from 'react';
import api, { scheduleProactiveRefresh, cancelProactiveRefresh, performRefresh, resetSessionFlag } from '../config/api';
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
    cancelProactiveRefresh();
    setUser(null);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      // Önce senkron localStorage kontrolü (anında, IndexedDB beklemeye gerek yok)
      const token = tokenStorage.get();
      const refreshToken = tokenStorage.getRefresh();
      const storedUser = tokenStorage.getUser();

      // Hiçbir token yoksa → giriş yapılmamış, direkt login göster
      if (!token && !refreshToken && !storedUser) {
        setLoading(false);
        return;
      }

      // Token var → IndexedDB'den restore et (mobil PWA'da LS temizlenmiş olabilir)
      await tokenStorage.restore();

      // Restore sonrası tekrar oku (IndexedDB'den geri gelmiş olabilir)
      const restoredToken = tokenStorage.get();
      const restoredRefresh = tokenStorage.getRefresh();
      const restoredUser = tokenStorage.getUser();
    
      if (restoredUser && restoredToken) {
        // Önce localStorage'dan yükle (hızlı render)
        try {
          setUser(JSON.parse(restoredUser));
        } catch {
          // JSON parse hatası
        }

        // Sonra backend'den taze veri çek
        try {
          const res = await api.get('/auth/me');
          tokenStorage.setUser(res.data);
          setUser(res.data);
          // Proaktif token yenilemeyi başlat
          scheduleProactiveRefresh(restoredToken);
        } catch (err) {
          // 401/403: interceptor refresh denedi, başarısızsa buraya düşer
          // Her iki durumda da token geçersiz → oturumu temizle
          if (err.response?.status === 401 || err.response?.status === 403) {
            clearSession();
          }
        } finally {
          setLoading(false);
        }
      } else if (restoredRefresh) {
        // Access token yok ama refresh token var → merkezi refresh pipeline kullan.
        // performRefresh hem storage'a yazar, hem scheduleProactiveRefresh çağırır,
        // hem hata durumunda handleAuthFailure'ı tetikler.
        const newToken = await performRefresh();
        if (newToken) {
          const freshUser = tokenStorage.getUser();
          if (freshUser) {
            try {
              setUser(JSON.parse(freshUser));
            } catch {
              clearSession();
            }
          }
        }
        // performRefresh null dönerse handleAuthFailure auth:session-expired yayınladı,
        // listener clearSession'ı çağıracak (aşağıda attach ediliyor).
        setLoading(false);
      } else {
        setLoading(false);
      }
    };

    initAuth();

    // api.js interceptor'dan gelen oturum süresi doldu event'i.
    // Önce toast göster (1.5sn), sonra session temizlensin → ProtectedRoute redirect.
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
    // Önceki oturumun termination kilidini aç (aksi halde handleAuthFailure
    // tekrar tetiklenmez ve yeni oturumda sorun çıkar)
    resetSessionFlag();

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
