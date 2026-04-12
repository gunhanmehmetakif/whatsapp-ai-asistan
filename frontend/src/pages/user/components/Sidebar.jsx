import { MessageCircle, Settings, Archive, HelpCircle, Ticket, Wifi } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';

const Sidebar = ({ viewMode, setViewMode, archivedUnreadCount, openTicketsCount, onOpenSettings, user, connected, onOpenSupport, phoneNumbers = [] }) => {
  const { modules, isAdmin } = useAuth();
  const hasTickets = isAdmin || modules.includes('tickets');
  const hasEvolutionPhones = phoneNumbers.some(p => p.connection_type === 'evolution_qr');
  const hasDisconnected = phoneNumbers.some(p =>
    p.connection_type === 'evolution_qr' &&
    p.connection_status !== 'open' &&
    p.connection_status !== 'connecting' &&
    p.connection_status !== 'unknown'
  );
  return (
    <aside className="w-16 hidden md:flex flex-col items-center py-4 bg-gray-50 dark:bg-d-sidebar border-r border-gray-200 dark:border-d-border shrink-0">
      {/* Online Status */}
      <div className="mb-4">
        <span className={`text-[10px] px-2 py-1 rounded-full whitespace-nowrap ${connected ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
          {connected ? '🟢' : '🔴'}
        </span>
      </div>

      <div className="flex flex-col gap-6 items-center flex-1">
        <button
          onClick={() => setViewMode('chats')}
          className={`p-2 rounded-full group transition-colors ${
            viewMode === 'chats' ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'hover:bg-emerald-50 dark:hover:bg-white/10'
          }`}
        >
          <MessageCircle className={`w-7 h-7 transition-colors ${
            viewMode === 'chats' ? 'text-emerald-600' : 'text-gray-600 dark:text-d-muted group-hover:text-emerald-600'
          }`} />
        </button>
        <button
          onClick={() => setViewMode('archived')}
          className={`relative p-2 rounded-full group transition-colors ${
            viewMode === 'archived' ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'hover:bg-emerald-50 dark:hover:bg-white/10'
          }`}
          title="Arşiv"
        >
          <Archive className={`w-7 h-7 transition-colors ${
            viewMode === 'archived' ? 'text-emerald-600' : 'text-gray-600 dark:text-d-muted group-hover:text-emerald-600'
          }`} />
          {archivedUnreadCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-emerald-600 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
              {archivedUnreadCount > 99 ? '99+' : archivedUnreadCount}
            </span>
          )}
        </button>
        {hasTickets && (
          <button
            onClick={() => setViewMode('tickets')}
            className={`relative p-2 rounded-full group transition-colors ${
              viewMode === 'tickets' ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'hover:bg-emerald-50 dark:hover:bg-white/10'
            }`}
            title="Talepler"
          >
            <Ticket className={`w-7 h-7 transition-colors ${
              viewMode === 'tickets' ? 'text-emerald-600' : 'text-gray-600 dark:text-d-muted group-hover:text-emerald-600'
            }`} />
            {openTicketsCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                {openTicketsCount > 99 ? '99+' : openTicketsCount}
              </span>
            )}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-6 items-center">
        {hasEvolutionPhones && (
          <button
            onClick={() => setViewMode('phones')}
            className={`relative p-2 rounded-full group transition-colors ${
              viewMode === 'phones' ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'hover:bg-gray-200 dark:hover:bg-white/10'
            }`}
            title="WhatsApp Hatları"
          >
            <Wifi className={`w-7 h-7 transition-colors ${
              viewMode === 'phones' ? 'text-emerald-600' : 'text-gray-600 dark:text-d-muted group-hover:text-emerald-600'
            }`} />
            {hasDisconnected && viewMode !== 'phones' && (
              <span className="absolute top-0 right-0 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-d-sidebar" />
            )}
          </button>
        )}
        <button
          onClick={onOpenSupport}
          className="p-2 rounded-full group transition-colors hover:bg-blue-50 dark:hover:bg-blue-900/20"
          title="Destek Talebi"
        >
          <HelpCircle className="w-7 h-7 text-blue-600 dark:text-blue-400 group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors" />
        </button>
        <button
          onClick={() => {
            setViewMode('settings');
            onOpenSettings();
          }}
          className={`p-2 rounded-full group transition-colors ${
            viewMode === 'settings' ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'hover:bg-gray-200 dark:hover:bg-white/10'
          }`}
        >
          <Settings className={`w-7 h-7 transition-colors ${
            viewMode === 'settings' ? 'text-emerald-600' : 'text-gray-600 dark:text-d-muted group-hover:text-emerald-600'
          }`} />
        </button>
        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-gray-300 dark:border-d-border bg-emerald-600 text-white flex items-center justify-center font-bold text-sm cursor-pointer hover:border-emerald-500 transition-colors">
          {user?.fullName?.charAt(0)?.toUpperCase() || '?'}
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
