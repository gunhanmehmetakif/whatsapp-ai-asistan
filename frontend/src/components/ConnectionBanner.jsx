import { useState, useEffect, useRef } from 'react';
import { WifiOff, RefreshCw, CheckCircle2, X } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import api from '../config/api';

/**
 * ConnectionBanner — Global hat bağlantı kopma uyarısı.
 *
 * - Herhangi bir Evolution QR hattı bağlı değilse ekranın üstünde kırmızı sabit banner gösterir.
 * - Kapatılamaz (kritik iş sürekliliği).
 * - Tüm hatlar bağlı olunca 5 saniye yeşil "bağlandı" toast'ı gösterir, sonra kaybolur.
 * - "Yeni QR" butonu reconnect API'sini çağırır.
 */
const ConnectionBanner = ({ onNavigateToPhones }) => {
  const { disconnectedPhones } = useSocket();
  const [restoredToast, setRestoredToast] = useState(false);
  const [reconnecting, setReconnecting] = useState({}); // { [phoneId]: bool }
  const prevDisconnectedRef = useRef([]);

  // Hat bağlantısı kopuktan bağlıya geçince "bağlandı" toast'ı göster
  useEffect(() => {
    const prev = prevDisconnectedRef.current;
    const curr = disconnectedPhones;

    if (prev.length > 0 && curr.length === 0) {
      // Hepsi bağlandı
      setRestoredToast(true);
      const t = setTimeout(() => setRestoredToast(false), 5000);
      return () => clearTimeout(t);
    }

    prevDisconnectedRef.current = curr;
  }, [disconnectedPhones]);

  const handleReconnect = async (phone) => {
    setReconnecting(prev => ({ ...prev, [phone.id]: true }));
    try {
      await api.post(`/messages/phone-numbers/${phone.id}/reconnect`);
    } catch {
      // reconnect yanıtı beklenmez — socket güncelleyecek
    } finally {
      setReconnecting(prev => ({ ...prev, [phone.id]: false }));
    }
  };

  const getReasonText = (phone) => {
    const reason = Number(phone.connection_status_reason);
    const status = phone.connection_status;
    if (reason === 401) return 'Cihaz kaldırıldı';
    if (reason === 408) return 'Zaman aşımı';
    if (status === 'refused') return 'QR süresi doldu';
    if (status === 'close') return 'Bağlantı kesildi';
    return 'Bağlantı sorunu';
  };

  // Hiçbir sorun yok ve toast da yok
  if (disconnectedPhones.length === 0 && !restoredToast) return null;

  // Bağlandı toast'ı
  if (restoredToast && disconnectedPhones.length === 0) {
    return (
      <div className="fixed top-0 left-0 right-0 z-[9000] flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium shadow-lg animate-slide-down">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>Tüm hatlar bağlandı</span>
        <button
          onClick={() => setRestoredToast(false)}
          className="ml-auto p-0.5 rounded hover:bg-emerald-700 transition-colors"
          aria-label="Kapat"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Bağlantı kopma banner'ı — kapatılamaz
  return (
    <div className="fixed top-0 left-0 right-0 z-[9000] bg-red-600 text-white shadow-lg animate-slide-down">
      <div className="flex items-start gap-3 px-4 py-2.5 max-w-full">
        <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          {disconnectedPhones.length === 1 ? (
            <span className="text-sm font-semibold">
              &quot;{disconnectedPhones[0].name}&quot; hattı bağlı değil
              <span className="font-normal ml-1 opacity-90">— {getReasonText(disconnectedPhones[0])}</span>
            </span>
          ) : (
            <span className="text-sm font-semibold">
              {disconnectedPhones.length} hat bağlı değil:{' '}
              <span className="font-normal opacity-90">
                {disconnectedPhones.map(p => `"${p.name}"`).join(', ')}
              </span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {disconnectedPhones.length === 1 && (
            <button
              onClick={() => handleReconnect(disconnectedPhones[0])}
              disabled={reconnecting[disconnectedPhones[0].id]}
              className="flex items-center gap-1 text-xs font-semibold bg-white/20 hover:bg-white/30 disabled:opacity-60 px-2.5 py-1 rounded-full transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${reconnecting[disconnectedPhones[0].id] ? 'animate-spin' : ''}`} />
              Yeni QR
            </button>
          )}
          {onNavigateToPhones && (
            <button
              onClick={onNavigateToPhones}
              className="text-xs font-semibold bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-full transition-colors"
            >
              Hatları Yönet
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConnectionBanner;
