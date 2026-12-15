import { Search, MessageSquarePlus, Loader2, Phone, Users } from 'lucide-react';
import MobileMenuButton from '../../../components/MobileMenuButton';
import { formatMessageTime, formatContact } from '../utils/chatUtils';

// Hat badge renkleri (index bazlı)
const PHONE_COLORS = [
  'bg-blue-500', 'bg-purple-500', 'bg-orange-500', 'bg-pink-500',
  'bg-teal-500', 'bg-indigo-500', 'bg-red-500', 'bg-cyan-500'
];

const ChatItem = ({ chat, isSelected, onSelect, onContextMenu, renderLastMessage, formatTime, phoneNumbers }) => {
  // Gri görünüm: kişi senkron edilmemiş VE hiç mesajı yok (yalnız Evolution
  // listesinde). Son mesajı olan kişiler normal gösterilir — sync yine de
  // tıklamada tetiklenir ama UI gri kalmasın.
  const isUnsynced = chat.history_synced_at == null && !chat.last_message_data;
  const isSyncing  = chat.__syncing === true;
  const isGroup    = chat.is_group === true;

  return (
    <div
      onClick={() => onSelect(chat)}
      onContextMenu={(e) => onContextMenu(e, chat)}
      className={`flex items-center gap-3 px-3 py-2.5 mx-2 my-0.5 rounded-xl cursor-pointer transition-all duration-200 ${
        isSelected
          ? 'bg-gray-300/70 dark:bg-white/[0.15]'
          : 'hover:bg-gray-200/80 dark:hover:bg-white/10'
      } ${isUnsynced && !isSelected ? 'opacity-60' : ''}`}
      style={{
        animation: chat.isNew ? 'slideDown 0.3s ease-out' : 'none'
      }}
    >
      <div className="relative shrink-0">
        <div className={`w-12 h-12 rounded-full text-white flex items-center justify-center font-bold text-lg overflow-hidden ${
          isGroup ? 'bg-indigo-600' : 'bg-emerald-600'
        }`}>
          {chat.profile_pic_url ? (
            <img src={chat.profile_pic_url} alt="" className="w-full h-full object-cover"
                 onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          ) : isGroup ? (
            <Users className="w-6 h-6" />
          ) : (
            chat.name?.charAt(0)?.toUpperCase() || '?'
          )}
        </div>
        {isSyncing && (
          <div className="absolute -bottom-0.5 -right-0.5 bg-white dark:bg-d-panel rounded-full p-0.5 shadow">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-baseline mb-0.5">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <h3 className="font-medium text-base truncate text-gray-900 dark:text-d-text">{chat.name || formatContact(chat.session_id)}</h3>
            {chat.is_pinned && (
              <svg className="w-3.5 h-3.5 text-gray-500 dark:text-d-muted shrink-0" fill="currentColor" viewBox="0 0 24 24">
                <path d="M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12Z"/>
              </svg>
            )}
            {chat.is_favorite && (
              <svg className="w-4 h-4 text-yellow-500 fill-current shrink-0" viewBox="0 0 24 24">
                <path d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z"/>
              </svg>
            )}
            {chat.is_muted && (
              <svg className="w-3.5 h-3.5 text-gray-400 dark:text-d-muted shrink-0" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12,4L9.91,6.09L12,8.18M4.27,3L3,4.27L7.73,9H3V15H7L12,20V13.27L16.25,17.53C15.58,18.04 14.83,18.46 14,18.7V20.77C15.38,20.45 16.63,19.82 17.68,18.96L19.73,21L21,19.73L12,10.73M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12Z"/>
              </svg>
            )}
          </div>
          <span className={`text-xs font-semibold ${(chat.unread_count && parseInt(chat.unread_count, 10) > 0) ? 'text-emerald-600' : 'text-gray-500 dark:text-d-muted'}`}>
            {formatTime(chat.last_message_at)}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-1 flex-1 min-w-0">
            {phoneNumbers && phoneNumbers.length > 1 && chat.phone_number_name && (
              <span className={`text-[10px] text-white px-1.5 py-0.5 rounded-sm shrink-0 ${
                PHONE_COLORS[(phoneNumbers.findIndex(pn => pn.id === chat.phone_number_id) || 0) % PHONE_COLORS.length]
              }`}>
                {chat.phone_number_name}
              </span>
            )}
            {renderLastMessage(chat)}
          </div>
          <div className="flex items-center gap-2">
            {chat.is_archived && (
              <span className="flex items-center justify-center h-5 text-xs text-white font-semibold px-2 py-0.5 bg-gray-500 rounded">
                Arşivlenmiş
              </span>
            )}
            {chat.unread_count > 0 && (
              <span className="flex items-center justify-center min-w-[20px] h-5 bg-emerald-600 rounded-full text-xs text-white font-bold px-1.5">
                {chat.unread_count}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const ChatList = ({
  viewMode,
  searchQuery,
  setSearchQuery,
  activeTab,
  setActiveTab,
  filteredPeople,
  selectedSession,
  onSelectPerson,
  onContextMenu,
  renderLastMessage,
  loadingPeople = false,
  onNewChat,
  phoneNumbers = [],
  phoneFilter,
  setPhoneFilter,
}) => {
  return (
    <section className="flex flex-col bg-white dark:bg-d-panel border-r border-gray-200 dark:border-d-border h-full">
      <header className="h-[60px] px-4 flex items-center justify-between bg-gray-50 dark:bg-d-header shrink-0">
        <div className="flex items-center gap-1">
          <MobileMenuButton />
          <h1 className="text-xl font-bold text-gray-900 dark:text-d-text">
            {viewMode === 'archived' ? 'Arşiv' : 'Sohbetler'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onNewChat}
            title="Yeni sohbet başlat"
            className="p-2 rounded-full hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors group"
          >
            <MessageSquarePlus className="w-5 h-5 text-gray-600 dark:text-d-muted group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
          </button>

        </div>
      </header>
      <div className="p-2 bg-white dark:bg-d-panel">
        <div className="flex items-center gap-2">
          <div className="relative flex items-center flex-1 bg-gray-50 dark:bg-d-search rounded-lg px-3 py-2 focus-within:bg-white dark:focus-within:bg-d-search/80 focus-within:ring-2 focus-within:ring-emerald-500/30 transition-all">
            <Search className="w-4 h-4 text-gray-500 dark:text-d-muted mr-3" />
            <input
              className="bg-transparent border-none focus:ring-0 text-sm w-full p-0 placeholder:text-gray-500 dark:placeholder:text-d-muted text-gray-900 dark:text-d-text focus:outline-none"
              placeholder="Sohbet ara veya yeni sohbet başlat"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {phoneNumbers.length > 1 && (
            <select
              value={phoneFilter || ''}
              onChange={(e) => setPhoneFilter(e.target.value ? parseInt(e.target.value, 10) : null)}
              className="bg-gray-50 dark:bg-d-search border border-gray-200 dark:border-d-border rounded-lg px-2 py-2 text-xs text-gray-700 dark:text-d-muted focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              title="Hat filtresi"
            >
              <option value="">Tüm Hatlar</option>
              {phoneNumbers.map(pn => (
                <option key={pn.id} value={pn.id}>{pn.name}</option>
              ))}
            </select>
          )}
        </div>
        {viewMode === 'chats' && (
          <div className="flex flex-wrap gap-2 mt-3 px-1">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all ${
                activeTab === 'all'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-d-search hover:bg-gray-200 dark:hover:bg-d-active text-gray-700 dark:text-d-muted'
              }`}
            >
              Tümü
            </button>
            <button
              onClick={() => setActiveTab('unread')}
              className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all ${
                activeTab === 'unread'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-d-search hover:bg-gray-200 dark:hover:bg-d-active text-gray-700 dark:text-d-muted'
              }`}
            >
              Okunmamış
            </button>
            <button
              onClick={() => setActiveTab('favorites')}
              className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all ${
                activeTab === 'favorites'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-d-search hover:bg-gray-200 dark:hover:bg-d-active text-gray-700 dark:text-d-muted'
              }`}
            >
              Favoriler
            </button>
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar pb-14 md:pb-0">
        {loadingPeople ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            <p className="text-sm text-gray-500 dark:text-d-muted">Yükleniyor...</p>
          </div>
        ) : filteredPeople.length === 0 ? (
          <p className="text-gray-500 dark:text-d-muted text-center mt-8">
            {viewMode === 'archived'
              ? 'Arşivlenmiş sohbet bulunamadı'
              : activeTab === 'favorites'
                ? 'Favori sohbet bulunamadı'
                : activeTab === 'unread'
                  ? 'Okunmamış mesaj yok'
                  : 'Sohbet bulunamadı'
            }
          </p>
        ) : (
          filteredPeople.map((chat) => (
            <ChatItem
              key={`${chat.session_id}_${chat.phone_number_id}`}
              chat={chat}
              isSelected={selectedSession?.session_id === chat.session_id && selectedSession?.phone_number_id === chat.phone_number_id}
              onSelect={onSelectPerson}
              onContextMenu={onContextMenu}
              renderLastMessage={renderLastMessage}
              formatTime={formatMessageTime}
              phoneNumbers={phoneNumbers}
            />
          ))
        )}
      </div>
    </section>
  );
};

export default ChatList;
