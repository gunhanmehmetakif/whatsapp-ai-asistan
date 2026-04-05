import axios from 'axios';
import { tokenStorage } from '../utils/tokenStorage';

// Environment-based API URL
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

// Base URL without /api suffix (Socket.IO ve doğrudan dosya erişimi için)
export const BASE_API_URL = import.meta.env.VITE_API_URL?.replace(/\/api$/, '') || 'http://localhost:3000';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Oturum sonlandırma (idempotent) ──────────────────────────────────
let sessionTerminated = false;

function handleAuthFailure() {
  if (sessionTerminated) return;
  console.warn('[auth] handleAuthFailure: oturum sonlandırılıyor');
  sessionTerminated = true;
  tokenStorage.clear();
  window.dispatchEvent(new CustomEvent('auth:session-expired'));
}

function resetSessionFlag() {
  sessionTerminated = false;
}

export { resetSessionFlag };

// ─── Request interceptor — Token ekleme ───────────────────────────────
api.interceptors.request.use(
  (config) => {
    if (config.url?.includes('/auth/login')) {
      return config;
    }

    const token = tokenStorage.get();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response interceptor — 401 → oturum sonlandır ───────────────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = error.config?.url || '';
      // Login endpoint'inde oturum sonlandırma yapma
      if (!url.includes('/auth/login')) {
        handleAuthFailure();
      }
    }
    return Promise.reject(error);
  }
);

export default api;
