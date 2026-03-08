import axios from 'axios';
import { tokenStorage } from '../utils/tokenStorage';

// Environment-based API URL
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

// Base URL without /api suffix (Socket.IO ve doğrudan dosya erişimi için)
// Sadece sondaki /api'yi kaldır — subdomain'deki /api'yi silmesin
export const BASE_API_URL = import.meta.env.VITE_API_URL?.replace(/\/api$/, '') || 'http://localhost:3000';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── JWT Decode (harici paket gerektirmez) ────────────────────────────
function decodeJwt(token) {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

// ─── Proaktif Token Yenileme ──────────────────────────────────────────
let proactiveRefreshTimer = null;

function cancelProactiveRefresh() {
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
}

/**
 * Access token süresi dolmadan 2 dakika önce sessizce yenile.
 * Kullanıcı asla 401 görmez.
 */
function scheduleProactiveRefresh(token) {
  cancelProactiveRefresh();
  const decoded = decodeJwt(token);
  if (!decoded || !decoded.exp) return;

  const expiresInMs = decoded.exp * 1000 - Date.now();
  const refreshInMs = expiresInMs - 2 * 60 * 1000; // 2 dk önce

  if (refreshInMs <= 0) return; // Zaten çok geç, reactive refresh devreye girer

  proactiveRefreshTimer = setTimeout(async () => {
    const refreshToken = tokenStorage.getRefresh();
    if (!refreshToken) return;

    try {
      const response = await axios.post(`${API_URL}/auth/refresh-token`, { refreshToken });
      const { token: newToken, refreshToken: newRefreshToken, user } = response.data;

      tokenStorage.set(newToken);
      tokenStorage.setRefresh(newRefreshToken);
      if (user) tokenStorage.setUser(user);

      // Socket.IO'ya yeni token'ı bildir
      window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: { token: newToken } }));

      // Bir sonraki proaktif yenilemeyi planla
      scheduleProactiveRefresh(newToken);
    } catch {
      // Proaktif yenileme başarısız → reaktif (interceptor) devreye girecek
    }
  }, refreshInMs);
}

export { scheduleProactiveRefresh, cancelProactiveRefresh };

// ─── Request interceptor — Token ekleme ────────────────────────────────
api.interceptors.request.use(
  (config) => {
    const token = tokenStorage.get();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// ─── Response interceptor — 401'de otomatik refresh ────────────────────
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // 401 ve henüz retry edilmemişse → refresh token dene
    if (error.response?.status === 401 && !originalRequest._retry) {
      // refresh-token ve login endpoint'leri için refresh deneme
      if (originalRequest.url?.includes('/auth/refresh-token') || 
          originalRequest.url?.includes('/auth/login')) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        // Başka bir refresh isteği zaten devam ediyor, kuyruğa ekle
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = tokenStorage.getRefresh();
      if (!refreshToken) {
        isRefreshing = false;
        processQueue(error);
        return Promise.reject(error);
      }

      try {
        const response = await axios.post(`${API_URL}/auth/refresh-token`, {
          refreshToken,
        });

        const { token: newToken, refreshToken: newRefreshToken, user } = response.data;

        // Yeni tokenları kaydet
        tokenStorage.set(newToken);
        tokenStorage.setRefresh(newRefreshToken);
        if (user) {
          tokenStorage.setUser(user);
        }

        // Bekleyen istekleri yeni token ile tekrar gönder
        processQueue(null, newToken);
        isRefreshing = false;

        // Socket.IO'ya yeni token'ı bildir
        window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: { token: newToken } }));

        // Proaktif yenilemeyi yeniden planla
        scheduleProactiveRefresh(newToken);

        // Orijinal isteği yeni token ile tekrar gönder
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError);
        isRefreshing = false;

        // Refresh token da geçersiz → oturumu temizle
        tokenStorage.clear();
        cancelProactiveRefresh();

        // AuthContext'in oturumu kapatmasını tetikle (custom event)
        window.dispatchEvent(new CustomEvent('auth:session-expired'));

        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
      } catch (refreshError) {
        processQueue(refreshError);
        isRefreshing = false;

        // Refresh token da geçersiz → oturumu temizle
        tokenStorage.clear();

        // AuthContext'in oturumu kapatmasını tetikle (custom event)
        window.dispatchEvent(new CustomEvent('auth:session-expired'));

        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
