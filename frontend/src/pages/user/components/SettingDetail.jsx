import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Download, FileText, Users, MessageSquare, ChevronLeft, ChevronRight, Search, Archive, FileJson } from 'lucide-react';
import SessionsPanel from './SessionsPanel';
import api from '../../../config/api';

const GeneralSettings = ({ appSettings, onThemeChange, onFontSizeChange, onLanguageChange }) => (
  <div className="space-y-6">
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Dil</h3>
      <div className="p-4 bg-gray-50 dark:bg-d-search rounded-lg">
        <label className="flex items-center gap-3">
          <div className="text-2xl">🌐</div>
          <div className="flex-1">
            <p className="font-medium text-gray-900 dark:text-d-text">Uygulama Dili</p>
            <select
              value={appSettings.language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-d-border rounded-lg bg-white dark:bg-d-panel text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            >
              <option value="tr">Türkçe</option>
            </select>
          </div>
        </label>
      </div>
    </div>

    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Yazı boyutu</h3>
      <div className="p-4 bg-gray-50 dark:bg-d-search rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <p className="font-medium text-gray-900 dark:text-d-text">Metin boyutunu büyütmek veya küçültmek için</p>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{appSettings.fontSize}%</span>
        </div>
        <input
          type="range"
          min="70"
          max="150"
          step="10"
          value={appSettings.fontSize}
          onChange={(e) => onFontSizeChange(Number(e.target.value))}
          className="w-full h-2 bg-gray-300 dark:bg-d-border rounded-lg appearance-none cursor-pointer accent-emerald-600"
        />
        <div className="flex justify-between text-xs text-gray-500 dark:text-d-muted mt-1">
          <span>Çok Küçük</span>
          <span>Orta</span>
          <span>Çok Büyük</span>
        </div>
      </div>
    </div>
  </div>
);

const AccountSettings = ({ user, profileData, setProfileData, handleProfileUpdate, profileLoading, profileError, profileSuccess }) => {
  return (
  <div className="space-y-6">
    <div className="p-6 bg-gradient-to-r from-emerald-50 to-emerald-100 dark:from-emerald-900/20 dark:to-emerald-800/20 rounded-lg border border-emerald-200 dark:border-emerald-700/30">
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-2xl">
          {user?.fullName?.charAt(0)?.toUpperCase() || '?'}
        </div>
        <div>
          <h3 className="font-semibold text-lg text-gray-900 dark:text-d-text">{user?.fullName}</h3>
          <p className="text-sm text-gray-600 dark:text-d-muted">@{user?.userNumber}</p>
        </div>
      </div>
    </div>

    <form onSubmit={handleProfileUpdate} className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Kullanıcı Numarası
        </label>
        <input
          type="text"
          value={user?.userNumber || ''}
          disabled
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-gray-100 dark:bg-d-search text-gray-600 dark:text-d-muted cursor-not-allowed"
        />
        <p className="text-xs text-gray-500 dark:text-d-muted mt-1">Kullanıcı numarası değiştirilemez</p>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Ad Soyad *
        </label>
        <input
          type="text"
          value={profileData.fullName || user?.fullName || ''}
          onChange={(e) => setProfileData({ ...profileData, fullName: e.target.value })}
          required
          minLength={3}
          maxLength={100}
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="Ad Soyad"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Email *
        </label>
        <input
          type="email"
          value={profileData.email || user?.email || ''}
          onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
          required
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="email@example.com"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Telefon
        </label>
        <input
          type="tel"
          value={profileData.tel || user?.tel || ''}
          onChange={(e) => setProfileData({ ...profileData, tel: e.target.value })}
          minLength={10}
          maxLength={20}
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="+90 5XX XXX XX XX"
        />
        <p className="text-xs text-gray-500 dark:text-d-muted mt-1">Opsiyonel - İletişim için kullanılabilir</p>
      </div>

      {profileError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg text-sm">
          ❌ {profileError}
        </div>
      )}
      {profileSuccess && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/50 text-green-700 dark:text-green-400 px-4 py-3 rounded-lg text-sm">
          ✅ {profileSuccess}
        </div>
      )}

      <button
        type="submit"
        disabled={profileLoading}
        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {profileLoading ? (
          <span className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
            Güncelleniyor...
          </span>
        ) : (
          '💾 Bilgileri Güncelle'
        )}
      </button>
    </form>
  </div>
  );
};

const PrivacySettings = ({ people, onShowBlockedList }) => {
  const blockedPeople = people?.filter(p => p.is_blocked) || [];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Engellenen kişiler</h3>
        <div className="p-4 bg-gray-50 dark:bg-d-search rounded-lg">
          <p className="text-sm text-gray-600 dark:text-d-muted">
            {blockedPeople.length > 0 
              ? `${blockedPeople.length} kişi engellenmiş` 
              : 'Engellediğiniz kişiler burada görünür'}
          </p>
          <button 
            onClick={onShowBlockedList}
            className="mt-3 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-medium text-sm"
          >
            Engellileri Gör
          </button>
        </div>
      </div>
    </div>
  );
};

const ChatSettings = ({ appSettings, onThemeChange, onMuteArchivedChange }) => (
  <div className="space-y-6">
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Tema</h3>
      <div className="grid grid-cols-3 gap-3">
        <label className="cursor-pointer">
          <input
            type="radio"
            name="theme"
            value="light"
            checked={appSettings.theme === 'light'}
            onChange={() => onThemeChange('light')}
            className="peer hidden"
          />
          <div className="p-4 border-2 border-gray-300 dark:border-d-border peer-checked:border-emerald-600 rounded-lg text-center hover:bg-gray-50 dark:hover:bg-d-hover/50 transition-all">
            <div className="w-12 h-12 bg-white border border-gray-300 rounded-lg mx-auto mb-2"></div>
            <p className="text-sm font-medium text-gray-900 dark:text-d-text">Açık</p>
          </div>
        </label>
        <label className="cursor-pointer">
          <input
            type="radio"
            name="theme"
            value="dark"
            checked={appSettings.theme === 'dark'}
            onChange={() => onThemeChange('dark')}
            className="peer hidden"
          />
          <div className="p-4 border-2 border-gray-300 dark:border-d-border peer-checked:border-emerald-600 rounded-lg text-center hover:bg-gray-50 dark:hover:bg-d-hover/50 transition-all">
            <div className="w-12 h-12 bg-gray-900 border border-gray-700 rounded-lg mx-auto mb-2"></div>
            <p className="text-sm font-medium text-gray-900 dark:text-d-text">Koyu</p>
          </div>
        </label>
        <label className="cursor-pointer">
          <input
            type="radio"
            name="theme"
            value="system"
            checked={appSettings.theme === 'system'}
            onChange={() => onThemeChange('system')}
            className="peer hidden"
          />
          <div className="p-4 border-2 border-gray-300 dark:border-d-border peer-checked:border-emerald-600 rounded-lg text-center hover:bg-gray-50 dark:hover:bg-d-hover/50 transition-all">
            <div className="w-12 h-12 bg-gradient-to-br from-white to-gray-900 border border-gray-300 rounded-lg mx-auto mb-2"></div>
            <p className="text-sm font-medium text-gray-900 dark:text-d-text">Sistem</p>
          </div>
        </label>
      </div>
    </div>

    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Arşiv ayarları</h3>
      <label className="flex items-center justify-between p-4 bg-gray-50 dark:bg-d-search rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-d-active transition-colors">
        <div>
          <p className="font-medium text-gray-900 dark:text-d-text">Arşivlenen sohbetleri sessize al</p>
          <p className="text-xs text-gray-500 dark:text-d-muted mt-1">Arşivlenen sohbetlerden bildirim alma</p>
        </div>
        <input
          type="checkbox"
          checked={appSettings.muteArchivedChats}
          onChange={(e) => onMuteArchivedChange(e.target.checked)}
          className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500"
        />
      </label>
    </div>
  </div>
);

const NotificationSettings = ({ appSettings, onSoundEnabledChange, onSoundVolumeChange, onDesktopNotificationsChange, onNotificationsEnabledChange, onTestNotification }) => {
  const notificationPermission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
  const isDesktopNotificationDisabled = notificationPermission === 'denied';
  
  const handleDesktopNotificationChange = async (checked) => {
    if (checked && notificationPermission !== 'granted') {
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          onDesktopNotificationsChange(true);
          setTimeout(() => window.location.reload(), 500);
        }
      } catch (error) {
        console.error('Error requesting notification permission:', error);
      }
    } else if (!checked) {
      onDesktopNotificationsChange(false);
    } else if (checked && notificationPermission === 'granted') {
      onDesktopNotificationsChange(true);
    }
  };
  
  return (
  <div className="space-y-6">
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Mesaj bildirimleri</h3>
      <label className="flex items-center justify-between p-4 bg-gray-50 dark:bg-d-search rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-d-active transition-colors">
        <div>
          <p className="font-medium text-gray-900 dark:text-d-text">Bildirimler</p>
          <p className="text-xs text-gray-500 dark:text-d-muted mt-1">Tüm bildirimleri aç/kapat</p>
        </div>
        <input
          type="checkbox"
          checked={appSettings.notificationsEnabled}
          onChange={(e) => onNotificationsEnabledChange(e.target.checked)}
          className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500"
        />
      </label>
      <label className="flex items-center justify-between p-4 bg-gray-50 dark:bg-d-search rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-d-active transition-colors">
        <div>
          <p className="font-medium text-gray-900 dark:text-d-text">Bildirim sesi</p>
          <p className="text-xs text-gray-500 dark:text-d-muted mt-1">Yeni mesaj geldiğinde ses çal</p>
        </div>
        <input
          type="checkbox"
          checked={appSettings.soundEnabled}
          onChange={(e) => onSoundEnabledChange(e.target.checked)}
          className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500"
        />
      </label>
      <label 
        className={`flex items-center justify-between p-4 bg-gray-50 dark:bg-d-search rounded-lg transition-colors cursor-pointer hover:bg-gray-100 dark:hover:bg-d-active ${
          isDesktopNotificationDisabled ? 'opacity-75' : ''
        }`}
        onClick={(e) => {
          e.preventDefault();
          const newValue = isDesktopNotificationDisabled ? true : !appSettings.desktopNotifications;
          handleDesktopNotificationChange(newValue);
        }}
      >
        <div>
          <p className="font-medium text-gray-900 dark:text-d-text">Masaüstü bildirimleri</p>
          <p className="text-xs text-gray-500 dark:text-d-muted mt-1">
            {isDesktopNotificationDisabled 
              ? 'Tarayıcı izni reddedildi. Aktif etmek için tıklayın.'
              : 'Sistem bildirimlerini göster'
            }
          </p>
        </div>
        <input
          type="checkbox"
          checked={notificationPermission === 'granted' && appSettings.desktopNotifications}
          onChange={() => {}} // Handled by label click
          className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500 pointer-events-none"
        />
      </label>
      
      {notificationPermission === 'denied' && (
        <div className="p-3 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-700/50 rounded-lg text-xs">
          <div className="text-orange-800 dark:text-orange-300">
            <strong>🔧 İzin sıfırlama:</strong> Adres çubuğundaki 🔒 simgesine tıklayın → "Bildirimler" → "İzin Ver"
          </div>
        </div>
      )}
    </div>

    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted">Ses seviyesi</h3>
      <div className="p-4 bg-gray-50 dark:bg-d-search rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <p className="font-medium text-gray-900 dark:text-d-text">Bildirim sesi</p>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{appSettings.soundVolume}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={appSettings.soundVolume}
          onChange={(e) => onSoundVolumeChange(Number(e.target.value))}
          className="w-full h-2 bg-gray-300 dark:bg-d-border rounded-lg appearance-none cursor-pointer accent-emerald-600"
          disabled={!appSettings.soundEnabled}
        />
      </div>
    </div>
  </div>
  );
};

const SecuritySettings = ({ passwordData, setPasswordData, handlePasswordChange, passwordLoading, passwordError, passwordSuccess }) => (
  <div className="space-y-6">
    <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700/50 rounded-lg">
      <p className="text-sm text-yellow-800 dark:text-yellow-300">
        🔒 Şifrenizi düzenli olarak değiştirmeniz önerilir
      </p>
    </div>

    <form onSubmit={handlePasswordChange} className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Mevcut Şifre *
        </label>
        <input
          type="password"
          value={passwordData.currentPassword}
          onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
          required
          autoComplete="current-password"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="Mevcut şifreniz"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Yeni Şifre *
        </label>
        <input
          type="password"
          value={passwordData.newPassword}
          onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
          required
          minLength={8}
          autoComplete="new-password"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="En az 8 karakter"
        />
        <p className="text-xs text-gray-500 dark:text-d-muted mt-1">
          En az 8 karakter, 1 büyük harf, 1 küçük harf ve 1 rakam
        </p>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 dark:text-d-muted mb-2">
          Yeni Şifre (Tekrar) *
        </label>
        <input
          type="password"
          value={passwordData.confirmPassword}
          onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
          required
          minLength={8}
          autoComplete="new-password"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-d-border bg-white dark:bg-d-search text-gray-900 dark:text-d-text focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all outline-none"
          placeholder="Yeni şifrenizi tekrar girin"
        />
      </div>

      {passwordError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg text-sm">
          ❌ {passwordError}
        </div>
      )}
      {passwordSuccess && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/50 text-green-700 dark:text-green-400 px-4 py-3 rounded-lg text-sm">
          ✅ {passwordSuccess}
        </div>
      )}

      <button
        type="submit"
        disabled={passwordLoading}
        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {passwordLoading ? (
          <span className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
            Şifre Değiştiriliyor...
          </span>
        ) : (
          '🔐 Şifreyi Değiştir'
        )}
      </button>
    </form>
  </div>
);

// ─── Veri Yönetimi ──────────────────────────────────────────────────────

const ACTION_LABELS = {
  LOGIN_SUCCESS: 'Giriş yapıldı',
  LOGIN_FAILED: 'Başarısız giriş',
  LOGOUT: 'Çıkış yapıldı',
  LOGOUT_ALL: 'Tüm oturumlar kapatıldı',
  SESSION_REVOKED: 'Oturum sonlandırıldı',
  PASSWORD_CHANGED: 'Şifre değiştirildi',
  PROFILE_UPDATED: 'Profil güncellendi',
  SETTINGS_CHANGED: 'Ayarlar değiştirildi',
  FILE_DOWNLOADED: 'Dosya indirildi',
  CHAT_DELETED: 'Sohbet silindi',
  DATA_EXPORTED: 'Veri dışa aktarıldı',
  AUDIT_LOG_EXPORTED: 'İşlem geçmişi indirildi',
  CONTACT_BLOCKED: 'Kişi engellendi',
};

const DataManagementSettings = () => {
  const [exportLoading, setExportLoading] = useState(false);
  const [exportSuccess, setExportSuccess] = useState('');
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({
    start: '',
    end: '',
    action: '',
  });

  const fetchLogs = useCallback(async (page = 1) => {
    setLogsLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (filters.start) params.append('start', new Date(filters.start).toISOString());
      if (filters.end) params.append('end', new Date(filters.end + 'T23:59:59').toISOString());
      if (filters.action) params.append('action', filters.action);

      const response = await api.get(`/user/audit-logs?${params}`);
      setLogs(response.data.logs);
      setPagination(response.data.pagination);
    } catch (error) {
      console.error('Audit log hatası:', error.message);
    } finally {
      setLogsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  const handleDataExport = async (format = 'zip') => {
    setExportLoading(true);
    setExportSuccess('');
    try {
      const response = await api.get(`/user/data-export?format=${format}`, { responseType: 'blob' });
      const ext = format === 'zip' ? 'zip' : 'json';
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `kodbox-verilerim-${Date.now()}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setExportSuccess('Verileriniz başarıyla indirildi');
      setTimeout(() => setExportSuccess(''), 3000);
    } catch (error) {
      console.error('Veri export hatası:', error.message);
    } finally {
      setExportLoading(false);
    }
  };

  const handleLogExport = async () => {
    try {
      const params = new URLSearchParams();
      if (filters.start) params.append('start', new Date(filters.start).toISOString());
      if (filters.end) params.append('end', new Date(filters.end + 'T23:59:59').toISOString());

      const response = await api.get(`/user/audit-logs/export?${params}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `islem-gecmisi-${Date.now()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Log export hatası:', error.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Veri Dışa Aktarma */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Download className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <h3 className="text-base font-bold text-gray-900 dark:text-d-text">Verilerimi İndir</h3>
        </div>
        <div className="p-4 bg-gray-50 dark:bg-d-search rounded-lg space-y-4">
          <p className="text-sm text-gray-600 dark:text-d-muted">
            KVKK kapsamında tüm kişisel verilerinizi indirebilirsiniz.
            Profil bilgileri, kişi listesi, mesaj geçmişi ve dosya listesini içerir.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => handleDataExport('zip')}
              disabled={exportLoading}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {exportLoading ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
              {exportLoading ? 'Hazırlanıyor...' : 'ZIP İndir (CSV)'}
            </button>
            <button
              onClick={() => handleDataExport('json')}
              disabled={exportLoading}
              className="flex items-center gap-2 px-4 py-2.5 border border-emerald-600 dark:border-emerald-500 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 font-medium rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileJson className="w-4 h-4" />
              JSON İndir
            </button>
          </div>
          {exportSuccess && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/50 text-green-700 dark:text-green-400 px-3 py-2 rounded-lg text-sm">
              ✅ {exportSuccess}
            </div>
          )}
          <div className="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-d-muted mt-1">
            <span className="flex items-center gap-1"><Users className="w-3 h-3" /> Kişiler</span>
            <span className="flex items-center gap-1"><MessageSquare className="w-3 h-3" /> Mesajlar (son 10.000)</span>
            <span className="flex items-center gap-1"><FileText className="w-3 h-3" /> Dosya listesi</span>
          </div>
        </div>
      </div>

      {/* Ayırıcı */}
      <div className="border-t border-gray-200 dark:border-d-border" />

      {/* İşlem Geçmişi */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Search className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-gray-900 dark:text-d-text">İşlem Geçmişi</h3>
          </div>
          <button
            onClick={handleLogExport}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 rounded-lg transition-colors"
          >
            <Download className="w-3 h-3" />
            CSV İndir
          </button>
        </div>

        {/* Filtreler */}
        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            value={filters.start}
            onChange={(e) => setFilters(f => ({ ...f, start: e.target.value }))}
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-d-border rounded-lg bg-white dark:bg-d-search text-gray-900 dark:text-d-text"
            placeholder="Başlangıç"
          />
          <input
            type="date"
            value={filters.end}
            onChange={(e) => setFilters(f => ({ ...f, end: e.target.value }))}
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-d-border rounded-lg bg-white dark:bg-d-search text-gray-900 dark:text-d-text"
            placeholder="Bitiş"
          />
          <select
            value={filters.action}
            onChange={(e) => setFilters(f => ({ ...f, action: e.target.value }))}
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-d-border rounded-lg bg-white dark:bg-d-search text-gray-900 dark:text-d-text"
          >
            <option value="">Tüm İşlemler</option>
            {Object.entries(ACTION_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>

        {/* Log Tablosu */}
        <div className="border border-gray-200 dark:border-d-border rounded-lg overflow-hidden">
          {logsLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-emerald-600" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-d-muted">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">İşlem kaydı bulunamadı</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 dark:bg-d-search">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-700 dark:text-d-muted">Tarih</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-700 dark:text-d-muted">İşlem</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-700 dark:text-d-muted hidden sm:table-cell">IP Adresi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-d-border">
                  {logs.map(log => (
                    <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-d-search/50">
                      <td className="px-4 py-2.5 text-gray-600 dark:text-d-muted whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('tr-TR', { 
                          day: '2-digit', month: '2-digit', year: 'numeric',
                          hour: '2-digit', minute: '2-digit'
                        })}
                      </td>
                      <td className="px-4 py-2.5 text-gray-900 dark:text-d-text">
                        {ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 dark:text-d-muted font-mono text-xs hidden sm:table-cell">
                        {log.ip_address || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sayfalama */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-sm text-gray-500 dark:text-d-muted">
            <span>{pagination.total} kayıt</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => fetchLogs(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-d-search disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-gray-900 dark:text-d-text font-medium">
                {pagination.page} / {pagination.totalPages}
              </span>
              <button
                onClick={() => fetchLogs(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-d-search disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const SettingDetail = ({ 
  selectedCategory, 
  setSelectedCategory,
  user,
  profileData,
  setProfileData,
  handleProfileUpdate,
  profileLoading,
  profileError,
  profileSuccess,
  passwordData,
  setPasswordData,
  handlePasswordChange,
  passwordLoading,
  passwordError,
  passwordSuccess,
  appSettings,
  onThemeChange,
  onFontSizeChange,
  onLanguageChange,
  onSoundEnabledChange,
  onSoundVolumeChange,
  onNotificationsEnabledChange,
  onDesktopNotificationsChange,
  onTestNotification,
  onMuteArchivedChange,
  people,
  onShowBlockedList,
  wideMode,
  isMobile,
}) => {
  const categoryTitles = {
    general: 'Genel',
    account: 'Hesap',
    privacy: 'Gizlilik',
    chats: 'Sohbetler',
    notifications: 'Bildirimler',
    security: 'Güvenlik',
    sessions: 'Aktif Oturumlar',
    'data-management': 'Veri Yönetimi',
  };

  const renderContent = () => {
    switch (selectedCategory) {
      case 'general':
        return <GeneralSettings
          appSettings={appSettings}
          onThemeChange={onThemeChange}
          onFontSizeChange={onFontSizeChange}
          onLanguageChange={onLanguageChange}
        />;
      case 'account':
        return <AccountSettings 
          user={user}
          profileData={profileData}
          setProfileData={setProfileData}
          handleProfileUpdate={handleProfileUpdate}
          profileLoading={profileLoading}
          profileError={profileError}
          profileSuccess={profileSuccess}
        />;
      case 'privacy':
        return <PrivacySettings people={people} onShowBlockedList={onShowBlockedList} />;
      case 'chats':
        return <ChatSettings
          appSettings={appSettings}
          onThemeChange={onThemeChange}
          onMuteArchivedChange={onMuteArchivedChange}
        />;
      case 'notifications':
        return <NotificationSettings
          appSettings={appSettings}
          onSoundEnabledChange={onSoundEnabledChange}
          onSoundVolumeChange={onSoundVolumeChange}
          onDesktopNotificationsChange={onDesktopNotificationsChange}
          onNotificationsEnabledChange={onNotificationsEnabledChange}
          onTestNotification={onTestNotification}
        />;
      case 'security':
        return <SecuritySettings 
          passwordData={passwordData}
          setPasswordData={setPasswordData}
          handlePasswordChange={handlePasswordChange}
          passwordLoading={passwordLoading}
          passwordError={passwordError}
          passwordSuccess={passwordSuccess}
        />;
      case 'sessions':
        return <SessionsPanel />;
      case 'data-management':
        if (!wideMode && !isMobile) {
          return (
            <div className="flex flex-col items-center justify-center h-64 text-center">
              <div className="text-4xl mb-3">📊</div>
              <p className="text-gray-600 dark:text-d-muted text-sm">Veri Yönetimi sağ panelde görüntüleniyor</p>
            </div>
          );
        }
        return <DataManagementSettings />;
      default:
        return (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="text-6xl mb-4">⚙️</div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-d-text mb-2">Ayarlar</h2>
              <p className="text-gray-600 dark:text-d-muted">Sol menüden bir kategori seçin</p>
            </div>
          </div>
        );
    }
  };

  // wideMode: sağ panelde geniş render (UserDashboard'dan çağrılır)
  if (wideMode) {
    return renderContent();
  }

  return (
    <section className="flex-1 flex flex-col h-full">
      {selectedCategory ? (
        <>
          {/* Header */}
          <header className="h-[60px] px-6 flex items-center gap-4 bg-gray-50 dark:bg-d-header shrink-0 border-b border-gray-200 dark:border-d-border">
            <button
              onClick={() => setSelectedCategory(null)}
              className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-d-muted" />
            </button>
            <h1 className="text-xl font-bold text-gray-900 dark:text-d-text">{categoryTitles[selectedCategory]}</h1>
          </header>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 pb-20 md:pb-6 custom-scrollbar">
            {renderContent()}
          </div>
        </>
      ) : null}
    </section>
  );
};

export default SettingDetail;
