import { useEffect } from 'react';
import { useSocket } from '../context/SocketContext';

const BASE_TITLE = 'AI Asistan';

/**
 * useTitleBadge — Tarayıcı sekme başlığını okunmamış sayısıyla günceller.
 * "(N) AI Asistan" formatı — N = chat rozeti toplamı (mesaj + açık talep).
 * AppShell içinde bir kez çağrılır.
 */
export function useTitleBadge() {
  const { notificationCounts } = useSocket();
  const total = notificationCounts?.chat ?? 0;

  useEffect(() => {
    document.title = total > 0 ? `(${total}) ${BASE_TITLE}` : BASE_TITLE;
    return () => { document.title = BASE_TITLE; };
  }, [total]);
}
