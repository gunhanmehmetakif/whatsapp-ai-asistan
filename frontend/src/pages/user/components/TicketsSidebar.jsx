import { useState, useEffect, useCallback } from 'react';
import { X, Plus, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../../../config/api';
import { useSocket } from '../../../context/SocketContext';

const STATUS_CFG = {
  acik:    { label: 'Açık',    dotCls: 'bg-red-500',    badgeCls: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  islemde: { label: 'İşlemde', dotCls: 'bg-yellow-500', badgeCls: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300' },
  kapali:  { label: 'Kapalı',  dotCls: 'bg-gray-400',   badgeCls: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' },
};

function StatusBadge({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.acik;
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-medium ${c.badgeCls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dotCls}`} />
      {c.label}
    </span>
  );
}

function fmtShort(d) {
  if (!d) return '';
  const diff = Math.floor((Date.now() - new Date(d)) / 86400000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  return new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

const SORT_PRIORITY = { acik: 0, islemde: 1, kapali: 2 };
function sortTickets(arr) {
  return [...arr].sort((a, b) => {
    const ap = SORT_PRIORITY[a.status] ?? 3;
    const bp = SORT_PRIORITY[b.status] ?? 3;
    if (ap !== bp) return ap - bp;
    return new Date(b.created_at) - new Date(a.created_at);
  });
}

/**
 * TicketsSidebar — Chat header'ının sağından açılan talep paneli.
 * PersonInfoPanel ile aynı mimari: `show` prop'u ile daraltılır/açılır.
 */
const TicketsSidebar = ({ show, selectedSession, onClose }) => {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const { socket } = useSocket();

  // session_id'den telefon numarasını çıkar
  const sessionPhone = selectedSession?.session_id
    ? selectedSession.session_id
        .replace('@s.whatsapp.net', '')
        .replace('@lid', '')
        .replace(/[^0-9+]/g, '')
    : '';

  const loadTickets = useCallback(async () => {
    if (!sessionPhone) return;
    setLoading(true);
    try {
      const digits = sessionPhone.replace(/\D/g, '').slice(-10);
      const res = await api.get(`/tickets?phone=${digits}`);
      setTickets(sortTickets(res.data));
    } catch (e) {
      console.error('[TicketsSidebar] Load error:', e);
    } finally {
      setLoading(false);
    }
  }, [sessionPhone]);

  useEffect(() => {
    if (show) {
      loadTickets();
      setExpandedId(null);
      setShowNewForm(false);
      setNewDesc('');
    }
  }, [show, loadTickets]);

  // Başka sekme/cihazdan ticket değişince, panel açıksa ve bu konuşmayla ilgiliyse yenile
  useEffect(() => {
    if (!socket || !show) return;
    const handler = ({ action, ticket }) => {
      if (action === 'deleted') {
        setTickets(prev => sortTickets(prev.filter(t => t.id !== ticket.id)));
        return;
      }
      // Bu konuşmanın telefonu ticket'inkiyle eşleşiyor mu?
      const sessionDigits = sessionPhone.replace(/\D/g, '').slice(-9);
      const ticketDigits = (ticket?.phone || '').replace(/\D/g, '').slice(-9);
      if (sessionDigits && ticketDigits && sessionDigits === ticketDigits) {
        if (action === 'created') {
          setTickets(prev => sortTickets([ticket, ...prev.filter(t => t.id !== ticket.id)]));
        } else {
          setTickets(prev => sortTickets(prev.map(t => t.id === ticket.id ? ticket : t)));
        }
      }
    };
    socket.on('ticket:changed', handler);
    return () => socket.off('ticket:changed', handler);
  }, [socket, show, sessionPhone]);

  const handleStatus = async (id, status) => {
    try {
      const res = await api.put(`/tickets/${id}/status`, { status });
      setTickets(prev => sortTickets(prev.map(t => t.id === id ? res.data : t)));
    } catch (e) {
      alert(e.response?.data?.error || 'Durum güncellenemedi');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newDesc.trim()) return;
    setCreating(true);
    try {
      const phone = selectedSession?.session_id
        ?.replace('@s.whatsapp.net', '')
        ?.replace('@lid', '') || '';
      const res = await api.post('/tickets', { phone, description: newDesc.trim() });
      setTickets(prev => sortTickets([res.data, ...prev]));
      setNewDesc('');
      setShowNewForm(false);
    } catch (e) {
      alert(e.response?.data?.error || 'Talep oluşturulamadı');
    } finally {
      setCreating(false);
    }
  };

  const openCount = tickets.filter(t => t.status !== 'kapali').length;

  return (
    <aside
      className={`bg-white dark:bg-d-panel border-l border-gray-200 dark:border-d-border flex flex-col flex-shrink-0 transition-all duration-300 overflow-hidden ${
        show ? 'w-[300px]' : 'w-0 border-l-0'
      }`}
    >
      {show && (
        <>
          {/* Panel Header */}
          <div className="h-[60px] px-4 flex items-center gap-2 border-b border-gray-200 dark:border-d-border bg-gray-50 dark:bg-d-header shrink-0">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Talepler</p>
              {openCount > 0 && (
                <p className="text-xs text-red-500">{openCount} açık</p>
              )}
            </div>
            <button
              onClick={() => { setShowNewForm(f => !f); setNewDesc(''); }}
              title="Yeni Talep"
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
            >
              <Plus className="w-4 h-4 text-emerald-600" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
              title="Kapat"
            >
              <X className="w-4 h-4 text-gray-500 dark:text-gray-400" />
            </button>
          </div>

          {/* Yeni talep formu */}
          {showNewForm && (
            <form
              onSubmit={handleCreate}
              className="p-3 border-b border-gray-100 dark:border-white/5 bg-emerald-50/60 dark:bg-emerald-900/10 space-y-2 shrink-0"
            >
              <textarea
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="Talep açıklaması..."
                rows={2}
                autoFocus
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-white/10 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white placeholder:text-gray-400 resize-none focus:ring-2 focus:ring-emerald-500/30 outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={creating || !newDesc.trim()}
                  className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-medium transition-colors"
                >
                  {creating ? 'Oluşturuluyor...' : 'Oluştur'}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowNewForm(false); setNewDesc(''); }}
                  className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                >
                  İptal
                </button>
              </div>
            </form>
          )}

          {/* Talep listesi */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-10">
                <div className="w-6 h-6 border-[3px] border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
              </div>
            ) : tickets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
                <AlertCircle className="w-7 h-7 text-gray-300 dark:text-gray-600 mb-2" />
                <p className="text-sm text-gray-500 dark:text-gray-400">Bu kişiye ait talep yok</p>
                <button
                  onClick={() => setShowNewForm(true)}
                  className="mt-3 text-xs text-emerald-600 hover:text-emerald-700 font-medium"
                >
                  + Yeni talep oluştur
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-white/[0.04]">
                {tickets.map(ticket => (
                  <div key={ticket.id} className="px-4 py-3">
                    <button
                      className="w-full text-left"
                      onClick={() => setExpandedId(prev => prev === ticket.id ? null : ticket.id)}
                    >
                      <div className="flex items-start gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className="text-[11px] font-mono text-gray-400 dark:text-gray-500">#{ticket.id}</span>
                            <StatusBadge status={ticket.status} />
                            <span className="text-[11px] text-gray-400 ml-auto">{fmtShort(ticket.created_at)}</span>
                          </div>
                          <p className="text-sm text-gray-800 dark:text-gray-200 leading-snug line-clamp-2">
                            {ticket.description}
                          </p>
                          {ticket.notes && (
                            <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5 truncate">{ticket.notes}</p>
                          )}
                        </div>
                        <div className="flex-shrink-0 mt-0.5">
                          {expandedId === ticket.id
                            ? <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
                            : <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                          }
                        </div>
                      </div>
                    </button>

                    {expandedId === ticket.id && (
                      <div className="mt-2 pt-2 border-t border-gray-100 dark:border-white/5 flex flex-wrap gap-1.5">
                        {ticket.status === 'acik' && (
                          <button
                            onClick={() => handleStatus(ticket.id, 'islemde')}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-yellow-100 text-yellow-800 hover:bg-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 transition-colors"
                          >
                            İşleme Al
                          </button>
                        )}
                        {ticket.status !== 'kapali' && (
                          <button
                            onClick={() => handleStatus(ticket.id, 'kapali')}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10 transition-colors"
                          >
                            Kapat
                          </button>
                        )}
                        {(ticket.status === 'islemde' || ticket.status === 'kapali') && (
                          <button
                            onClick={() => handleStatus(ticket.id, 'acik')}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                          >
                            {ticket.status === 'kapali' ? 'Yeniden Aç' : 'Geri Al'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};

export default TicketsSidebar;
