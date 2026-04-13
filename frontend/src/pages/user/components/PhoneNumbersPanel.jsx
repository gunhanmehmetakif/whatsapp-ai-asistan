import { useState } from 'react';
import { ArrowLeft, RefreshCw, X, Wifi } from 'lucide-react';
import api from '../../../config/api';

// ─── Durum yardımcıları ───────────────────────────────────────────────────

function getStatusInfo(status, reason) {
  if (status === 'open') {
    return { color: 'bg-emerald-500', text: 'Bağlı', canReconnect: false };
  }
  if (status === 'connecting') {
    return { color: 'bg-yellow-400', text: 'Bağlanıyor...', canReconnect: true };
  }
  if (status === 'refused') {
    return { color: 'bg-orange-500', text: 'QR Süresi Doldu', canReconnect: true };
  }
  if (status === 'close') {
    const texts = {
      401: 'Cihaz Kaldırıldı',
      408: 'Zaman Aşımı',
      503: 'Sunucu Hatası',
    };
    return {
      color: 'bg-red-500',
      text: texts[reason] || 'Bağlantı Kesildi',
      canReconnect: true,
    };
  }
  return { color: 'bg-gray-400', text: 'Bilinmiyor', canReconnect: false };
}

function formatRelativeTime(isoString) {
  if (!isoString) return null;
  const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diff < 60) return `${diff} sn önce`;
  if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa önce`;
  return new Date(isoString).toLocaleDateString('tr-TR');
}

// ─── QR Modal ────────────────────────────────────────────────────────────

function QrModal({ qr, phoneName, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-white dark:bg-d-panel rounded-2xl shadow-2xl p-6 w-80 flex flex-col items-center gap-4">
        <div className="flex items-center justify-between w-full">
          <h3 className="font-semibold text-gray-900 dark:text-d-text">{phoneName}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5 text-gray-500 dark:text-d-muted" />
          </button>
        </div>
        <p className="text-sm text-gray-500 dark:text-d-muted text-center">
          WhatsApp'ta <strong>Bağlı Cihazlar</strong> → <strong>Cihaz Ekle</strong> ile QR kodu tarayın
        </p>
        <img
          src={qr}
          alt="QR Kod"
          className="w-56 h-56 rounded-xl border border-gray-200 dark:border-d-border"
        />
        <p className="text-xs text-gray-400 dark:text-d-muted text-center">
          QR kodu taradıktan sonra bağlantı otomatik güncellenir
        </p>
        <button
          onClick={onClose}
          className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
        >
          Tamam
        </button>
      </div>
    </div>
  );
}

// ─── Ana Panel ────────────────────────────────────────────────────────────

const PhoneNumbersPanel = ({ setViewMode, phoneNumbers }) => {
  const [loadingId, setLoadingId] = useState(null);
  const [qrModal, setQrModal] = useState(null); // { qr, phoneName }
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleReconnect = async (phone) => {
    setLoadingId(phone.id);
    try {
      const res = await api.post(`/messages/phone-numbers/${phone.id}/reconnect`);
      const { connected, qr } = res.data;

      if (connected) {
        showToast('Hat zaten bağlı', 'success');
      } else if (qr) {
        setQrModal({ qr, phoneName: phone.name });
      } else {
        showToast('QR alınamadı, n8n yanıtını kontrol edin', 'error');
      }
    } catch (err) {
      showToast(err?.response?.data?.error || 'Bağlantı isteği başarısız', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  const evolutionPhones = phoneNumbers.filter(p => p.connection_type === 'evolution_qr');

  return (
    <>
      {qrModal && (
        <QrModal
          qr={qrModal.qr}
          phoneName={qrModal.phoneName}
          onClose={() => setQrModal(null)}
        />
      )}

      <section className="flex flex-col h-full">
        {/* Header */}
        <header className="h-[60px] px-4 flex items-center gap-4 bg-gray-50 dark:bg-d-header shrink-0 border-b border-gray-200 dark:border-d-border">
          <button
            onClick={() => setViewMode('chats')}
            className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-d-muted" />
          </button>
          <div className="flex items-center gap-2">
            <Wifi className="w-5 h-5 text-emerald-600" />
            <h1 className="text-xl font-bold text-gray-900 dark:text-d-text">WhatsApp Hatları</h1>
          </div>
        </header>

        {/* Liste */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 flex flex-col gap-3">
          {evolutionPhones.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 dark:text-d-muted gap-2">
              <Wifi className="w-12 h-12 opacity-30" />
              <p className="text-sm">Evolution QR hattı bulunamadı</p>
            </div>
          ) : (
            evolutionPhones.map((phone) => {
              const { color, text, canReconnect } = getStatusInfo(
                phone.connection_status || 'unknown',
                phone.connection_status_reason
              );
              const isLoading = loadingId === phone.id;

              return (
                <div
                  key={phone.id}
                  className="flex items-center gap-4 p-4 rounded-xl bg-gray-50 dark:bg-d-search border border-gray-200 dark:border-d-border"
                >
                  {/* Durum noktası */}
                  <div className="relative shrink-0">
                    <span className={`block w-3 h-3 rounded-full ${color}`} />
                    {phone.connection_status === 'connecting' && (
                      <span className={`absolute inset-0 rounded-full ${color} animate-ping opacity-75`} />
                    )}
                  </div>

                  {/* Bilgi */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 dark:text-d-text truncate">{phone.name}</p>
                    {phone.phone && (
                      <p className="text-xs text-gray-500 dark:text-d-muted">{phone.phone}</p>
                    )}
                    <p className={`text-xs font-medium mt-0.5 ${
                      phone.connection_status === 'open'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : phone.connection_status === 'connecting'
                        ? 'text-yellow-600 dark:text-yellow-400'
                        : phone.connection_status === 'unknown' || !phone.connection_status
                        ? 'text-gray-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}>
                      {text}
                    </p>
                    {phone.connection_status_at && (
                      <p className="text-[11px] text-gray-400 dark:text-d-muted mt-0.5">
                        {formatRelativeTime(phone.connection_status_at)}
                      </p>
                    )}
                  </div>

                  {/* Bağlan butonu */}
                  {canReconnect && (
                    <button
                      onClick={() => handleReconnect(phone)}
                      disabled={isLoading}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                      {isLoading ? 'Bekle...' : phone.connection_status === 'connecting' ? 'QR Al' : 'Yeni QR'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl text-sm text-white shadow-lg transition-all ${
          toast.type === 'success' ? 'bg-emerald-600' : toast.type === 'error' ? 'bg-red-500' : 'bg-gray-700'
        }`}>
          {toast.msg}
        </div>
      )}
    </>
  );
};

export default PhoneNumbersPanel;
