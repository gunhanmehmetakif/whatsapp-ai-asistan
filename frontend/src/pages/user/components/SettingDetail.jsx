import React from 'react';
import { ArrowLeft, Volume2, Monitor, Smartphone, AppWindow } from 'lucide-react';

// ─── Bildirim Ayarları ───────────────────────────────────────────────────────

const NOTIFY_TYPE_LABELS = {
  message:       'Yeni mesaj',
  ticket:        'Talep (yeni / güncelleme)',
  connection:    'Hat bağlantı sorunu',
  webhook_error: 'Mesaj gönderim hatası',
};

const CHANNEL_META = [
  { key: 'in_app',  label: 'Uygulama içi', Icon: AppWindow },
  { key: 'desktop', label: 'Masaüstü',      Icon: Monitor   },
  { key: 'sound',   label: 'Ses',           Icon: Volume2   },
  { key: 'push',    label: 'Web Push',       Icon: Smartphone },
];

const Toggle = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => !disabled && onChange(!checked)}
    className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors duration-200 ease-in-out focus:outline-none
      ${checked ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'}
      ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
  >
    <span className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow ring-0
      transition-transform duration-200 ease-in-out
      ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
  </button>
);

const NotificationSettings = ({ appSettings, onNotifyTypesChange, onQuietHoursChange }) => {
  const types = appSettings.notifyTypes ?? {};

  const handleTypeChannel = (typeKey, channelKey, value) => {
    const updated = {
      ...types,
      [typeKey]: { ...(types[typeKey] ?? {}), [channelKey]: value },
    };
    onNotifyTypesChange(updated);
  };

  return (
    <div className="space-y-8">

      {/* Tip × Kanal matrisi */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted mb-3">Bildirim tipi tercihleri</h3>

        <div className="rounded-xl border border-gray-200 dark:border-d-border overflow-hidden">
          {/* Başlık satırı */}
          <div className="grid bg-gray-50 dark:bg-d-search px-4 py-2 border-b border-gray-200 dark:border-d-border"
               style={{ gridTemplateColumns: '1fr repeat(4, 56px)' }}>
            <span className="text-xs font-medium text-gray-500 dark:text-d-muted">Bildirim türü</span>
            {CHANNEL_META.map(({ key, Icon }) => (
              <div key={key} className="flex justify-center">
                <Icon className="w-4 h-4 text-gray-400 dark:text-d-muted" />
              </div>
            ))}
          </div>

          {/* Veri satırları */}
          {Object.entries(NOTIFY_TYPE_LABELS).map(([typeKey, typeLabel], i, arr) => {
            const row = types[typeKey] ?? {};
            // Hat bağlantısı bildirimi kullanıcı tarafından kapatılamaz (kritik)
            const isCritical = typeKey === 'connection';
            return (
              <div
                key={typeKey}
                className={`grid items-center px-4 py-3 ${i < arr.length - 1 ? 'border-b border-gray-100 dark:border-d-border' : ''}`}
                style={{ gridTemplateColumns: '1fr repeat(4, 56px)' }}
              >
                <div>
                  <span className="text-sm text-gray-800 dark:text-d-text">{typeLabel}</span>
                  {isCritical && (
                    <span className="ml-2 text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded">
                      zorunlu
                    </span>
                  )}
                </div>
                {CHANNEL_META.map(({ key: channelKey }) => (
                  <div key={channelKey} className="flex justify-center">
                    <Toggle
                      checked={!!row[channelKey]}
                      disabled={isCritical}
                      onChange={(val) => handleTypeChannel(typeKey, channelKey, val)}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        {/* Kanal açıklamaları */}
        <div className="mt-3 grid grid-cols-2 gap-1">
          {CHANNEL_META.map(({ key, label, Icon }) => (
            <div key={key} className="flex items-center gap-1.5 text-[11px] text-gray-400 dark:text-d-muted">
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Sessiz saat */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 dark:text-d-muted mb-3">Sessiz saat</h3>
        <div className="p-4 bg-gray-50 dark:bg-d-search rounded-xl space-y-3">
          <p className="text-xs text-gray-500 dark:text-d-muted">
            Belirlediğiniz saatler arasında ses ve masaüstü bildirimleri devre dışı kalır.
            Hat bağlantı kesintileri bu kural kapsamı dışındadır.
          </p>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <label className="block text-xs text-gray-500 dark:text-d-muted mb-1">Başlangıç</label>
              <input
                type="time"
                value={appSettings.quietHoursStart ?? ''}
                onChange={(e) => onQuietHoursChange(e.target.value, appSettings.quietHoursEnd)}
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-d-border bg-white dark:bg-d-hover text-gray-800 dark:text-d-text focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-gray-500 dark:text-d-muted mb-1">Bitiş</label>
              <input
                type="time"
                value={appSettings.quietHoursEnd ?? ''}
                onChange={(e) => onQuietHoursChange(appSettings.quietHoursStart, e.target.value)}
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-d-border bg-white dark:bg-d-hover text-gray-800 dark:text-d-text focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {(appSettings.quietHoursStart || appSettings.quietHoursEnd) && (
              <button
                onClick={() => onQuietHoursChange(null, null)}
                className="mt-5 text-xs text-red-500 hover:text-red-600 whitespace-nowrap"
              >
                Temizle
              </button>
            )}
          </div>
        </div>
      </div>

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

const ChatSettings = ({ appSettings, onMuteArchivedChange }) => (
  <div className="space-y-6">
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

const SettingDetail = ({
  selectedCategory,
  setSelectedCategory,
  appSettings,
  onMuteArchivedChange,
  onNotifyTypesChange,
  onQuietHoursChange,
  people,
  onShowBlockedList,
  wideMode,
  isMobile,
}) => {
  const categoryTitles = {
    notifications: 'Bildirimler',
    privacy: 'Gizlilik',
    chats: 'Sohbetler',
  };

  const renderContent = () => {
    switch (selectedCategory) {
      case 'notifications':
        return (
          <NotificationSettings
            appSettings={appSettings}
            onNotifyTypesChange={onNotifyTypesChange}
            onQuietHoursChange={onQuietHoursChange}
          />
        );
      case 'privacy':
        return <PrivacySettings people={people} onShowBlockedList={onShowBlockedList} />;
      case 'chats':
        return <ChatSettings
          appSettings={appSettings}
          onMuteArchivedChange={onMuteArchivedChange}
        />;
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
          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
            {renderContent()}
          </div>
        </>
      ) : null}
    </section>
  );
};

export default SettingDetail;
