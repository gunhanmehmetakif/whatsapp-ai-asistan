import { useRef, useEffect } from 'react';

const ContextMenu = ({
  contextMenu,
  contextMenuPerson,
  onArchive,
  onMute,
  onPin,
  onMarkUnread,
  onToggleFavorite,
  onBlock,
  onDelete,
  onClose,
}) => {
  const contextMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target)) {
        onClose();
      }
    };
    if (contextMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [contextMenu, onClose]);

  if (!contextMenu) return null;

  return (
    <div
      ref={contextMenuRef}
      className="fixed bg-white dark:bg-d-header rounded-lg shadow-2xl py-2 z-[9999] min-w-[220px] border border-gray-200 dark:border-d-border"
      style={{
        left: `${contextMenu.x}px`,
        top: `${contextMenu.y}px`,
      }}
    >
      <button
        onClick={onArchive}
        className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
        </svg>
        {contextMenuPerson?.is_archived ? 'Arşivden çıkar' : 'Sohbeti arşivle'}
      </button>
      <button
        onClick={onMute}
        className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
        </svg>
        {contextMenuPerson?.is_muted ? 'Bildirimleri aç' : 'Sessiz al'}
      </button>
      <button
        onClick={onPin}
        className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
        </svg>
        {contextMenuPerson?.is_pinned ? 'Sabitlemeyi kaldır' : 'Sohbeti sabitle'}
      </button>
      <button
        onClick={onMarkUnread}
        className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 19v-8.93a2 2 0 01.89-1.664l7-4.666a2 2 0 012.22 0l7 4.666A2 2 0 0121 10.07V19M3 19a2 2 0 002 2h14a2 2 0 002-2M3 19l6.75-4.5M21 19l-6.75-4.5M3 10l6.75 4.5M21 10l-6.75 4.5m0 0l-1.14.76a2 2 0 01-2.22 0l-1.14-.76" />
        </svg>
        Okunmadı işaretle
      </button>
      <button
        onClick={onToggleFavorite}
        className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
      >
        <svg className="w-4 h-4 text-yellow-500" fill={contextMenuPerson?.is_favorite ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
        </svg>
        {contextMenuPerson?.is_favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
      </button>
      <div className="border-t border-gray-200 dark:border-d-border my-2"></div>
      <button
        onClick={onBlock}
        className="w-full px-4 py-2.5 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
        </svg>
        {contextMenuPerson?.is_blocked ? 'Engeli kaldır' : 'Engelle'}
      </button>
      <button
        onClick={onDelete}
        className="w-full px-4 py-2.5 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
        Sohbeti sil
      </button>
    </div>
  );
};

export default ContextMenu;
