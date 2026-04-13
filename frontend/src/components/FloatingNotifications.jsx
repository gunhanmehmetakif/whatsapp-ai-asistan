import { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, MessageCircle, WifiOff, Wifi, Ticket, X, CheckCheck, Trash2, ChevronRight } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { AlertTriangle } from 'lucide-react';

// ─── Yardımcılar ──────────────────────────────────────────────────────────────

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff} sn`;
  if (diff < 3600) return `${Math.floor(diff / 60)} dk`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function getNotifIcon(type) {
  switch (type) {
    case 'message': return <MessageCircle className="w-4 h-4 text-emerald-500" />;
    case 'connection_lost': return <WifiOff className="w-4 h-4 text-amber-500" />;
    case 'connection_restored': return <Wifi className="w-4 h-4 text-emerald-500" />;
    case 'ticket': return <Ticket className="w-4 h-4 text-blue-500" />;
    default: return <Bell className="w-4 h-4 text-gray-400" />;
  }
}

// ─── Drag & snap hook ────────────────────────────────────────────────────────

const STORAGE_POS_KEY = 'floating_notif_pos';
const EDGE_THRESHOLD = 80; // px — kenara snap mesafesi
const DEFAULT_POS = { edge: 'right', pct: 50 }; // edge: left|right|top|bottom, pct: 0-100

function loadPos() {
  try {
    const raw = localStorage.getItem(STORAGE_POS_KEY);
    return raw ? JSON.parse(raw) : DEFAULT_POS;
  } catch { return DEFAULT_POS; }
}

function savePos(pos) {
  try { localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(pos)); } catch { /* ignore */ }
}

/** edge + pct → {x, y} pixel (sol-üst köşesi) */
function edgeToXY(edge, pct, W, H, btnW, btnH) {
  const x_pct = pct / 100;
  switch (edge) {
    case 'left':   return { x: 0,         y: H * x_pct - btnH / 2 };
    case 'right':  return { x: W - btnW,  y: H * x_pct - btnH / 2 };
    case 'top':    return { x: W * x_pct - btnW / 2, y: 0 };
    case 'bottom': return { x: W * x_pct - btnW / 2, y: H - btnH };
    default:       return { x: W - btnW,  y: H / 2 - btnH / 2 };
  }
}

/** serbest {x, y} → en yakın edge + pct */
function xyToEdge(x, y, W, H, btnW, btnH) {
  const cx = x + btnW / 2;
  const cy = y + btnH / 2;
  const dLeft   = cx;
  const dRight  = W - cx;
  const dTop    = cy;
  const dBottom = H - cy;
  const min = Math.min(dLeft, dRight, dTop, dBottom);
  if (min === dLeft)   return { edge: 'left',   pct: Math.round((cy / H) * 100) };
  if (min === dRight)  return { edge: 'right',  pct: Math.round((cy / H) * 100) };
  if (min === dTop)    return { edge: 'top',    pct: Math.round((cx / W) * 100) };
  return                       { edge: 'bottom', pct: Math.round((cx / W) * 100) };
}

// ─── Ana Component ───────────────────────────────────────────────────────────

const FloatingNotifications = ({ onNavigateToChat, onNavigateToPhones, onNavigateToTicket, notificationCounts }) => {
  const { notifications, unreadCount, markRead, markAllRead, clearNotification, clearAll, disconnectedPhones } = useSocket();

  const [pos, setPos] = useState(loadPos);
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0); // zaman damgaları için her dakika yenile

  const btnRef = useRef(null);
  const dragging = useRef(false);
  const dragStart = useRef({ mx: 0, my: 0, bx: 0, by: 0 });
  const currentXY = useRef(null); // drag sırasında px cinsinden konum

  // Zaman damgaları için periyodik yenileme
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  // Pencere boyutu değişince pozisyonu güncelle
  useEffect(() => {
    const onResize = () => setPos(p => ({ ...p })); // re-render tetikle
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Panel dışına tıklayınca kapat
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (!e.target.closest('[data-floating-notif]')) setOpen(false);
    };
    document.addEventListener('pointerdown', handler, { capture: true });
    return () => document.removeEventListener('pointerdown', handler, { capture: true });
  }, [open]);

  const W = window.innerWidth;
  const H = window.innerHeight;
  const BTN_W = 48;
  const BTN_H = 48;

  const btnXY = edgeToXY(pos.edge, pos.pct, W, H, BTN_W, BTN_H);
  const bx = Math.max(0, Math.min(W - BTN_W, btnXY.x));
  const by = Math.max(0, Math.min(H - BTN_H, btnXY.y));

  // ─── Drag handlers ──────────────────────────────────────────────────────

  const onPointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging.current = false;
    dragStart.current = { mx: e.clientX, my: e.clientY, bx, by };
    currentXY.current = { x: bx, y: by };

    const onMove = (ev) => {
      const dx = ev.clientX - dragStart.current.mx;
      const dy = ev.clientY - dragStart.current.my;
      if (!dragging.current && Math.hypot(dx, dy) > 5) dragging.current = true;
      if (!dragging.current) return;
      const nx = Math.max(0, Math.min(W - BTN_W, dragStart.current.bx + dx));
      const ny = Math.max(0, Math.min(H - BTN_H, dragStart.current.by + dy));
      currentXY.current = { x: nx, y: ny };
      if (btnRef.current) {
        btnRef.current.style.left = `${nx}px`;
        btnRef.current.style.top  = `${ny}px`;
      }
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      if (!dragging.current) return; // click — handle by onClick
      const { x, y } = currentXY.current;
      const newPos = xyToEdge(x, y, W, H, BTN_W, BTN_H);
      setPos(newPos);
      savePos(newPos);
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }, [bx, by, W, H]);

  const onClick = useCallback(() => {
    if (dragging.current) return;
    setOpen(o => !o);
  }, []);

  // ─── Bildirime tıklama ───────────────────────────────────────────────────

  const handleNotifClick = (notif) => {
    markRead(notif.id);
    setOpen(false);
    // DB bildirimleri metadata altında, local bildirimler doğrudan property olarak saklar
    const meta = notif.metadata || {};
    switch (notif.type) {
      case 'message': {
        const sessId = notif.sessionId || meta.sessionId;
        const phoneId = notif.phoneNumberId || meta.phoneNumberId || meta.phone_number_id;
        if (sessId && onNavigateToChat)
          onNavigateToChat(sessId, phoneId);
        break;
      }
      case 'connection_lost':
      case 'connection_restored':
        if (onNavigateToPhones) onNavigateToPhones();
        break;
      case 'ticket':
        if (onNavigateToTicket) onNavigateToTicket(notif.ticketId || meta.ticketId);
        break;
      default: break;
    }
  };

  // ─── Panel pozisyonu & animasyon ─────────────────────────────────────────

  const PANEL_W = 340;
  const PANEL_MAX_H = Math.min(520, H - 80);

  let panelStyle = { width: PANEL_W, maxHeight: PANEL_MAX_H };
  let panelOrigin = '';

  if (pos.edge === 'right') {
    panelStyle.right = BTN_W + 8;
    panelStyle.top = Math.max(8, Math.min(by, H - PANEL_MAX_H - 8));
    panelOrigin = 'origin-right';
  } else if (pos.edge === 'left') {
    panelStyle.left = BTN_W + 8;
    panelStyle.top = Math.max(8, Math.min(by, H - PANEL_MAX_H - 8));
    panelOrigin = 'origin-left';
  } else if (pos.edge === 'top') {
    panelStyle.top = BTN_H + 8;
    panelStyle.left = Math.max(8, Math.min(bx - PANEL_W / 2 + BTN_W / 2, W - PANEL_W - 8));
    panelOrigin = 'origin-top';
  } else {
    panelStyle.bottom = BTN_H + 8;
    panelStyle.left = Math.max(8, Math.min(bx - PANEL_W / 2 + BTN_W / 2, W - PANEL_W - 8));
    panelOrigin = 'origin-bottom';
  }

  // ─── Özet kart verileri ──────────────────────────────────────────────────

  const unreadMessages = notificationCounts?.chat ?? 0;
  const openTickets = notificationCounts?.open_tickets ?? 0;
  const connectionIssueCount = disconnectedPhones?.length ?? 0;
  // Pill badge: okunmamış bildirimler + hat sorunları
  const totalPillCount = unreadCount + connectionIssueCount;

  // ─── Render ─────────────────────────────────────────────────────────────

  return (
    <>
      {/* Pill butonu */}
      <div
        ref={btnRef}
        data-floating-notif
        className="fixed z-[8000] select-none touch-none"
        style={{ left: bx, top: by, width: BTN_W, height: BTN_H }}
        onPointerDown={onPointerDown}
        onClick={onClick}
      >
        <div className={`
          w-full h-full rounded-full
          bg-white/90 dark:bg-[#1f2c33]/90
          backdrop-blur-md
          shadow-lg shadow-black/20
          border border-gray-200/60 dark:border-white/10
          flex items-center justify-center
          cursor-pointer
          hover:scale-110 active:scale-95
          transition-transform duration-150
          ${pos.edge === 'left' ? 'rounded-l-none' :
            pos.edge === 'right' ? 'rounded-r-none' :
            pos.edge === 'top' ? 'rounded-t-none' : 'rounded-b-none'}
        `}>
          <Bell className={`w-5 h-5 transition-colors ${connectionIssueCount > 0 ? 'text-red-500' : unreadCount > 0 ? 'text-emerald-500' : 'text-gray-500 dark:text-d-muted'}`} />
          {totalPillCount > 0 && (
            <span className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] ${connectionIssueCount > 0 ? 'bg-red-600' : 'bg-red-500'} text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 pointer-events-none`}>
              {totalPillCount > 99 ? '99+' : totalPillCount}
            </span>
          )}
        </div>
      </div>

      {/* Panel */}
      {open && (
        <div
          data-floating-notif
          className={`fixed z-[7999] flex flex-col overflow-hidden
            bg-white dark:bg-[#1a2228]
            border border-gray-200 dark:border-d-border
            rounded-2xl shadow-2xl shadow-black/30
            ${panelOrigin}
            animate-scale-in
          `}
          style={panelStyle}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-d-border shrink-0">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-gray-500 dark:text-d-muted" />
              <span className="font-semibold text-sm text-gray-800 dark:text-d-text">Bildirimler</span>
              {totalPillCount > 0 && (
                <span className={`text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full ${connectionIssueCount > 0 ? 'bg-red-600' : 'bg-red-500'}`}>{totalPillCount}</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                  title="Tümünü okundu işaretle"
                >
                  <CheckCheck className="w-4 h-4 text-gray-400 dark:text-d-muted" />
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  onClick={clearAll}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                  title="Tüm bildirimleri temizle"
                >
                  <Trash2 className="w-4 h-4 text-gray-400 dark:text-d-muted" />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4 text-gray-400 dark:text-d-muted" />
              </button>
            </div>
          </div>

          {/* Özet kart */}
          <div className="px-3 pt-3 shrink-0">
            <div className="flex items-center gap-2 p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5">
              <div className="flex-1 flex items-center gap-4">
                <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-d-muted">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="font-medium text-gray-800 dark:text-d-text">{unreadMessages}</span>
                  <span>okunmamış</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-d-muted">
                  <Ticket className="w-3.5 h-3.5 text-blue-500" />
                  <span className="font-medium text-gray-800 dark:text-d-text">{openTickets}</span>
                  <span>açık talep</span>
                </div>
              </div>
              {onNavigateToChat && (
                <button
                  onClick={() => { setOpen(false); onNavigateToChat(null, null); }}
                  className="p-1 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
                  title="Sohbetlere git"
                >
                  <ChevronRight className="w-4 h-4 text-gray-400 dark:text-d-muted" />
                </button>
              )}
            </div>
          </div>

          {/* Liste */}
          <div className="flex-1 overflow-y-auto custom-scrollbar py-2 min-h-0">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 px-4 text-center gap-3">
                {connectionIssueCount > 0 ? (
                  <>
                    <AlertTriangle className="w-8 h-8 text-red-400" />
                    <p className="text-sm font-medium text-red-600 dark:text-red-400">
                      {connectionIssueCount} hat bağlantı sorunu
                    </p>
                    <p className="text-xs text-gray-400 dark:text-d-muted leading-relaxed">
                      Ekranın üstündeki kırmızı banner&apos;dan hat durumunu yönetebilirsiniz.
                    </p>
                  </>
                ) : (
                  <>
                    <Bell className="w-8 h-8 text-gray-300 dark:text-d-muted opacity-50" />
                    <p className="text-sm text-gray-500 dark:text-d-muted">Yeni bildirim yok</p>
                    <p className="text-xs text-gray-400 dark:text-d-muted leading-relaxed">
                      Hat durumu ve açık talepler için yukarıdaki özet kartına bakın.
                    </p>
                  </>
                )}
              </div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`group flex items-start gap-3 px-4 py-2.5 cursor-pointer transition-colors
                    ${notif.read
                      ? 'hover:bg-gray-50 dark:hover:bg-white/5'
                      : 'bg-emerald-50/60 dark:bg-emerald-900/10 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                    }
                  `}
                  onClick={() => handleNotifClick(notif)}
                >
                  {/* İkon */}
                  <div className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center
                    ${notif.read ? 'bg-gray-100 dark:bg-white/10' : 'bg-white dark:bg-white/15 shadow-sm'}`}>
                    {getNotifIcon(notif.type)}
                  </div>

                  {/* İçerik */}
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-snug truncate ${notif.read ? 'text-gray-600 dark:text-d-muted' : 'font-semibold text-gray-800 dark:text-d-text'}`}>
                      {notif.title}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-d-muted mt-0.5 line-clamp-2 leading-relaxed">
                      {notif.body}
                    </p>
                  </div>

                  {/* Zaman + temizle */}
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    <span className="text-[10px] text-gray-400 dark:text-d-muted whitespace-nowrap">
                      {formatRelativeTime(notif.createdAt)}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); clearNotification(notif.id); }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-gray-200 dark:hover:bg-white/10 transition-all"
                    >
                      <X className="w-3 h-3 text-gray-400" />
                    </button>
                    {!notif.read && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500 mt-0.5" />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default FloatingNotifications;
