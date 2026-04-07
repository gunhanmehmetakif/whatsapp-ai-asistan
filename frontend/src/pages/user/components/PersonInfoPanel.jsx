import { X } from 'lucide-react';
import api from '../../../config/api';

const PersonInfoPanel = ({
  show,
  selectedSession,
  setSelectedSession,
  setPeople,
  editMode,
  setEditMode,
  editedName,
  setEditedName,
  editedAbout,
  setEditedAbout,
  showToast,
  onClose,
  onFavoriteToggle,
  onBlock,
  onDeleteChat,
}) => {
  const handleSave = async () => {
    try {
      await api.post(`/messages/update-person/${selectedSession.session_id}`, {
        name: editedName,
        about: editedAbout,
        phone_number_id: selectedSession.phone_number_id
      });
      setSelectedSession(prev => ({
        ...prev,
        name: editedName,
        bilgi: editedAbout
      }));
      setPeople(prev => prev.map(p =>
        p.session_id === selectedSession.session_id && p.phone_number_id === selectedSession.phone_number_id
          ? { ...p, name: editedName, bilgi: editedAbout }
          : p
      ));
      setEditMode(false);
      showToast('Değişiklikler kaydedildi', 'success');
    } catch (error) {
      showToast('Kaydetme başarısız: ' + error.message, 'error');
    }
  };

  const handleEditToggle = () => {
    if (editMode) {
      handleSave();
    } else {
      setEditMode(true);
      setEditedName(selectedSession?.name || '');
      setEditedAbout(selectedSession?.bilgi || '');
    }
  };

  return (
    <aside className={`bg-white dark:bg-d-panel border-l border-gray-200 dark:border-d-border overflow-y-auto transition-all duration-300 flex-shrink-0 ${
      show ? 'w-[400px]' : 'w-0 border-l-0'
    }`}>
      {show && (
        <>
          <div className="sticky top-0 bg-white dark:bg-d-header border-b border-gray-200 dark:border-d-border px-6 py-4 flex items-center justify-between z-10">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-d-text">Kişi Bilgisi</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={handleEditToggle}
                className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                title={editMode ? 'Kaydet' : 'Düzenle'}
              >
                {editMode ? (
                  <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5 text-gray-600 dark:text-d-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                )}
              </button>
              <button
                onClick={onClose}
                className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5 text-gray-600 dark:text-d-muted" />
              </button>
            </div>
          </div>

          <div className="p-6">
            {/* Avatar */}
            <div className="flex flex-col items-center mb-6">
              <div className="w-32 h-32 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-5xl mb-4">
                {selectedSession?.name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              {editMode ? (
                <input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  className="text-2xl font-semibold text-gray-900 dark:text-d-text text-center border-b-2 border-emerald-500 focus:outline-none px-2 py-1 dark:bg-transparent"
                  placeholder="İsim"
                />
              ) : (
                <h2 className="text-2xl font-semibold text-gray-900 dark:text-d-text">{selectedSession?.name || selectedSession?.session_id}</h2>
              )}
              <p className="text-sm text-gray-500 dark:text-d-muted mt-1">{selectedSession?.session_id}</p>
              {selectedSession?.phone_number_name && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">via {selectedSession.phone_number_name}</p>
              )}
            </div>

            {/* Info Sections */}
            <div className="space-y-6">
              {/* About */}
              <div>
                <h4 className="text-sm text-gray-500 dark:text-d-muted mb-2">Hakkında</h4>
                {editMode ? (
                  <textarea
                    value={editedAbout}
                    onChange={(e) => setEditedAbout(e.target.value)}
                    className="w-full text-base text-gray-800 dark:text-d-text border border-gray-300 dark:border-d-border rounded-lg px-3 py-2 focus:outline-none focus:border-emerald-500 dark:bg-d-search"
                    placeholder="Hakkında bilgisi girin"
                    rows="3"
                  />
                ) : (
                  <p className="text-base text-gray-800 dark:text-d-text">{selectedSession?.bilgi || 'Henüz bilgi yok'}</p>
                )}
              </div>

              {/* Phone */}
              <div>
                <h4 className="text-sm text-gray-500 dark:text-d-muted mb-2">Telefon</h4>
                <p className="text-base text-gray-800 dark:text-d-text">{selectedSession?.session_id}</p>
              </div>

              {/* Groups in common */}
              <div>
                <h4 className="text-sm text-gray-500 dark:text-d-muted mb-2">Ortak Gruplar</h4>
                <p className="text-base text-gray-400 dark:text-d-muted italic">Ortak grup yok</p>
              </div>

              {/* Status badges */}
              <div className="space-y-2">
                {selectedSession?.is_favorite && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg">
                    <svg className="w-5 h-5 text-yellow-500 fill-current" viewBox="0 0 24 24">
                      <path d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z"/>
                    </svg>
                    <span className="text-sm text-yellow-700 dark:text-yellow-400 font-medium">Favori sohbet</span>
                  </div>
                )}
                {selectedSession?.is_pinned && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                    <svg className="w-5 h-5 text-blue-500" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12Z"/>
                    </svg>
                    <span className="text-sm text-blue-700 dark:text-blue-400 font-medium">Sabitlenmiş</span>
                  </div>
                )}
                {selectedSession?.is_muted && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 dark:bg-d-search rounded-lg">
                    <svg className="w-5 h-5 text-gray-500 dark:text-d-muted" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12,4L9.91,6.09L12,8.18M4.27,3L3,4.27L7.73,9H3V15H7L12,20V13.27L16.25,17.53C15.58,18.04 14.83,18.46 14,18.7V20.77C15.38,20.45 16.63,19.82 17.68,18.96L19.73,21L21,19.73L12,10.73M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12Z"/>
                    </svg>
                    <span className="text-sm text-gray-700 dark:text-d-muted font-medium">Sessiz</span>
                  </div>
                )}
                {selectedSession?.is_blocked && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-red-50 dark:bg-red-900/20 rounded-lg">
                    <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                    </svg>
                    <span className="text-sm text-red-700 dark:text-red-400 font-medium">Engellenmiş</span>
                  </div>
                )}
                {selectedSession?.is_archived && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 dark:bg-d-search rounded-lg">
                    <svg className="w-5 h-5 text-gray-500 dark:text-d-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                    </svg>
                    <span className="text-sm text-gray-700 dark:text-d-muted font-medium">Arşivlenmiş</span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-4 border-t border-gray-200 dark:border-d-border">
                <button
                  onClick={onFavoriteToggle}
                  className="w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-d-hover/50 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors rounded-lg"
                >
                  <svg className="w-5 h-5 text-yellow-500" fill={selectedSession?.is_favorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                  </svg>
                  <span>{selectedSession?.is_favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}</span>
                </button>

                <button
                  onClick={onBlock}
                  className="w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors rounded-lg"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  </svg>
                  <span>
                    {selectedSession?.is_blocked ? 'Engeli kaldır' : 'Engelle'} - {selectedSession?.name || selectedSession?.session_id}
                  </span>
                </button>

                <button
                  onClick={onDeleteChat}
                  className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors rounded-lg"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  <span>Sohbeti sil</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </aside>
  );
};

export default PersonInfoPanel;
