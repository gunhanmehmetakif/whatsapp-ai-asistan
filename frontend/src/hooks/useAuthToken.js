import { useEffect, useState } from 'react';
import { tokenStorage } from '../utils/tokenStorage';

/**
 * Reactive token hook — component'ler bu hook'la access token'a erişir.
 *
 * - İlk render'da localStorage'dan okur
 * - auth:token-refreshed event'ine subscribe olur, yeni token gelince re-render tetikler
 * - auth:session-expired event'inde token'ı null yapar
 * - storage event'i ile cross-tab sync: bir sekme refresh ederse diğeri de anında güncellenir
 *
 * Component'ler asla snapshot almaz — hook her zaman güncel token'ı döner.
 *
 * Kullanım:
 *   const token = useAuthToken();
 */
export function useAuthToken() {
  const [token, setToken] = useState(() => tokenStorage.get());

  useEffect(() => {
    const handleRefresh = (e) => {
      const newToken = e.detail?.token || tokenStorage.get();
      setToken(newToken);
    };

    const handleExpired = () => {
      setToken(null);
    };

    // Cross-tab sync: başka sekme localStorage'ı güncellerse biz de güncelleriz
    const handleStorage = (e) => {
      if (e.key === 'token') {
        setToken(e.newValue);
      }
    };

    window.addEventListener('auth:token-refreshed', handleRefresh);
    window.addEventListener('auth:session-expired', handleExpired);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('auth:token-refreshed', handleRefresh);
      window.removeEventListener('auth:session-expired', handleExpired);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  return token;
}

export default useAuthToken;
