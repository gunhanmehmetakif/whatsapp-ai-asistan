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

// Token ne zaman süresi dolacak? (ms cinsinden. null = token yok/geçersiz)
function getTokenRemainingMs(token) {
  const decoded = decodeJwt(token);
  if (!decoded || !decoded.exp) return null;
  return decoded.exp * 1000 - Date.now();
}

// ─── Merkezi Refresh Pipeline ─────────────────────────────────────────
// Tüm refresh istekleri buradan geçer. Rotating refresh token + concurrent
// request storm yarışlarını engellemek için aynı anda en fazla 1 refresh
// yapılır. Paralel çağrılar aynı promise'a bağlanır.
let proactiveRefreshTimer = null;
let refreshInFlight = null; // Promise<string|null> | null
let sessionTerminated = false; // handleAuthFailure idempotent guard

function cancelProactiveRefresh() {
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
}

/**
 * Refresh token kullanarak yeni access token al.
 * - Aynı anda birden fazla çağrı olursa hepsi tek bir gerçek isteğe birleşir.
 * - Başarısızsa oturum temizlenir ve session-expired event'i fırlatılır.
 * - Başarılıysa yeni token döner ve storage güncellenir.
 */
function performRefresh() {
  // Zaten devam eden refresh varsa onu döndür
  if (refreshInFlight) {
    console.log('[auth] performRefresh: in-flight, reusing promise');
    return refreshInFlight;
  }

  const refreshToken = tokenStorage.getRefresh();
  if (!refreshToken) {
    console.warn('[auth] performRefresh: refresh token yok → handleAuthFailure');
    handleAuthFailure();
    return Promise.resolve(null);
  }

  console.log('[auth] performRefresh: /auth/refresh-token çağrılıyor');
  refreshInFlight = (async () => {
    try {
      const response = await axios.post(
        `${API_URL}/auth/refresh-token`,
        { refreshToken },
        { timeout: 15000 }
      );

      const { token: newToken, refreshToken: newRefreshToken, user } = response.data;

      if (!newToken || !newRefreshToken) {
        throw new Error('Refresh response eksik token alanları içeriyor');
      }

      tokenStorage.set(newToken);
      tokenStorage.setRefresh(newRefreshToken);
      if (user) tokenStorage.setUser(user);

      // Socket.IO'ya yeni token'ı bildir
      window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: { token: newToken } }));

      // Bir sonraki proaktif yenilemeyi planla
      scheduleProactiveRefresh(newToken);

      console.log('[auth] performRefresh: OK, yeni token alındı');
      return newToken;
    } catch (err) {
      // Her refresh başarısızlığı session ölümü demek. Network hatası, timeout,
      // 500, 401 — hepsi session'ı öldürür. Kullanıcıyı yarı-ölü state'te bırakmayız.
      console.warn('[auth] performRefresh FAILED:', err.response?.status, err.response?.data || err.message);
      handleAuthFailure();
      return null;
    } finally {
      // Küçük bir gecikmeyle null'la: hemen ardından gelen request'ler aynı
      // (yeni) token ile gitsin, yeni bir refresh tetiklemesin.
      setTimeout(() => {
        refreshInFlight = null;
      }, 0);
    }
  })();

  return refreshInFlight;
}

function handleAuthFailure() {
  // Idempotent: birden fazla başarısız refresh paralel gelirse tek toast/redirect
  if (sessionTerminated) {
    console.log('[auth] handleAuthFailure: zaten terminated, skip');
    return;
  }
  console.warn('[auth] handleAuthFailure: oturum sonlandırılıyor');
  sessionTerminated = true;
  tokenStorage.clear();
  cancelProactiveRefresh();
  window.dispatchEvent(new CustomEvent('auth:session-expired'));
}

/**
 * Login başarılı olduğunda çağrılır — yeni bir session başlıyor,
 * handleAuthFailure kilidini açıyoruz. Aksi halde önceki oturumun
 * termination flag'i yeni oturumu da etkiler.
 */
function resetSessionFlag() {
  sessionTerminated = false;
}

/**
 * Access token süresi dolmadan 2 dakika önce sessizce yenile.
 * Kullanıcı asla 401 görmez.
 */
function scheduleProactiveRefresh(token) {
  cancelProactiveRefresh();
  const remainingMs = getTokenRemainingMs(token);
  if (remainingMs === null) return;

  const refreshInMs = remainingMs - 2 * 60 * 1000; // 2 dk önce
  if (refreshInMs <= 0) return; // Zaten çok geç; bir sonraki isteğin request interceptor'ı halleder

  proactiveRefreshTimer = setTimeout(() => {
    performRefresh().catch(() => {});
  }, refreshInMs);
}

/**
 * Sekme arka plana gittiğinde setTimeout throttle olur. Sekme tekrar görünür
 * olduğunda token yakın vadede dolacaksa (<2 dk) hemen yenile.
 */
function setupVisibilityRefresh() {
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const token = tokenStorage.get();
    if (!token) return;
    const remainingMs = getTokenRemainingMs(token);
    if (remainingMs !== null && remainingMs < 2 * 60 * 1000) {
      performRefresh().catch(() => {});
    }
  });
}

setupVisibilityRefresh();

export { scheduleProactiveRefresh, cancelProactiveRefresh, performRefresh, resetSessionFlag };

// ─── Request interceptor — Proaktif gating + Token ekleme ─────────────
// Önemli: 401-retry patternine güvenmek yerine, istek atılmadan ÖNCE
// token tazeliğini kontrol ediyoruz. Token süresi dolmuşsa veya 30s'den
// az kaldıysa önce refresh bitsin, sonra istek fresh token ile gitsin.
// Bu, rotating refresh token yarışlarını ve 401 kaskadını kökünden siler.
api.interceptors.request.use(
  async (config) => {
    // Refresh endpoint'inin kendisi için gating yapma — sonsuz döngü olur
    if (config.url?.includes('/auth/refresh-token') || config.url?.includes('/auth/login')) {
      return config;
    }

    let token = tokenStorage.get();
    const remainingMs = token ? getTokenRemainingMs(token) : null;

    // Token yok ama refresh token varsa → önce refresh (auth restore)
    // Token var ama <30s kaldı veya süresi dolmuş → önce refresh
    const needsRefresh =
      (token && (remainingMs === null || remainingMs < 30 * 1000)) ||
      (!token && tokenStorage.getRefresh());

    if (needsRefresh) {
      const newToken = await performRefresh();
      if (newToken) {
        token = newToken;
      } else {
        // Refresh başarısız. Elimizdeki token kesinlikle bayatsa isteği göndermeye
        // çalışmanın anlamı yok — direkt reddet ve oturumu kapat. Aksi halde
        // kullanıcı sonsuza kadar arka planda 401 alır ama login'e atılmaz.
        const currentToken = tokenStorage.get();
        const currentRemaining = currentToken ? getTokenRemainingMs(currentToken) : null;
        const isStale = !currentToken || currentRemaining === null || currentRemaining <= 0;
        if (isStale) {
          handleAuthFailure();
          return Promise.reject(new Error('Oturum süresi doldu'));
        }
        token = currentToken;
      }
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response interceptor — Safety net (yarış durumlarında 401) ──────
// Proaktif gating %99'u halleder. Yine de paralel refresh / clock drift
// gibi kenar durumlar için bir kez daha deneme hakkı bırakıyoruz.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      // Refresh/login endpoint'lerinde retry yapma
      if (
        originalRequest.url?.includes('/auth/refresh-token') ||
        originalRequest.url?.includes('/auth/login')
      ) {
        return Promise.reject(error);
      }

      console.log('[auth] 401 alındı, retry:', originalRequest.url);
      originalRequest._retry = true;

      const newToken = await performRefresh();
      if (!newToken) {
        console.warn('[auth] 401 retry: refresh başarısız, session kapatılıyor');
        handleAuthFailure();
        return Promise.reject(error);
      }

      console.log('[auth] 401 retry: yeni token ile tekrar deneniyor');
      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return api(originalRequest);
    }

    // 401 ama _retry zaten true → ikinci kez 401 aldık, refresh'e rağmen.
    // Bu çok kritik: backend newToken'ı reddetmiş demektir (revoked session? clock drift?)
    if (error.response?.status === 401 && originalRequest?._retry) {
      console.error('[auth] İKİNCİ 401: retry sonrası da reddedildi, session kapatılıyor', originalRequest.url);
      handleAuthFailure();
    }

    return Promise.reject(error);
  }
);

export default api;
