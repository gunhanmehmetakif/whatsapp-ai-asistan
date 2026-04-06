import React from 'react';
import { ArrowLeft } from 'lucide-react';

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
  people,
  onShowBlockedList,
  wideMode,
  isMobile,
}) => {
  const categoryTitles = {
    privacy: 'Gizlilik',
    chats: 'Sohbetler',
  };

  const renderContent = () => {
    switch (selectedCategory) {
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
