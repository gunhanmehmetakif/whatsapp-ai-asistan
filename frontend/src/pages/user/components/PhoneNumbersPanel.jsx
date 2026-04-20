import { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowLeft, RefreshCw, X, Wifi, Plus } from 'lucide-react';
import api from '../../../config/api';
import { useSocket } from '../../../context/SocketContext';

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
// - Bağlantı kurulunca otomatik kapanır (socket event izlenir)
// - 45 saniyede bir QR otomatik yenilenir
// - Yenileme sırasında mevcut QR blur gösterilir
// - Manuel "QR Yenile" butonu

function QrModal({ phoneId, phoneName, initialQr, onClose }) {
  const [qr, setQr] = useState(initialQr);
  const [refreshing, setRefreshing] = useState(false);
  const { disconnectedPhones } = useSocket();
  const hasSeenDisconnectedRef = useRef(false);

  // Bağlantı geçişini izle: kopuk → bağlı olunca kapat
  useEffect(() => {
    const isDisconnected = disconnectedPhones.some(p => p.id === phoneId);
    if (isDisconnected) {
      hasSeenDisconnectedRef.current = true;
    } else if (hasSeenDisconnectedRef.current) {
      // Hat bağlandı → modalı kapat
      onClose();
    }
  }, [disconnectedPhones, phoneId, onClose]);

  const doRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await api.post(`/messages/phone-numbers/${phoneId}/reconnect`);
      if (res.data?.qr) setQr(res.data.qr);
    } catch {
      // sessiz hata — mevcut QR devam eder
    } finally {
      setRefreshing(false);
    }
  }, [phoneId, refreshing]);

  // 45 saniyede bir otomatik yenile
  useEffect(() => {
    const timer = setInterval(doRefresh, 45000);
    return () => clearInterval(timer);
  }, [doRefresh]);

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
        {/* QR görüntüsü — yenileme sırasında blur */}
        <div className="relative">
          <img
            src={qr}
            alt="QR Kod"
            className={`w-56 h-56 rounded-xl border border-gray-200 dark:border-d-border transition-all duration-300 ${refreshing ? 'blur-sm opacity-50' : ''}`}
          />
          {refreshing && (
            <div className="absolute inset-0 flex items-center justify-center">
              <RefreshCw className="w-8 h-8 text-gray-600 dark:text-d-muted animate-spin" />
            </div>
          )}
        </div>
        <p className="text-xs text-gray-400 dark:text-d-muted text-center">
          QR kodu 45 saniyede bir yenilenir • Bağlanınca otomatik kapanır
        </p>
        <div className="flex gap-2 w-full">
          <button
            onClick={doRefresh}
            disabled={refreshing}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border border-gray-200 dark:border-d-border hover:bg-gray-50 dark:hover:bg-white/5 text-gray-600 dark:text-d-muted text-sm font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            QR Yenile
          </button>
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 text-gray-700 dark:text-d-text text-sm font-medium transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Yeni Hat Formu ───────────────────────────────────────────────────────

function AddPhoneModal({ onClose, onCreated }) {
  const [name, setName]       = useState('');
  const [phone, setPhone]     = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Hat adı gerekli'); return; }
    setLoading(true);
    setError('');
    try {
      const payload = { name: name.trim() };
      if (phone.trim()) payload.phone = phone.trim();
      const res = await api.post('/messages/phone-numbers', payload);
      onCreated(res.data);
    } catch (err) {
      setError(err?.response?.data?.error || 'Hat oluşturulamadı');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-white dark:bg-d-panel rounded-2xl shadow-2xl p-6 w-80 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-gray-900 dark:text-d-text">Yeni Hat Ekle</h3>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/10">
            <X className="w-5 h-5 text-gray-500 dark:text-d-muted" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            placeholder="Hat adı (örn. İş Hattı)"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="text"
            placeholder="Telefon (opsiyonel, örn. 905xxxxxxxxx)"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            maxLength={20}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-xl bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-d-text text-sm font-medium">İptal</button>
            <button type="submit" disabled={loading} className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium">
              {loading ? 'Oluşturuluyor...' : 'Oluştur ve QR Al'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Force QR Onay Dialogu ───────────────────────────────────────────────

function ConfirmForceQRDialog({ phoneName, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-white dark:bg-d-panel rounded-2xl shadow-2xl p-6 w-80 flex flex-col gap-4">
        <h3 className="font-semibold text-gray-900 dark:text-d-text">Hat Bağlı</h3>
        <p className="text-sm text-gray-600 dark:text-d-muted">
          <strong>{phoneName}</strong> hattı zaten bağlı. Yeni QR almak mevcut bağlantıyı kesecek. Devam etmek istiyor musunuz?
        </p>
        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 py-2 rounded-xl bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-d-text text-sm font-medium">İptal</button>
          <button onClick={onConfirm} className="flex-1 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium">Evet, Devam Et</button>
        </div>
      </div>
    </div>
  );
}

// ─── Ana Panel ────────────────────────────────────────────────────────────

const PhoneNumbersPanel = ({ setViewMode, phoneNumbers, onPhonesChanged }) => {
  const [loadingId, setLoadingId]         = useState(null);
  const [qrModal, setQrModal]             = useState(null); // { phoneId, phoneName, qr }
  const [toast, setToast]                 = useState(null);
  const [showAddModal, setShowAddModal]   = useState(false);
  const [confirmForce, setConfirmForce]   = useState(null); // { phone }

  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleReconnect = async (phone, force = false) => {
    setLoadingId(phone.id);
    try {
      const url = force
        ? `/messages/phone-numbers/${phone.id}/reconnect?force=true`
        : `/messages/phone-numbers/${phone.id}/reconnect`;
      const res = await api.post(url);
      const { connected, qr, warning } = res.data;

      if (connected && warning) {
        // Hat bağlı ama force değil → confirm dialog
        setConfirmForce({ phone });
      } else if (connected) {
        showToast('Hat zaten bağlı', 'success');
      } else if (qr) {
        setQrModal({ phoneId: phone.id, phoneName: phone.name, qr });
      } else {
        showToast('QR alınamadı', 'error');
      }
    } catch (err) {
      showToast(err?.response?.data?.error || 'Bağlantı isteği başarısız', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  const handlePhoneCreated = (data) => {
    setShowAddModal(false);
    if (data.qr) {
      setQrModal({ phoneId: data.phone_number_id, phoneName: 'Yeni Hat', qr: data.qr });
    } else {
      showToast('Hat oluşturuldu. QR almak için "Yeni QR" butonuna basın.', 'success');
    }
    if (onPhonesChanged) onPhonesChanged();
  };

  const evolutionPhones = phoneNumbers.filter(p => p.connection_type === 'evolution_qr');

  return (
    <>
      {qrModal && (
        <QrModal
          phoneId={qrModal.phoneId}
          phoneName={qrModal.phoneName}
          initialQr={qrModal.qr}
          onClose={() => setQrModal(null)}
        />
      )}
      {showAddModal && (
        <AddPhoneModal onClose={() => setShowAddModal(false)} onCreated={handlePhoneCreated} />
      )}
      {confirmForce && (
        <ConfirmForceQRDialog
          phoneName={confirmForce.phone.name}
          onConfirm={() => { setConfirmForce(null); handleReconnect(confirmForce.phone, true); }}
          onCancel={() => setConfirmForce(null)}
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
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Wifi className="w-5 h-5 text-emerald-600 shrink-0" />
            <h1 className="text-xl font-bold text-gray-900 dark:text-d-text truncate">WhatsApp Hatları</h1>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Yeni Hat
          </button>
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
                      onClick={() => handleReconnect(phone, false)}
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
