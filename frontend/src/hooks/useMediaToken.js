import { useEffect, useState, useRef, useCallback } from 'react';
import api from '../config/api';
import { tokenStorage } from '../utils/tokenStorage';

const REFRESH_INTERVAL = 4 * 60 * 1000; // 4 dakika (token ömrü 5 dk)

// Module-level cache: tüm hook instance'ları arasında paylaşım (tek fetch)
let cachedToken = null;
let fetchPromise = null;

/**
 * Dosya URL'leri için kısa ömürlü (5dk) media token yönetimi.
 *
 * Ana 7 günlük token URL'de taşınmamalı (log/Referer sızıntısı).
 * Bu hook backend'den purpose='media' JWT alır, 4 dakikada bir yeniler.
 *
 * Kullanım:
 *   const mediaToken = useMediaToken();
 *   src={`/api/messages/file/${id}?token=${mediaToken}`}
 */
export function useMediaToken() {
  const [mediaToken, setMediaToken] = useState(cachedToken);
  const intervalRef = useRef(null);

  const fetchMediaToken = useCallback(async () => {
    // Ana token yoksa fetch yapma
    if (!tokenStorage.get()) {
      cachedToken = null;
      setMediaToken(null);
      return null;
    }

    // Dedup: zaten bir fetch devam ediyorsa onu bekle
    if (fetchPromise) {
      try {
        const token = await fetchPromise;
        setMediaToken(token);
        return token;
      } catch {
        return null;
      }
    }

    fetchPromise = api.get('/auth/media-token')
      .then(res => {
        cachedToken = res.data.token;
        fetchPromise = null;
        setMediaToken(cachedToken);
        return cachedToken;
      })
      .catch(() => {
        fetchPromise = null;
        cachedToken = null;
        return null;
      });

    return fetchPromise;
  }, []);

  useEffect(() => {
    fetchMediaToken();

    intervalRef.current = setInterval(fetchMediaToken, REFRESH_INTERVAL);

    const handleExpired = () => {
      cachedToken = null;
      fetchPromise = null;
      setMediaToken(null);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };

    window.addEventListener('auth:session-expired', handleExpired);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      window.removeEventListener('auth:session-expired', handleExpired);
    };
  }, [fetchMediaToken]);

  return mediaToken;
}
