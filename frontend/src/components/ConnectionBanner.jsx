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
 * - "Yeni QR" butonu reconnect API'sini çağırır; QR gelirse modal açar.
 */
const ConnectionBanner = ({ onNavigateToPhones }) => {
  const { disconnectedPhones } = useSocket();
  const [restoredToast, setRestoredToast] = useState(false);
  const [reconnecting, setReconnecting] = useState({}); // { [phoneId]: bool }
  const [qrModal, setQrModal] = useState(null); // { qr, phoneName }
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
      const res = await api.post(`/messages/phone-numbers/${phone.id}/reconnect`);
      const { connected, qr } = res.data;
      if (!connected && qr) {
        setQrModal({ qr, phoneName: phone.name });
      }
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

  // Hiçbir sorun yok ve toast da yok (QR modal açıksa yine de render et)
  if (disconnectedPhones.length === 0 && !restoredToast && !qrModal) return null;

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

  // QR Modal
  if (qrModal) {
    return (
      <div className="fixed inset-0 z-[9100] flex items-center justify-center bg-black/60">
        <div className="bg-white dark:bg-d-panel rounded-2xl shadow-2xl p-6 w-80 flex flex-col items-center gap-4">
          <div className="flex items-center justify-between w-full">
            <h3 className="font-semibold text-gray-900 dark:text-d-text">{qrModal.phoneName}</h3>
            <button
              onClick={() => setQrModal(null)}
              className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5 text-gray-500 dark:text-d-muted" />
            </button>
          </div>
          <p className="text-sm text-gray-500 dark:text-d-muted text-center">
            WhatsApp&apos;ta <strong>Bağlı Cihazlar</strong> → <strong>Cihaz Ekle</strong> ile QR kodu tarayın
          </p>
          <img
            src={qrModal.qr}
            alt="QR Kod"
            className="w-56 h-56 rounded-xl border border-gray-200 dark:border-d-border"
          />
          <p className="text-xs text-gray-400 dark:text-d-muted text-center">
            QR kodu taradıktan sonra bağlantı otomatik güncellenir
          </p>
          <button
            onClick={() => setQrModal(null)}
            className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
          >
            Tamam
          </button>
        </div>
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
