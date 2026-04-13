import { useState, useEffect, useCallback } from 'react';
import { Plus, X, ChevronRight, AlertCircle, Clock, CheckCircle, Trash2, MessageSquare, Edit3 } from 'lucide-react';
import api from '../../../config/api';
import MobileMenuButton from '../../../components/MobileMenuButton';
import { useSocket } from '../../../context/SocketContext';

// ─── Yardımcılar ────────────────────────────────────────────────────────────

const STATUS_CFG = {
  acik:    { label: 'Açık',    dotCls: 'bg-red-500',    badgeCls: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  islemde: { label: 'İşlemde', dotCls: 'bg-yellow-500', badgeCls: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300' },
  kapali:  { label: 'Kapalı',  dotCls: 'bg-gray-400',   badgeCls: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' },
};

function StatusBadge({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.acik;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badgeCls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dotCls}`} />
      {c.label}
    </span>
  );
}

function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })
    + ' ' + new Date(d).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function fmtShort(d) {
  if (!d) return '';
  const diff = Math.floor((Date.now() - new Date(d)) / 86400000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  return new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

// Kişi listesindeki telefon → people listesindeki kişiyi bul (rakam bazlı esnek)
function findPerson(phone, people) {
  const digits = phone.replace(/\D/g, '');
  if (!digits || digits.length < 7) return null;
  const suffix = digits.slice(-9);
  return people.find(p => {
    const s = (p.session_id || '').replace('@s.whatsapp.net', '').replace('@lid', '').replace(/\D/g, '');
    return s.endsWith(suffix) || suffix.endsWith(s.slice(-9));
  }) || null;
}

// ─── Talep Detay Modali ──────────────────────────────────────────────────────

function DetailModal({ contact, people, onClose, onStatusUpdate, onDelete, onOpenChat }) {
  const [tickets, setTickets] = useState(
    [...(contact.tickets || [])].sort((a, b) => {
      const p = { acik: 0, islemde: 1, kapali: 2 };
      if ((p[a.status] ?? 3) !== (p[b.status] ?? 3)) return (p[a.status] ?? 3) - (p[b.status] ?? 3);
      return new Date(b.created_at) - new Date(a.created_at);
    })
  );
  const [editingNotes, setEditingNotes] = useState(null);
  const [notesText, setNotesText] = useState('');
  const [busy, setBusy] = useState(false);

  const person = findPerson(contact.phone, people);
  const displayName = person?.name || contact.phone;

  const updateCounts = (list) => ({
    open_count: list.filter(t => t.status === 'acik').length,
    processing_count: list.filter(t => t.status === 'islemde').length,
    closed_count: list.filter(t => t.status === 'kapali').length,
  });

  const handleStatus = async (id, status) => {
    setBusy(true);
    try {
      const res = await api.put(`/tickets/${id}/status`, { status });
      const updated = tickets.map(t => t.id === id ? res.data : t);
      const sorted = updated.sort((a, b) => {
        const p = { acik: 0, islemde: 1, kapali: 2 };
        if ((p[a.status] ?? 3) !== (p[b.status] ?? 3)) return (p[a.status] ?? 3) - (p[b.status] ?? 3);
        return new Date(b.created_at) - new Date(a.created_at);
      });
      setTickets(sorted);
      onStatusUpdate?.({ ...contact, tickets: sorted, ...updateCounts(sorted) }, res.data);
    } catch (e) {
      alert(e.response?.data?.error || 'Durum güncellenemedi');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNotes = async (id) => {
    try {
      const res = await api.put(`/tickets/${id}/notes`, { notes: notesText });
      setTickets(prev => prev.map(t => t.id === id ? res.data : t));
      setEditingNotes(null);
    } catch (e) {
      alert(e.response?.data?.error || 'Not kaydedilemedi');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Bu talep kalıcı olarak silinecek. Onaylıyor musunuz?')) return;
    try {
      await api.delete(`/tickets/${id}`);
      const remaining = tickets.filter(t => t.id !== id);
      setTickets(remaining);
      onDelete?.({ ...contact, tickets: remaining, ...updateCounts(remaining) }, id);
      if (remaining.length === 0) onClose();
    } catch (e) {
      alert(e.response?.data?.error || 'Talep silinemedi');
    }
  };

  const getTimeline = (ticket) => {
    const steps = [{ label: 'Açık', time: ticket.created_at, done: true }];
    if (ticket.processing_at || ticket.status === 'islemde' || ticket.status === 'kapali') {
      steps.push({ label: 'İşlemde', time: ticket.processing_at, done: !!ticket.processing_at });
    }
    if (ticket.closed_at || ticket.status === 'kapali') {
      steps.push({ label: 'Kapatıldı', time: ticket.closed_at, done: !!ticket.closed_at });
    }
    return steps;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center gap-3 p-5 border-b border-gray-200 dark:border-white/10 shrink-0">
          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-gray-900 dark:text-white truncate">{displayName}</p>
            {person?.name && <p className="text-xs text-gray-500 dark:text-gray-400">{contact.phone}</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {person && (
              <button
                onClick={() => onOpenChat(person)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                Sohbete Başla
              </button>
            )}
            <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
              <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
            </button>
          </div>
        </div>

        {/* Özet sayaçlar */}
        <div className="px-5 py-2.5 bg-gray-50 dark:bg-white/[0.03] flex items-center gap-4 text-xs shrink-0 border-b border-gray-100 dark:border-white/5">
          <span className="text-gray-400">{tickets.length} talep</span>
          {contact.open_count > 0 && <span className="text-red-600 dark:text-red-400 font-medium">{contact.open_count} açık</span>}
          {contact.processing_count > 0 && <span className="text-yellow-600 dark:text-yellow-400 font-medium">{contact.processing_count} işlemde</span>}
          {contact.closed_count > 0 && <span className="text-gray-400">{contact.closed_count} kapalı</span>}
        </div>

        {/* Talep listesi */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tickets.length === 0 && (
            <p className="text-center text-gray-400 py-8">Talep bulunamadı</p>
          )}

          {tickets.map(ticket => (
            <div
              key={ticket.id}
              className="border border-gray-200 dark:border-white/10 rounded-xl p-4 space-y-3 hover:border-gray-300 dark:hover:border-white/20 transition-colors"
            >
              {/* Talep başlığı */}
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className="text-xs font-mono text-gray-400 dark:text-gray-500">#{ticket.id}</span>
                    <StatusBadge status={ticket.status} />
                    <span className="text-xs text-gray-400 ml-auto">{fmtShort(ticket.created_at)}</span>
                  </div>
                  <p className="text-sm text-gray-900 dark:text-white leading-relaxed">{ticket.description}</p>
                </div>
                <button
                  onClick={() => handleDelete(ticket.id)}
                  className="p-1.5 rounded-lg text-gray-300 dark:text-gray-600 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors flex-shrink-0 mt-0.5"
                  title="Talep sil"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Timeline */}
              <div className="pl-1">
                {getTimeline(ticket).map((step, i, arr) => (
                  <div key={step.label} className="flex items-start gap-2.5">
                    <div className="flex flex-col items-center">
                      <div className={`w-2.5 h-2.5 rounded-full border-2 mt-0.5 flex-shrink-0 ${
                        step.done
                          ? 'border-emerald-500 bg-emerald-500'
                          : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-zinc-900'
                      }`} />
                      {i < arr.length - 1 && (
                        <div className="w-px h-4 bg-gray-200 dark:bg-white/10 my-0.5" />
                      )}
                    </div>
                    <div className="pb-1.5">
                      <span className={`text-xs font-medium ${step.done ? 'text-gray-700 dark:text-gray-300' : 'text-gray-400'}`}>
                        {step.label}
                      </span>
                      {step.time && (
                        <span className="text-xs text-gray-400 dark:text-gray-500 ml-2">{fmtDate(step.time)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Notlar */}
              <div className="border-t border-gray-100 dark:border-white/5 pt-2">
                {editingNotes === ticket.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={notesText}
                      onChange={e => setNotesText(e.target.value)}
                      placeholder="Not ekle..."
                      rows={2}
                      autoFocus
                      className="w-full text-sm rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 px-3 py-2 focus:ring-2 focus:ring-emerald-500/30 focus:outline-none resize-none text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleSaveNotes(ticket.id)}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors"
                      >
                        Kaydet
                      </button>
                      <button
                        onClick={() => setEditingNotes(null)}
                        className="px-3 py-1 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 text-xs transition-colors"
                      >
                        İptal
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => { setEditingNotes(ticket.id); setNotesText(ticket.notes || ''); }}
                    className={`flex items-center gap-1.5 text-xs transition-colors ${
                      ticket.notes
                        ? 'text-gray-600 dark:text-gray-400 hover:text-emerald-600'
                        : 'text-gray-400 hover:text-emerald-600'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {ticket.notes || 'Not ekle...'}
                  </button>
                )}
              </div>

              {/* Durum aksiyonları */}
              <div className="flex items-center gap-2 flex-wrap">
                {ticket.status === 'acik' && (
                  <button
                    onClick={() => handleStatus(ticket.id, 'islemde')}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-yellow-100 text-yellow-800 hover:bg-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:hover:bg-yellow-900/50 disabled:opacity-50 transition-colors"
                  >
                    İşleme Al
                  </button>
                )}
                {ticket.status !== 'kapali' && (
                  <button
                    onClick={() => handleStatus(ticket.id, 'kapali')}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
                  >
                    Kapat
                  </button>
                )}
                {(ticket.status === 'islemde' || ticket.status === 'kapali') && (
                  <button
                    onClick={() => handleStatus(ticket.id, 'acik')}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-50 transition-colors"
                  >
                    {ticket.status === 'kapali' ? 'Yeniden Aç' : 'Geri Al'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {!person && (
          <div className="px-5 py-3 border-t border-gray-100 dark:border-white/5 shrink-0">
            <p className="text-xs text-gray-400 dark:text-gray-500 text-center">
              Bu numara sohbet listesiyle eşleştirilemedi — manuel sohbet açabilirsiniz
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Yeni Talep Modali ───────────────────────────────────────────────────────

function NewTicketModal({ onClose, onCreated }) {
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!phone.trim()) return setError('Telefon numarası zorunlu');
    if (!description.trim()) return setError('Açıklama zorunlu');
    setLoading(true);
    setError('');
    try {
      const res = await api.post('/tickets', { phone: phone.trim(), description: description.trim() });
      onCreated(res.data);
      onClose();
    } catch (e) {
      setError(e.response?.data?.error || 'Talep oluşturulamadı');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-white/10">
          <h2 className="font-semibold text-gray-900 dark:text-white">Yeni Talep Oluştur</h2>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Telefon Numarası <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="905321112233 veya 0532 111 22 33"
              autoFocus
              className="w-full px-3 py-2.5 border border-gray-200 dark:border-white/10 rounded-lg bg-white dark:bg-zinc-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Açıklama <span className="text-red-500">*</span>
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Talep konusunu açıklayın..."
              rows={3}
              className="w-full px-3 py-2.5 border border-gray-200 dark:border-white/10 rounded-lg bg-white dark:bg-zinc-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 outline-none transition-all resize-none"
            />
          </div>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 border border-gray-200 dark:border-white/10 rounded-lg text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
            >
              {loading ? 'Oluşturuluyor...' : 'Talep Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Ana Bileşen ─────────────────────────────────────────────────────────────

const TaleplerPanel = ({ people, onOpenChat }) => {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedContact, setSelectedContact] = useState(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { socket } = useSocket();

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/tickets?group_by=phone');
      setContacts(res.data);
    } catch (e) {
      console.error('Tickets load error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadContacts(); }, [loadContacts]);

  // Başka sekme/cihazdan ticket değişince listeyi yenile
  useEffect(() => {
    if (!socket) return;
    const handler = () => loadContacts();
    socket.on('ticket:changed', handler);
    return () => socket.off('ticket:changed', handler);
  }, [socket, loadContacts]);

  const handleCreated = () => loadContacts();

  const handleStatusUpdate = (updatedContact) => {
    setContacts(prev => {
      const list = prev.map(c => c.phone === updatedContact.phone ? updatedContact : c);
      return list.sort((a, b) => {
        const ap = a.open_count > 0 ? 0 : a.processing_count > 0 ? 1 : 2;
        const bp = b.open_count > 0 ? 0 : b.processing_count > 0 ? 1 : 2;
        if (ap !== bp) return ap - bp;
        return new Date(b.last_ticket_at) - new Date(a.last_ticket_at);
      });
    });
    if (selectedContact?.phone === updatedContact.phone) {
      setSelectedContact(updatedContact);
    }
  };

  const handleDelete = (updatedContact) => {
    if (updatedContact.tickets.length === 0) {
      setContacts(prev => prev.filter(c => c.phone !== updatedContact.phone));
      setSelectedContact(null);
    } else {
      handleStatusUpdate(updatedContact);
    }
  };

  const handleOpenChat = (person) => {
    setSelectedContact(null);
    onOpenChat(person);
  };

  const filtered = contacts.filter(c => {
    if (!searchQuery.trim()) return true;
    const name = findPerson(c.phone, people)?.name || '';
    return name.toLowerCase().includes(searchQuery.toLowerCase()) || c.phone.includes(searchQuery);
  });

  const openGroup = filtered.filter(c => c.open_count > 0 || c.processing_count > 0);
  const closedGroup = filtered.filter(c => c.open_count === 0 && c.processing_count === 0);
  const totalOpen = openGroup.reduce((s, c) => s + c.open_count + c.processing_count, 0);

  const renderCard = (contact) => {
    const person = findPerson(contact.phone, people);
    const name = person?.name;
    const initials = (name || contact.phone).charAt(0).toUpperCase();
    const hasOpen = contact.open_count > 0;
    const hasProcessing = contact.processing_count > 0;
    const dotCls = hasOpen ? 'bg-red-500' : hasProcessing ? 'bg-yellow-500' : 'bg-gray-400';
    const activeCount = contact.open_count + contact.processing_count;

    return (
      <button
        key={contact.phone}
        onClick={() => setSelectedContact(contact)}
        className="w-full text-left px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-white/[0.03] border-b border-gray-100 dark:border-white/5 last:border-b-0 transition-colors group"
      >
        <div className="flex items-center gap-3">
          <div className="relative flex-shrink-0">
            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-semibold text-sm">
              {initials}
            </div>
            <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-d-panel ${dotCls}`} />
          </div>

          <div className="flex-1 min-w-0">
            {name && <p className="text-sm font-semibold text-gray-900 dark:text-white truncate leading-tight">{name}</p>}
            <p className={`text-sm truncate ${name ? 'text-gray-500 dark:text-gray-400 text-xs' : 'text-gray-900 dark:text-white font-medium'}`}>
              {contact.phone}
            </p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              {contact.open_count > 0 && (
                <span className="text-[11px] text-red-600 dark:text-red-400 font-medium">{contact.open_count} açık</span>
              )}
              {contact.processing_count > 0 && (
                <span className="text-[11px] text-yellow-600 dark:text-yellow-400 font-medium">{contact.processing_count} işlemde</span>
              )}
              {contact.closed_count > 0 && (
                <span className="text-[11px] text-gray-400">{contact.closed_count} kapalı</span>
              )}
              {contact.last_ticket_at && (
                <span className="text-[11px] text-gray-400 ml-auto">{fmtShort(contact.last_ticket_at)}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {activeCount > 0 && (
              <span className={`min-w-[20px] h-5 flex items-center justify-center rounded-full text-white text-[11px] font-bold px-1 ${hasOpen ? 'bg-red-500' : 'bg-yellow-500'}`}>
                {activeCount}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-gray-300 dark:text-gray-600 group-hover:text-gray-500 transition-colors" />
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-d-panel overflow-hidden">

      {/* Header */}
      <div className="shrink-0 h-[60px] px-4 flex items-center gap-3 border-b border-gray-200 dark:border-d-border bg-gray-50 dark:bg-d-header">
        <MobileMenuButton />
        <div className="flex-1 min-w-0">
          <h1 className="font-semibold text-gray-900 dark:text-white text-base">Talepler</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {totalOpen > 0 ? `${totalOpen} açık talep` : 'Açık talep yok'}
          </p>
        </div>
        <button
          onClick={() => setShowNewModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Yeni Talep</span>
        </button>
      </div>

      {/* Arama */}
      <div className="shrink-0 px-3 py-2.5 border-b border-gray-100 dark:border-white/5">
        <input
          type="text"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="İsim veya numara ara..."
          className="w-full px-3 py-2 bg-gray-100 dark:bg-white/5 rounded-lg text-sm text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all"
        />
      </div>

      {/* Liste */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-14">
            <div className="w-8 h-8 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-16 h-16 bg-gray-100 dark:bg-white/5 rounded-full flex items-center justify-center mb-4">
              <AlertCircle className="w-7 h-7 text-gray-300 dark:text-gray-600" />
            </div>
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
              {searchQuery ? 'Sonuç bulunamadı' : 'Henüz talep yok'}
            </p>
            {!searchQuery && (
              <p className="text-xs text-gray-400 mb-4">
                Müşteri taleplerini takip etmek için yeni talep oluşturun
              </p>
            )}
            {!searchQuery && (
              <button
                onClick={() => setShowNewModal(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors"
              >
                <Plus className="w-4 h-4" />
                Yeni Talep Oluştur
              </button>
            )}
          </div>
        ) : (
          <>
            {openGroup.length > 0 && (
              <div>{openGroup.map(renderCard)}</div>
            )}
            {closedGroup.length > 0 && (
              <div>
                <div className="px-4 py-2 bg-gray-50 dark:bg-white/[0.02] border-y border-gray-100 dark:border-white/5">
                  <span className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                    Kapalı — {closedGroup.length} kişi
                  </span>
                </div>
                {closedGroup.map(renderCard)}
              </div>
            )}
          </>
        )}
      </div>

      {/* Detay modali */}
      {selectedContact && (
        <DetailModal
          contact={selectedContact}
          people={people}
          onClose={() => setSelectedContact(null)}
          onStatusUpdate={handleStatusUpdate}
          onDelete={handleDelete}
          onOpenChat={handleOpenChat}
        />
      )}

      {/* Yeni talep modali */}
      {showNewModal && (
        <NewTicketModal
          onClose={() => setShowNewModal(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
};

export default TaleplerPanel;
