import { useState, useRef, useEffect } from 'react';
import { Search, MoreVertical, ArrowLeft, X, ChevronUp, ChevronDown, Ticket } from 'lucide-react';
import { formatContact } from '../utils/chatUtils';

const ChatHeader = ({
  selectedSession,
  connected,
  phoneNumbers,
  onMuteToggle,
  onFavoriteToggle,
  onArchiveToggle,
  onCloseChat,
  onOpenPersonInfo,
  onBlock,
  onClearChat,
  onDeleteChat,
  onMobileBack,
  onSearchChange,
  onMessageSelect,
  searchResultCount = 0,
  searchResultIndex = 0,
  onPrevMatch,
  onNextMatch,
  showTicketsSidebar,
  onToggleTicketsSidebar,
  ticketOpenCount = 0,
}) => {
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState('');
  const searchInputRef = useRef(null);
  const chatMenuRef = useRef(null);

  const toggleChatMenu = () => setShowChatMenu(prev => !prev);
  const closeChatMenu = () => setShowChatMenu(false);

  const openSearch = () => {
    setShowSearch(true);
    setTimeout(() => searchInputRef.current?.focus(), 50);
  };

  const closeSearch = () => {
    setShowSearch(false);
    setSearchText('');
    onSearchChange?.('');
  };

  const handleSearchInput = (e) => {
    setSearchText(e.target.value);
    onSearchChange?.(e.target.value);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') closeSearch();
    if (e.key === 'Enter') {
      e.shiftKey ? onPrevMatch?.() : onNextMatch?.();
    }
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target)) {
        closeChatMenu();
      }
    };
    if (showChatMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showChatMenu]);

  return (
    <header className="shrink-0 bg-gray-50 dark:bg-d-header border-b border-gray-200 dark:border-d-border">
      {/* Ana bar */}
      <div className="h-[60px] px-3 md:px-6 flex items-center justify-between">
        <div className="flex items-center gap-1 md:gap-3">
          {onMobileBack && (
            <button
              onClick={onMobileBack}
              className="md:hidden p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-d-muted" />
            </button>
          )}
          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold">
            {selectedSession.name?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <div>
            <h2 className="font-medium text-base text-gray-900 dark:text-d-text">{selectedSession.name || formatContact(selectedSession.session_id)}</h2>
            {phoneNumbers?.length > 1 && selectedSession.phone_number_name && (
              <p className="text-xs text-gray-500 dark:text-d-muted">via {selectedSession.phone_number_name}</p>
            )}
            {!connected && (
              <p className="text-xs text-red-500 dark:text-red-400">Bağlantı kesildi</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onToggleTicketsSidebar && (
            <button
              onClick={onToggleTicketsSidebar}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                showTicketsSidebar
                  ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                  : 'text-gray-600 dark:text-d-muted hover:bg-gray-200 dark:hover:bg-white/10'
              }`}
              title="Talepler"
            >
              <Ticket className="w-4 h-4" />
              <span className="hidden sm:inline text-xs">Talepler</span>
              {ticketOpenCount > 0 && (
                <span className="min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold px-1">
                  {ticketOpenCount > 99 ? '99+' : ticketOpenCount}
                </span>
              )}
            </button>
          )}
          <button
            onClick={openSearch}
            className={`p-2 rounded-full transition-colors ${
              showSearch
                ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600'
                : 'hover:bg-gray-200 dark:hover:bg-white/10'
            }`}
          >
            <Search className="w-5 h-5 text-gray-600 dark:text-d-muted" />
          </button>
          <div className="relative">
          <button
            onClick={toggleChatMenu}
            className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
          >
            <MoreVertical className="w-5 h-5 text-gray-600 dark:text-d-muted" />
          </button>

          {showChatMenu && (
            <div
              ref={chatMenuRef}
              className="absolute right-0 top-12 bg-white dark:bg-d-header rounded-lg shadow-2xl py-2 z-50 min-w-[220px] border border-gray-200 dark:border-d-border"
            >
              <button
                onClick={() => { onOpenPersonInfo(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Kişi bilgisi
              </button>
              <button
                onClick={() => { onMessageSelect?.(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Mesaj seç
              </button>
              <button
                onClick={() => { onMuteToggle(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  {selectedSession.is_muted && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />}
                </svg>
                {selectedSession.is_muted ? 'Bildirimleri aç' : 'Bildirimleri sessize al'}
              </button>
              <button
                onClick={() => { onFavoriteToggle(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill={selectedSession.is_favorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
                {selectedSession.is_favorite ? "Favorilerden çıkar" : "Favorilere ekle"}
              </button>
              <button
                onClick={() => { onArchiveToggle(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                </svg>
                {selectedSession.is_archived ? 'Arşivden çıkar' : 'Arşivle'}
              </button>
              <button
                onClick={() => { onCloseChat(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-3 text-sm text-gray-700 dark:text-d-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Sohbetten çık
              </button>
              <div className="border-t border-gray-200 dark:border-d-border my-2"></div>
              <button
                onClick={() => { onBlock(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                </svg>
                {selectedSession.is_blocked ? 'Engeli kaldır' : 'Engelle'}
              </button>
              <button
                onClick={() => { onClearChat(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Sohbeti temizle
              </button>
              <button
                onClick={() => { onDeleteChat(); closeChatMenu(); }}
                className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Sohbeti sil
              </button>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Arama barı */}
      {showSearch && (
        <div className="px-3 md:px-4 pb-2 flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-white dark:bg-d-search rounded-xl px-3 py-1.5 focus-within:ring-2 focus-within:ring-emerald-500/30 transition-all">
            <Search className="w-4 h-4 text-gray-400 dark:text-d-muted shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchText}
              onChange={handleSearchInput}
              onKeyDown={handleSearchKeyDown}
              placeholder="Mesajlarda ara..."
              className="flex-1 bg-transparent border-none focus:ring-0 focus:outline-none text-sm text-gray-900 dark:text-d-text placeholder:text-gray-400 dark:placeholder:text-d-muted"
            />
            {searchText && (
              <span className="text-xs text-gray-400 dark:text-d-muted shrink-0">
                {searchResultCount > 0 ? `${searchResultIndex + 1}/${searchResultCount}` : '0/0'}
              </span>
            )}
          </div>
          {searchText && searchResultCount > 0 && (
            <>
              <button
                onClick={onPrevMatch}
                className="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
                title="Önceki (Shift+Enter)"
              >
                <ChevronUp className="w-4 h-4 text-gray-600 dark:text-d-muted" />
              </button>
              <button
                onClick={onNextMatch}
                className="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
                title="Sonraki (Enter)"
              >
                <ChevronDown className="w-4 h-4 text-gray-600 dark:text-d-muted" />
              </button>
            </>
          )}
          <button
            onClick={closeSearch}
            className="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4 text-gray-600 dark:text-d-muted" />
          </button>
        </div>
      )}
    </header>
  );
};

export default ChatHeader;
