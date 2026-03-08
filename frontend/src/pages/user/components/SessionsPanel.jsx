import { useState, useEffect, useCallback } from 'react';
import { Monitor, Smartphone, Tablet, MapPin, Clock, Trash2, AlertTriangle, RefreshCw } from 'lucide-react';
import api from '../../../config/api';

const DEVICE_ICONS = {
  mobile: Smartphone,
  tablet: Tablet,
  desktop: Monitor,
};

function timeAgo(dateStr) {
  if (!dateStr) return 'Bilinmiyor';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 1)   return 'Şu an aktif';
  if (mins < 60)  return `${mins} dakika önce`;
  if (hours < 24) return `${hours} saat önce`;
  return `${days} gün önce`;
}

const SessionCard = ({ session, onRevoke, revoking }) => {
  const Icon = DEVICE_ICONS[session.deviceType] || Monitor;
  const isActive = session.isCurrent;

  return (
    <div className={`flex items-start gap-4 px-4 py-4 rounded-xl border transition-colors ${
      isActive
        ? 'bg-emerald-50 dark:bg-emerald-900/15 border-emerald-200 dark:border-emerald-700/40'
        : 'bg-white dark:bg-d-panel border-gray-200 dark:border-d-border hover:bg-gray-50 dark:hover:bg-d-search'
    }`}>
      {/* Cihaz ikonu */}
      <div className={`p-2.5 rounded-full shrink-0 ${
        isActive
          ? 'bg-emerald-100 dark:bg-emerald-900/40'
          : 'bg-gray-100 dark:bg-d-search'
      }`}>
        <Icon className={`w-5 h-5 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-d-muted'}`} />
      </div>

      {/* Bilgiler */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-gray-900 dark:text-d-text text-sm truncate">
            {session.deviceName || 'Bilinmeyen Cihaz'}
          </span>
          {isActive && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 text-xs rounded-full font-medium">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
              Bu Cihaz
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 flex-wrap">
          <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-d-muted">
            <MapPin className="w-3 h-3" />
            {session.ipAddress || 'IP Bilinmiyor'}
          </span>
          <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-d-muted">
            <Clock className="w-3 h-3" />
            {isActive ? 'Şu an aktif' : timeAgo(session.lastUsedAt)}
          </span>
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-600 mt-0.5">
          İlk giriş: {new Date(session.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      </div>

      {/* Çıkış butonu (Bu Cihaz değilse) */}
      {!isActive && (
        <button
          onClick={() => onRevoke(session.id)}
          disabled={revoking === session.id}
          title="Bu oturumu sonlandır"
          className="p-2 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 shrink-0"
        >
          {revoking === session.id
            ? <RefreshCw className="w-4 h-4 animate-spin" />
            : <Trash2 className="w-4 h-4" />
          }
        </button>
      )}
    </div>
  );
};

const SessionsPanel = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/auth/sessions');
      setSessions(res.data.sessions || []);
    } catch {
      setError('Oturumlar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const revokeSession = async (id) => {
    setRevoking(id);
    setError('');
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSuccess('Oturum sonlandırıldı.');
      setSessions(prev => prev.filter(s => s.id !== id));
    } catch {
      setError('Oturum sonlandırılamadı.');
    } finally {
      setRevoking(null);
      setTimeout(() => setSuccess(''), 3000);
    }
  };

  const revokeOthers = async () => {
    setRevokingAll(true);
    setError('');
    try {
      await api.delete('/auth/sessions');
      setSuccess('Diğer tüm oturumlar sonlandırıldı.');
      setSessions(prev => prev.filter(s => s.isCurrent));
    } catch {
      setError('İşlem başarısız.');
    } finally {
      setRevokingAll(false);
      setTimeout(() => setSuccess(''), 3000);
    }
  };

  const otherSessions = sessions.filter(s => !s.isCurrent);

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-d-text">Aktif Oturumlar</h3>
        <p className="text-xs text-gray-500 dark:text-d-muted mt-1">
          Hesabınıza giriş yapmış tüm cihazlar. Tanımadığınız cihazlardan çıkış yapabilirsiniz.
        </p>
      </div>

      {/* Bildirimler */}
      {error && (
        <div className="flex items-center gap-2 px-3 py-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/40 rounded-lg text-red-600 dark:text-red-400 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {success && (
        <div className="px-3 py-2 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700/40 rounded-lg text-emerald-600 dark:text-emerald-400 text-sm">
          {success}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : (
        <>
          {/* Bu cihaz */}
          {sessions.filter(s => s.isCurrent).map(session => (
            <div key={session.id}>
              <p className="text-xs font-semibold text-gray-500 dark:text-d-muted uppercase tracking-wider mb-2">Bu Cihaz</p>
              <SessionCard session={session} onRevoke={revokeSession} revoking={revoking} />
            </div>
          ))}

          {/* Diğer cihazlar */}
          {otherSessions.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-500 dark:text-d-muted uppercase tracking-wider mb-2">
                Diğer Cihazlar ({otherSessions.length})
              </p>
              <div className="space-y-2">
                {otherSessions.map(session => (
                  <SessionCard key={session.id} session={session} onRevoke={revokeSession} revoking={revoking} />
                ))}
              </div>

              {/* Toplu çıkış */}
              <button
                onClick={revokeOthers}
                disabled={revokingAll}
                className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 dark:border-red-700/50 text-red-600 dark:text-red-400 text-sm font-medium hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50"
              >
                {revokingAll ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Diğer tüm cihazlardan çıkış yap
              </button>
            </div>
          )}

          {sessions.length === 0 && (
            <p className="text-center text-gray-400 dark:text-d-muted py-8 text-sm">Aktif oturum bulunamadı.</p>
          )}
        </>
      )}

      {/* Yenile */}
      <button
        onClick={load}
        className="flex items-center gap-1.5 text-xs text-gray-400 dark:text-d-muted hover:text-gray-600 dark:hover:text-d-text transition-colors"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Listeyi yenile
      </button>
    </div>
  );
};

export default SessionsPanel;
