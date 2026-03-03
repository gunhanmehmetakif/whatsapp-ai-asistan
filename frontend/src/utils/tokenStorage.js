/**
 * tokenStorage — Dayanıklı Token Saklama Modülü
 * 
 * localStorage + IndexedDB fallback ile token saklama.
 * Mobil PWA'larda localStorage temizlenebileceği için
 * IndexedDB'ye de yedek olarak yazılır.
 * 
 * Kullanım:
 *   tokenStorage.set('access_token_value')
 *   tokenStorage.get() → 'access_token_value'
 *   tokenStorage.setRefresh('refresh_token_value')
 *   tokenStorage.getRefresh() → 'refresh_token_value'
 *   tokenStorage.clear() → her iki token'ı siler
 */

const DB_NAME = 'sohbet_auth';
const STORE_NAME = 'tokens';
const DB_VERSION = 1;

// ─── IndexedDB helpers ──────────────────────────────────────────────────

function openDB() {
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } catch {
      reject(new Error('IndexedDB not available'));
    }
  });
}

async function idbSet(key, value) {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    await new Promise((res, rej) => {
      tx.oncomplete = res;
      tx.onerror = rej;
    });
  } catch {
    // IndexedDB yazma başarısız — sessizce devam et
  }
}

async function idbGet(key) {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(key);
    return new Promise((resolve) => {
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(key) {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
  } catch {
    // sessiz
  }
}

// ─── Senkron localStorage + asenkron IndexedDB yedekleme ─────────────

export const tokenStorage = {
  // ── Access Token ──
  set(token) {
    try { localStorage.setItem('token', token); } catch { /* */ }
    idbSet('token', token); // fire-and-forget
  },

  get() {
    try {
      return localStorage.getItem('token');
    } catch {
      return null;
    }
  },

  /** localStorage boşsa IndexedDB'den restore et (uygulama başlangıcında çağrılır) */
  async restore() {
    const lsToken = this.get();
    const lsRefresh = this.getRefresh();
    const lsUser = this.getUser();

    let restored = false;

    if (!lsToken) {
      const idbToken = await idbGet('token');
      if (idbToken) {
        try { localStorage.setItem('token', idbToken); } catch { /* */ }
        restored = true;
      }
    }

    if (!lsRefresh) {
      const idbRefresh = await idbGet('refreshToken');
      if (idbRefresh) {
        try { localStorage.setItem('refreshToken', idbRefresh); } catch { /* */ }
        restored = true;
      }
    }

    if (!lsUser) {
      const idbUser = await idbGet('user');
      if (idbUser) {
        try { localStorage.setItem('user', idbUser); } catch { /* */ }
        restored = true;
      }
    }

    return restored;
  },

  // ── Refresh Token ──
  setRefresh(token) {
    try { localStorage.setItem('refreshToken', token); } catch { /* */ }
    idbSet('refreshToken', token);
  },

  getRefresh() {
    try {
      return localStorage.getItem('refreshToken');
    } catch {
      return null;
    }
  },

  // ── User (JSON string) ──
  setUser(userJson) {
    const str = typeof userJson === 'string' ? userJson : JSON.stringify(userJson);
    try { localStorage.setItem('user', str); } catch { /* */ }
    idbSet('user', str);
  },

  getUser() {
    try {
      return localStorage.getItem('user');
    } catch {
      return null;
    }
  },

  // ── Temizlik ──
  clear() {
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
    } catch { /* */ }
    idbDelete('token');
    idbDelete('refreshToken');
    idbDelete('user');
  },
};

export default tokenStorage;
