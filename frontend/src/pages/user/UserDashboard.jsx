import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, Archive, Settings } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import TaleplerPanel from './components/TaleplerPanel';
import PhoneNumbersPanel from './components/PhoneNumbersPanel';
import TicketsSidebar from './components/TicketsSidebar';
import api, { BASE_API_URL } from '../../config/api';
import FirstLoginModal from '../../components/FirstLoginModal';
import { tokenStorage } from '../../utils/tokenStorage';
import { useMediaToken } from '../../hooks/useMediaToken';

// Hooks
import { useToast } from './hooks/useToast';
import { useNotifications } from './hooks/useNotifications';
import { useSettings } from './hooks/useSettings';
import { useImageViewer } from './hooks/useImageViewer';
import { useAppSettings } from './hooks/useAppSettings';

// Components
import Sidebar from './components/Sidebar';
import ChatList from './components/ChatList';
import ChatHeader from './components/ChatHeader';
import MessageArea from './components/MessageArea';
import MessageInput from './components/MessageInput';
import PersonInfoPanel from './components/PersonInfoPanel';
import SettingsPanel from './components/SettingsPanel';
import SettingDetail from './components/SettingDetail';
import ConfirmDialog from './components/ConfirmDialog';
import ContextMenu from './components/ContextMenu';
import ImageViewer from './components/ImageViewer';
import ToastNotification from './components/ToastNotification';
import SupportModal from './components/SupportModal';
import TemplateModal from './components/TemplateModal';
import NewChatModal from './components/NewChatModal';

const UserDashboard = () => {
  const { user, logout, isFirstLogin, modules, isAdmin } = useAuth();
  const hasTickets = isAdmin || modules.includes('tickets');
  const { socket, connected, notificationCounts, setNotificationCounts, refreshNotificationCounts, addNotification, makeNotification } = useSocket();
  const location = useLocation();
  // Kısa ömürlü media token — dosya URL'leri için (5dk, ana token URL'de taşınmaz)
  const mediaToken = useMediaToken();

  // Core States
  const [people, setPeople] = useState([]);
  const [phoneNumbers, setPhoneNumbers] = useState([]);
  const [phoneFilter, setPhoneFilter] = useState(null); // null = tümü
  const [selectedSession, setSelectedSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFirstLoginModal, setShowFirstLoginModal] = useState(isFirstLogin);
  const [selectedFile, setSelectedFile] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const fileInputRef = useRef(null);
  const [activeTab, setActiveTab] = useState('all');
  const [viewMode, setViewMode] = useState('chats');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const messagesContainerRef = useRef(null);

  // Pagination States
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const oldestMessageIdRef = useRef(null);
  const activeSessionRef = useRef(null);
  // Scroll-to-message
  const pendingScrollToIdRef = useRef(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState(null);

  // Sohbet içi arama
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatSearchIndex, setChatSearchIndex] = useState(0);

  const chatSearchMatches = chatSearchQuery.trim().length >= 1
    ? messages
        .map((m, idx) => ({ id: m.id, idx }))
        .filter(({ id }) => {
          const msg = messages.find(m => m.id === id);
          return msg?.mesaj?.toLowerCase().includes(chatSearchQuery.toLowerCase());
        })
    : [];

  const handleChatSearchChange = (q) => {
    setChatSearchQuery(q);
    setChatSearchIndex(0);
  };

  const handleNextMatch = () => {
    if (!chatSearchMatches.length) return;
    const nextIdx = (chatSearchIndex + 1) % chatSearchMatches.length;
    setChatSearchIndex(nextIdx);
    scrollToMessage(chatSearchMatches[nextIdx].id);
  };

  const handlePrevMatch = () => {
    if (!chatSearchMatches.length) return;
    const prevIdx = (chatSearchIndex - 1 + chatSearchMatches.length) % chatSearchMatches.length;
    setChatSearchIndex(prevIdx);
    scrollToMessage(chatSearchMatches[prevIdx].id);
  };

  // Arama sorgusu değişince ilk eşleşmeye git
  useEffect(() => {
    if (chatSearchMatches.length > 0) {
      scrollToMessage(chatSearchMatches[0].id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSearchQuery]);

  // Context Menu States
  const [contextMenu, setContextMenu] = useState(null);
  const [contextMenuPerson, setContextMenuPerson] = useState(null);

  // Dialog States
  const [showBlockDialog, setShowBlockDialog] = useState(false);
  const [personToBlock, setPersonToBlock] = useState(null);
  const [showUnblockDialog, setShowUnblockDialog] = useState(false);
  const [personToUnblock, setPersonToUnblock] = useState(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [chatToDelete, setChatToDelete] = useState(null);
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [chatToClear, setChatToClear] = useState(null);
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);

  // Reply State
  // replyingTo: { id, whatsapp_message_id, mesaj, mesaj_turu, direction }
  const [replyingTo, setReplyingTo] = useState(null);

  // Person Info Panel States
  const [showPersonInfo, setShowPersonInfo] = useState(false);
  const [showTicketsSidebar, setShowTicketsSidebar] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [editedAbout, setEditedAbout] = useState('');

  // Custom Hooks
  const { toast, showToast } = useToast();
  const { notificationAudioRef, playNotificationSound, showDesktopNotification } = useNotifications();
  const settings = useSettings();
  const imageViewer = useImageViewer();
  const appSettings = useAppSettings(user);
  const appPreferences = appSettings.settings;

  // Resizable Panel States
  const [panelWidth, setPanelWidth] = useState(() => {
    const saved = localStorage.getItem('chatPanelWidth');
    return saved ? parseInt(saved) : 400;
  });
  const [isResizing, setIsResizing] = useState(false);
  const resizeRef = useRef(null);

  // Mobile Responsiveness
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'chat'

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth >= 768) {
        // Masaüstüne geçince mobileView state'ini sıfırla
        setMobileView('list');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Scroll to bottom
  // Scroll to bottom - sadece yeni mesaj veya ilk yükleme için
  const prevMessageCountRef = useRef(0);

  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    // Eski mesajlar yüklendiğinde (başa ekleme) aşağı kaydırma
    // Sadece yeni mesaj geldiğinde veya ilk yüklemede aşağı kaydır
    const prevCount = prevMessageCountRef.current;
    const currentCount = messages.length;
    
    if (currentCount > 0) {
      // İlk yükleme veya yeni mesaj eklendi (sona ekleme)
      if (prevCount === 0 || currentCount === prevCount + 1) {
        setTimeout(() => scrollToBottom(), 100);
      }
    }
    prevMessageCountRef.current = currentCount;
  }, [messages]);

  // Secure file download
  const downloadFile = async (fileId, fileName = 'download') => {
    try {
      // Bearer header ile indir — token URL'de taşınmaz
      const freshToken = tokenStorage.get();
      const response = await fetch(`${BASE_API_URL}/api/messages/file/${fileId}`, {
        headers: { 'Authorization': `Bearer ${freshToken}` }
      });
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Download error:', error);
      showToast('İndirme başarısız', 'error');
    }
  };

  // API Functions
  const loadPeople = async () => {
    try {
      setLoadingPeople(true);
      const response = await api.get('/messages/people');
      setPeople(response.data.data || []);
    } catch (error) {
      console.error('People load error:', error);
    } finally {
      setLoadingPeople(false);
    }
  };

  const loadMessages = async (sessionId, phoneNumberId) => {
    if (!sessionId) return;
    // Aktif session'ı kaydet (stale response kontrolü için)
    activeSessionRef.current = sessionId;
    setLoading(true);
    try {
      const response = await api.get(`/messages/chat/${sessionId}?limit=30&phone_number_id=${phoneNumberId}`);
      // Bu cevap hâlâ aktif session'a mı ait? Değilse atla
      if (activeSessionRef.current !== sessionId) return;
      const data = response.data.data || [];
      setMessages(data);
      setHasMoreMessages(response.data.hasMore || false);
      oldestMessageIdRef.current = response.data.oldestId || null;
    } catch (error) {
      if (activeSessionRef.current === sessionId) {
        console.error('Messages load error:', error);
      }
    } finally {
      if (activeSessionRef.current === sessionId) {
        setLoading(false);
      }
    }
  };

  // Eski mesajları yükle (yukarı scroll)
  const loadOlderMessages = async () => {
    if (!selectedSession || !hasMoreMessages || loadingOlder) return;
    const oldestId = oldestMessageIdRef.current;
    if (!oldestId) return;
    setLoadingOlder(true);
    try {
      const container = messagesContainerRef.current;
      const prevScrollHeight = container?.scrollHeight || 0;
      
      const response = await api.get(
        `/messages/chat/${selectedSession.session_id}?limit=30&before=${oldestId}&phone_number_id=${selectedSession.phone_number_id}`
      );
      const olderMessages = response.data.data || [];
      if (olderMessages.length > 0) {
        setMessages(prev => {
          const existingIds = new Set(prev.map(m => m.id));
          const unique = olderMessages.filter(m => !existingIds.has(m.id));
          return [...unique, ...prev];
        });
        setHasMoreMessages(response.data.hasMore || false);
        oldestMessageIdRef.current = response.data.oldestId || null;
        // Pending scroll yoksa scroll pozisyonunu koru
        if (!pendingScrollToIdRef.current) {
          requestAnimationFrame(() => {
            if (container) {
              container.scrollTop = container.scrollHeight - prevScrollHeight;
            }
          });
        }
      } else {
        setHasMoreMessages(false);
        pendingScrollToIdRef.current = null; // Mesaj bulunamadı, pending temizle
      }
    } catch (error) {
      console.error('Load older messages error:', error);
      pendingScrollToIdRef.current = null;
    } finally {
      setLoadingOlder(false);
    }
  };

  // Alıntıya tıklayınca orijinal mesaja scroll et; yüklenmemişse eski mesajları getir
  const scrollToMessage = (messageId) => {
    const found = messages.find(m => m.id === messageId);
    if (found) {
      const el = document.getElementById(`msg-${messageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(messageId);
        setTimeout(() => setHighlightedMsgId(null), 2000);
      }
      return;
    }
    // Mesaj henüz yüklenmemiş — eski batch'leri yüklemeye başla
    if (!hasMoreMessages) return; // Yüklenmesi gereken mesaj yok
    pendingScrollToIdRef.current = messageId;
    loadOlderMessages();
  };

  // Telefon hatlarını yükle
  const loadPhoneNumbers = async () => {
    try {
      const response = await api.get('/messages/phone-numbers');
      setPhoneNumbers(response.data.data || []);
    } catch (error) {
      console.error('Phone numbers load error:', error);
    }
  };

  useEffect(() => { loadPeople(); loadPhoneNumbers(); }, []);

  // AppShell FloatingNotifications'dan gelen navigasyon eventlerini dinle
  useEffect(() => {
    const handleChatSession = (e) => {
      const { sessionId, phoneNumberId } = e.detail || {};
      if (!sessionId) { setViewMode('chats'); return; }
      const person = people.find(p => p.session_id === sessionId && p.phone_number_id === phoneNumberId);
      if (person) { handleSelectPerson(person); setViewMode('chats'); }
    };
    const handleViewMode = (e) => {
      const { mode } = e.detail || {};
      if (mode) setViewMode(mode);
    };
    window.addEventListener('navigate:chat-session', handleChatSession);
    window.addEventListener('navigate:view-mode', handleViewMode);
    return () => {
      window.removeEventListener('navigate:chat-session', handleChatSession);
      window.removeEventListener('navigate:view-mode', handleViewMode);
    };
  }, [people]);

  // Başka sayfadan navigate ile gelince location.state'i işle
  useEffect(() => {
    if (!location.state) return;
    const { sessionId, phoneNumberId, viewMode: targetViewMode } = location.state;
    if (targetViewMode) {
      setViewMode(targetViewMode);
    } else if (sessionId && people.length > 0) {
      const person = people.find(p => p.session_id === sessionId && p.phone_number_id === phoneNumberId);
      if (person) { handleSelectPerson(person); setViewMode('chats'); }
    }
    // State'i temizle — geri tuşunda tekrar tetiklenmesin
    window.history.replaceState({}, '');
  }, [location.state, people]);

  useEffect(() => {
    if (selectedSession) {
      // Session değişince state'leri sıfırla
      setMessages([]);
      setHasMoreMessages(false);
      oldestMessageIdRef.current = null;
      prevMessageCountRef.current = 0;
      pendingScrollToIdRef.current = null;
      loadMessages(selectedSession.session_id, selectedSession.phone_number_id);
    }
  }, [selectedSession]);
  useEffect(() => { setActiveTab('all'); }, [viewMode]);

  // Bekleyen scroll hedefi mesaj listesine eklenince tetikle
  useEffect(() => {
    const targetId = pendingScrollToIdRef.current;
    if (!targetId) return;
    const found = messages.find(m => m.id === targetId);
    if (found) {
      pendingScrollToIdRef.current = null;
      setTimeout(() => {
        const el = document.getElementById(`msg-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedMsgId(targetId);
          setTimeout(() => setHighlightedMsgId(null), 2000);
        }
      }, 150);
    } else if (hasMoreMessages && !loadingOlder) {
      // Henüz yüklenmedi, bir sonraki batch'i getir
      loadOlderMessages();
    } else if (!hasMoreMessages) {
      // Tüm mesajlar tarandı, bulunamadı
      pendingScrollToIdRef.current = null;
    }
  }, [messages, hasMoreMessages, loadingOlder]);

  // Socket.IO
  useEffect(() => {
    if (!socket) return;
    // Kişi eşleştirme helper: session_id + phone_number_id
    const matchPerson = (p, msg) => p.session_id === msg.session_id && p.phone_number_id === msg.phone_number_id;
    const isSelectedSession = (msg) => selectedSession && selectedSession.session_id === msg.session_id && selectedSession.phone_number_id === msg.phone_number_id;

    socket.on('new_message', (message) => {
      if (isSelectedSession(message)) {
        setMessages(prev => {
          if (prev.some(m => m.id === message.id)) return prev;
          return [...prev, message];
        });
        api.post(`/messages/mark-read/${message.session_id}`, { phone_number_id: message.phone_number_id }).catch(err => {
          console.error('Mark read error:', err);
        });
      }
      const existsInList = people.find(p => matchPerson(p, message));
      if (!existsInList) {
        const matchedPhone = phoneNumbers.find(pn => pn.id === message.phone_number_id);
        const newPerson = {
          session_id: message.session_id,
          phone_number_id: message.phone_number_id,
          phone_number_name: matchedPhone?.name || null,
          phone_number_phone: matchedPhone?.phone || null,
          connection_type: matchedPhone?.connection_type || null,
          name: message.session_id,
          last_message_at: message.zaman || new Date().toISOString(),
          last_message_data: {
            mesaj: message.mesaj,
            direction: message.direction,
            mesaj_turu: message.mesaj_turu,
            mesaj_durumu: message.mesaj_durumu
          },
          unread_count: isSelectedSession(message) ? 0 : 1,
          is_archived: false,
          is_pinned: false,
          is_muted: false,
          is_blocked: false,
          is_favorite: false,
          isNew: true
        };
        setPeople(prev => [newPerson, ...prev]);
        setTimeout(() => {
          setPeople(prev => prev.map(p =>
            matchPerson(p, message) ? { ...p, isNew: false } : p
          ));
        }, 500);
        return;
      }
      const isIncoming = message.direction === 'in';
      if (isIncoming && isSelectedSession(message)) {
        setSelectedSession(prev => ({
          ...prev,
          last_message_at: message.zaman || new Date().toISOString()
        }));
      }
      // Gelen mesaj bildirimi — sadece okunmamışlar için (kişi seçili değilse veya sekme arka planda)
      if (isIncoming && (!isSelectedSession(message) || document.hidden)) {
        const person = people.find(p => matchPerson(p, message));
        const personName = person?.name || message.session_id;
        const msgPreview =
          message.mesaj_turu === 'image' ? '📷 Fotoğraf' :
          message.mesaj_turu === 'video' ? '🎥 Video' :
          message.mesaj_turu === 'audio' ? '🎤 Ses kaydı' :
          message.mesaj_turu === 'file'  ? '📄 Dosya' :
          (message.mesaj || '').slice(0, 80);
        addNotification(makeNotification(
          'message',
          personName,
          msgPreview || 'Yeni mesaj',
          { sessionId: message.session_id, phoneNumberId: message.phone_number_id }
        ));
      }
      setPeople(prev => {
        const updated = prev.map(p => {
          if (matchPerson(p, message)) {
            return {
              ...p,
              ...(isIncoming ? { last_message_at: message.zaman || new Date().toISOString() } : {}),
              last_message_data: {
                mesaj: message.mesaj,
                direction: message.direction,
                mesaj_turu: message.mesaj_turu,
                mesaj_durumu: message.mesaj_durumu
              },
              unread_count: isSelectedSession(message)
                ? 0
                : (parseInt(p.unread_count) || 0) + 1
            };
          }
          return p;
        });
        const idx = updated.findIndex(p => matchPerson(p, message));
        if (idx > 0) {
          const [person] = updated.splice(idx, 1);
          updated.unshift(person);
        }
        return updated;
      });
    });
    socket.on('message_sent', (message) => {
      if (isSelectedSession(message)) {
        setMessages(prev => {
          const exists = prev.find(m => m.id === message.id);
          if (exists) return prev.map(m => m.id === message.id ? message : m);
          return [...prev, message];
        });
      }
      setPeople(prev => {
        const updated = prev.map(p => {
          if (matchPerson(p, message)) {
            return {
              ...p,
              last_message_data: {
                mesaj: message.mesaj,
                direction: message.direction,
                mesaj_turu: message.mesaj_turu,
                mesaj_durumu: message.mesaj_durumu
              }
            };
          }
          return p;
        });
        const idx = updated.findIndex(p => matchPerson(p, message));
        if (idx > 0) {
          const [person] = updated.splice(idx, 1);
          updated.unshift(person);
        }
        return updated;
      });
    });

    // Mesaj durumu güncellemesi (WhatsApp'tan gelen status)
    socket.on('message_status_updated', (data) => {
      const { message_id, session_id, phone_number_id: pnId, mesaj_durumu, webhook_error } = data;

      if (isSelectedSession({ session_id, phone_number_id: pnId })) {
        setMessages(prev => prev.map(msg =>
          msg.id === message_id ? { ...msg, mesaj_durumu, ...(webhook_error !== undefined && { webhook_error }) } : msg
        ));
      }

      setPeople(prev => prev.map(p => {
        if (p.session_id === session_id && p.phone_number_id === pnId && p.last_message_data?.direction === 'out') {
          return {
            ...p,
            last_message_data: {
              ...p.last_message_data,
              mesaj_durumu
            }
          };
        }
        return p;
      }));
    });

    // Geçmiş senkron tamamlandı — kişiyi "açık" duruma geçir ve aktif sohbet
    // aynı kişiyse mesajları yeniden yükle.
    socket.on('person_history_synced', (data) => {
      const { session_id, phone_number_id: pnId, exhausted } = data;
      setPeople(prev => prev.map(p => {
        if (p.session_id === session_id && p.phone_number_id === pnId) {
          return {
            ...p,
            history_synced_at: new Date().toISOString(),
            history_exhausted: exhausted === true,
            __syncing: false,
          };
        }
        return p;
      }));
      if (selectedSession && selectedSession.session_id === session_id
          && selectedSession.phone_number_id === pnId) {
        loadMessages(session_id, pnId);
      }
    });

    // Reaction güncellemesi (müşteriden gelen emoji)
    socket.on('reaction_update', (data) => {
      const { message_id, session_id, phone_number_id: pnId, reactions } = data;
      if (isSelectedSession({ session_id, phone_number_id: pnId })) {
        setMessages(prev => prev.map(msg =>
          msg.id === message_id ? { ...msg, reactions } : msg
        ));
      }
    });

    // Hat bağlantı durumu güncellemesi (Evolution API → n8n → backend → socket)
    // Not: Bildirim oluşturma backend NotificationService tarafından yapılır (notification:new event)
    // Burada sadece yerel phoneNumbers state güncellenir — duplicate bildirim önlenir.
    // ÖNEMLI: off() çağrısında handler referansı verilmeli; aksi hâlde SocketContext'in
    //          phone_connection_update listener'ı da silinir ve ConnectionBanner güncellenmez.
    const onPhoneConnectionUpdate = (data) => {
      const { phone_number_id, connection_status, connection_status_reason, connection_status_at } = data;
      const id = Number(phone_number_id);
      setPhoneNumbers(prev => prev.map(p =>
        p.id === id
          ? { ...p, connection_status, connection_status_reason, connection_status_at }
          : p
      ));
    };
    socket.on('phone_connection_update', onPhoneConnectionUpdate);

    return () => {
      socket.off('new_message');
      socket.off('message_sent');
      socket.off('message_status_updated');
      socket.off('reaction_update');
      socket.off('person_history_synced');
      socket.off('phone_connection_update', onPhoneConnectionUpdate); // sadece bu handler kaldırılır
    };
  }, [socket, selectedSession, people, phoneNumbers, appPreferences]);

  // Message Handlers
  const handleSendMessage = async (e, repliedToWhatsappId = null) => {
    e.preventDefault();
    if ((!messageText.trim() && !selectedFile) || !selectedSession) return;
    setSendingMessage(true);
    try {
      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('session_id', selectedSession.session_id);
        formData.append('phone_number_id', selectedSession.phone_number_id);
        formData.append('mesaj', messageText || '');
        await api.post('/messages/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setSelectedFile(null);
        setFilePreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      } else {
        await api.post('/messages/send', {
          session_id: selectedSession.session_id,
          phone_number_id: selectedSession.phone_number_id,
          message_type: 'text',
          message_content: messageText,
          ...(repliedToWhatsappId ? { replied_to_whatsapp_id: repliedToWhatsappId } : {}),
        });
      }
      setMessageText('');
      setReplyingTo(null);
    } catch (error) {
      console.error('Send message error:', error);
      alert('Mesaj gönderilemedi: ' + (error.response?.data?.error || error.message));
    } finally {
      setSendingMessage(false);
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      alert('Dosya boyutu 10MB\'dan büyük olamaz');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreview({ type: 'image', url: e.target.result });
      reader.readAsDataURL(file);
    } else if (file.type.startsWith('video/')) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreview({ type: 'video', url: e.target.result });
      reader.readAsDataURL(file);
    } else if (file.type.startsWith('audio/')) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreview({ type: 'audio', url: e.target.result, name: file.name });
      reader.readAsDataURL(file);
    } else {
      setFilePreview({ type: 'file', name: file.name, size: file.size });
    }
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setFilePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSelectPerson = (person) => {
    setSelectedSession(person);
    setPeople(prev => prev.map(p =>
      (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id) ? { ...p, unread_count: 0 } : p
    ));
    setShowPersonInfo(false);
    setShowTicketsSidebar(false);
    setEditMode(false);
    setReplyingTo(null);
    // Okunmamış mesajları "okundu" işaretle → badge güncellenir
    if (person.unread_count > 0) {
      api.post(`/messages/mark-read/${person.session_id}`, { phone_number_id: person.phone_number_id })
        .then(res => {
          // HTTP yanıtında güncel sayılar varsa doğrudan uygula (socket gecikmesini beklemeden)
          if (res.data?.counts) {
            setNotificationCounts(res.data.counts);
          }
        })
        .catch(() => {});
    }
    // Lazy sync — kişi hiç senkron edilmemişse Evolution'dan ilk 40 mesajı
    // çek. Socket `person_history_synced` ile tamamlanır.
    if (person.history_synced_at == null && !person.__syncing
        && person.connection_type === 'evolution_qr') {
      setPeople(prev => prev.map(p =>
        (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id)
          ? { ...p, __syncing: true }
          : p
      ));
      api.post(`/messages/phone-numbers/${person.phone_number_id}/sync-person`, {
        session_id: person.session_id,
        limit: 40,
        maxPages: 1,
      }).catch(err => {
        console.error('[sync-person] başarısız:', err);
        setPeople(prev => prev.map(p =>
          (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id)
            ? { ...p, __syncing: false }
            : p
        ));
        showToast('Geçmiş yüklenemedi: ' + (err.response?.data?.error || err.message), 'error');
      });
    }
    // Mobilede chat ekranına geç
    if (window.innerWidth < 768) {
      setMobileView('chat');
    }
  };

  const handleMobileBack = () => {
    setMobileView('list');
    // Sohbetten çıkınca badge sayısını yenile (mark-read etkinliğini garantile)
    refreshNotificationCounts();
  };

  const handleNewChatSuccess = (person) => {
    const exists = people.find(p => p.session_id === person.session_id && p.phone_number_id === person.phone_number_id);
    if (!exists) {
      setPeople(prev => [{ ...person, isNew: true }, ...prev]);
      setTimeout(() => {
        setPeople(prev => prev.map(p =>
          (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id) ? { ...p, isNew: false } : p
        ));
      }, 500);
    }
    // Sohbeti aç
    setSelectedSession(person);
    setShowPersonInfo(false);
    setEditMode(false);
    // Mobilede chat ekranına geç
    if (window.innerWidth < 768) {
      setMobileView('chat');
    }
  };

  const toggleFavorite = async (person) => {
    try {
      await api.post(`/messages/favorite/${person.session_id}`, {
        is_favorite: !person.is_favorite,
        phone_number_id: person.phone_number_id
      });
      setPeople(prev => prev.map(p =>
        (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id) ? { ...p, is_favorite: !p.is_favorite } : p
      ));
    } catch (error) {
      console.error('Toggle favorite error:', error);
    }
  };

  // Context Menu Handlers
  const handleContextMenu = (e, person) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
    setContextMenuPerson(person);
  };

  const closeContextMenu = () => {
    setContextMenu(null);
    setContextMenuPerson(null);
  };

  const handleArchiveChat = async () => {
    if (!contextMenuPerson) return;
    try {
      const response = await api.post(`/messages/archive/${contextMenuPerson.session_id}`, {
        is_archived: !contextMenuPerson.is_archived,
        phone_number_id: contextMenuPerson.phone_number_id
      });
      setPeople(prev => prev.map(p =>
        (p.session_id === contextMenuPerson.session_id && p.phone_number_id === contextMenuPerson.phone_number_id)
          ? { ...p, is_archived: response.data.is_archived }
          : p
      ));
      if (response.data.is_archived && selectedSession?.session_id === contextMenuPerson.session_id) {
        setSelectedSession(null);
      }
    } catch (error) {
      console.error('Archive error:', error);
      alert('Arşivleme başarısız: ' + (error.response?.data?.error || error.message));
    }
    closeContextMenu();
  };

  const handleMuteChat = async () => {
    if (!contextMenuPerson) return;
    try {
      const response = await api.post(`/messages/mute/${contextMenuPerson.session_id}`, {
        is_muted: !contextMenuPerson.is_muted,
        phone_number_id: contextMenuPerson.phone_number_id
      });
      setPeople(prev => prev.map(p =>
        (p.session_id === contextMenuPerson.session_id && p.phone_number_id === contextMenuPerson.phone_number_id)
          ? { ...p, is_muted: response.data.is_muted }
          : p
      ));
    } catch (error) {
      console.error('Mute error:', error);
      alert('Sessiz alma başarısız: ' + (error.response?.data?.error || error.message));
    }
    closeContextMenu();
  };

  const handlePinChat = async () => {
    if (!contextMenuPerson) return;
    try {
      const response = await api.post(`/messages/pin/${contextMenuPerson.session_id}`, {
        is_pinned: !contextMenuPerson.is_pinned,
        phone_number_id: contextMenuPerson.phone_number_id
      });
      setPeople(prev => prev.map(p =>
        (p.session_id === contextMenuPerson.session_id && p.phone_number_id === contextMenuPerson.phone_number_id)
          ? { ...p, is_pinned: response.data.is_pinned }
          : p
      ));
    } catch (error) {
      console.error('Pin error:', error);
      alert('Sabitleme başarısız: ' + (error.response?.data?.error || error.message));
    }
    closeContextMenu();
  };

  const handleMarkUnread = async () => {
    if (!contextMenuPerson) return;
    try {
      await api.post(`/messages/mark-unread/${contextMenuPerson.session_id}`, { phone_number_id: contextMenuPerson.phone_number_id });
      setPeople(prev => prev.map(p =>
        (p.session_id === contextMenuPerson.session_id && p.phone_number_id === contextMenuPerson.phone_number_id)
          ? { ...p, unread_count: (p.unread_count || 0) + 1 }
          : p
      ));
    } catch (error) {
      console.error('Mark unread error:', error);
      alert('İşaretleme başarısız: ' + (error.response?.data?.error || error.message));
    }
    closeContextMenu();
  };

  const handleToggleFavoriteFromMenu = () => {
    if (contextMenuPerson) toggleFavorite(contextMenuPerson);
    closeContextMenu();
  };

  const handleBlockChat = async () => {
    if (!contextMenuPerson) return;
    if (contextMenuPerson.is_blocked) {
      try {
        await api.post(`/messages/block/${contextMenuPerson.session_id}`, { is_blocked: false, phone_number_id: contextMenuPerson.phone_number_id });
        setPeople(prev => prev.map(p =>
          (p.session_id === contextMenuPerson.session_id && p.phone_number_id === contextMenuPerson.phone_number_id) ? { ...p, is_blocked: false } : p
        ));
        if (selectedSession?.session_id === contextMenuPerson.session_id) {
          setSelectedSession(prev => ({ ...prev, is_blocked: false }));
        }
      } catch (error) {
        console.error('Block error:', error);
        alert('Engel kaldırma başarısız: ' + (error.response?.data?.error || error.message));
      }
    } else {
      setPersonToBlock(contextMenuPerson);
      setShowBlockDialog(true);
    }
    closeContextMenu();
  };

  const handleDeleteChat = async () => {
    if (!contextMenuPerson) return;
    setChatToDelete(contextMenuPerson);
    setShowDeleteDialog(true);
    closeContextMenu();
  };

  // Chat Header actions
  const handleHeaderMuteToggle = async () => {
    try {
      await api.post(`/messages/mute/${selectedSession.session_id}`, {
        is_muted: !selectedSession.is_muted,
        phone_number_id: selectedSession.phone_number_id
      });
      setSelectedSession(prev => ({ ...prev, is_muted: !prev.is_muted }));
      setPeople(prev => prev.map(p =>
        p.session_id === selectedSession.session_id && p.phone_number_id === selectedSession.phone_number_id ? { ...p, is_muted: !p.is_muted } : p
      ));
      showToast(selectedSession.is_muted ? 'Bildirimler açıldı' : 'Sessiz alındı', 'success');
    } catch (error) {
      showToast('İşlem başarısız', 'error');
    }
  };

  const handleHeaderFavoriteToggle = async () => {
    try {
      await api.post(`/messages/favorite/${selectedSession.session_id}`, { phone_number_id: selectedSession.phone_number_id });
      setSelectedSession(prev => ({ ...prev, is_favorite: !prev.is_favorite }));
      setPeople(prev => prev.map(p =>
        p.session_id === selectedSession.session_id && p.phone_number_id === selectedSession.phone_number_id ? { ...p, is_favorite: !p.is_favorite } : p
      ));
      showToast(selectedSession.is_favorite ? 'Favorilerden çıkarıldı' : 'Favorilere eklendi', 'success');
    } catch (error) {
      showToast('İşlem başarısız', 'error');
    }
  };

  const handleHeaderArchiveToggle = async () => {
    try {
      await api.post(`/messages/archive/${selectedSession.session_id}`, {
        is_archived: !selectedSession.is_archived,
        phone_number_id: selectedSession.phone_number_id
      });
      setSelectedSession(prev => ({ ...prev, is_archived: !prev.is_archived }));
      setPeople(prev => prev.map(p =>
        p.session_id === selectedSession.session_id && p.phone_number_id === selectedSession.phone_number_id ? { ...p, is_archived: !p.is_archived } : p
      ));
      showToast(selectedSession.is_archived ? 'Arşivden çıkarıldı' : 'Arşivlendi', 'success');
    } catch (error) {
      showToast('İşlem başarısız', 'error');
    }
  };

  const handleHeaderBlock = () => {
    if (selectedSession.is_blocked) {
      setPersonToUnblock(selectedSession);
      setShowUnblockDialog(true);
    } else {
      setPersonToBlock(selectedSession);
      setShowBlockDialog(true);
    }
  };

  const handleHeaderClearChat = () => {
    setChatToClear(selectedSession);
    setShowClearDialog(true);
  };

  const handleHeaderDeleteChat = () => {
    setChatToDelete(selectedSession);
    setShowDeleteDialog(true);
  };

  const handleMessageSelect = () => {
    // TODO: Mesaj seçim modu — ileride implement edilecek
  };

  // Person Info Panel actions
  const handlePersonInfoFavoriteToggle = async () => {
    try {
      await api.post(`/messages/favorite/${selectedSession.session_id}`, {
        is_favorite: !selectedSession.is_favorite,
        phone_number_id: selectedSession.phone_number_id
      });
      setSelectedSession(prev => ({ ...prev, is_favorite: !prev.is_favorite }));
      setPeople(prev => prev.map(p =>
        p.session_id === selectedSession.session_id && p.phone_number_id === selectedSession.phone_number_id ? { ...p, is_favorite: !p.is_favorite } : p
      ));
      showToast(selectedSession.is_favorite ? 'Favorilerden çıkarıldı' : 'Favorilere eklendi', 'success');
    } catch (error) {
      showToast('İşlem başarısız', 'error');
    }
  };

  const handlePersonInfoBlock = () => {
    if (selectedSession?.is_blocked) {
      setPersonToUnblock(selectedSession);
      setShowUnblockDialog(true);
    } else {
      setPersonToBlock(selectedSession);
      setShowBlockDialog(true);
    }
    setShowPersonInfo(false);
  };

  const handlePersonInfoDelete = () => {
    setChatToDelete(selectedSession);
    setShowDeleteDialog(true);
    setShowPersonInfo(false);
  };

  // Test notification function
  const handleTestNotification = () => {
    const sound = appPreferences?.soundEnabled;
    const desktop = appPreferences?.desktopNotifications;
    const volume = appPreferences?.soundVolume || 70;
    
    if (sound) playNotificationSound(volume);
    if (desktop) showDesktopNotification('Test Bildirimi', 'Bu bir test bildirimidir. Ayarlarınız düzgün çalışıyor! 🎉');
    if (!sound && !desktop) alert('Hiçbir bildirim ayarı aktif değil.');
  };

  // Render last message helper
  const renderLastMessage = (person) => {
    // Evolution'dan senkron edilmemiş VE hiç mesajı olmayan kişi için
    // placeholder — canlı mesaj almış kişiler normal önizleme görür.
    if (person.history_synced_at == null && !person.last_message_data) {
      return (
        <p className="text-sm text-gray-500 dark:text-d-muted/80 italic truncate">
          {person.__syncing ? 'Geçmiş yükleniyor…' : 'Sohbet henüz yüklenmedi'}
        </p>
      );
    }
    if (!person.last_message_data) return null;
    const { mesaj, mesaj_turu, direction, mesaj_durumu } = person.last_message_data;
    const isOutgoing = direction === 'out';
    let preview = '';
    if (mesaj_turu === 'image') preview = '📷 Fotoğraf';
    else if (mesaj_turu === 'file') preview = '📎 Dosya';
    else if (mesaj_turu === 'location') preview = '📍 Konum';
    else if (mesaj_turu === 'sticker') preview = '🏷️ Sticker';
    else if (mesaj_turu === 'video') preview = '🎥 Video';
    else if (mesaj_turu === 'audio') preview = '🎵 Ses';
    else preview = mesaj?.substring(0, 30) + (mesaj?.length > 30 ? '...' : '');

    // Duruma göre tik ikonu
    const renderStatusIcon = () => {
      if (!isOutgoing) return null;
      if (mesaj_durumu === 'read') return (
        <svg className="w-4 h-4 mr-1 flex-shrink-0 text-blue-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M0.41,13.41L6,19L7.41,17.58L1.83,12M22.24,5.58L11.66,16.17L7.5,12L6.07,13.41L11.66,19L23.66,7M18,7L16.59,5.58L10.24,11.93L11.66,13.34L18,7Z"/>
        </svg>
      );
      if (mesaj_durumu === 'delivered') return (
        <svg className="w-4 h-4 mr-1 flex-shrink-0 text-gray-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M0.41,13.41L6,19L7.41,17.58L1.83,12M22.24,5.58L11.66,16.17L7.5,12L6.07,13.41L11.66,19L23.66,7M18,7L16.59,5.58L10.24,11.93L11.66,13.34L18,7Z"/>
        </svg>
      );
      if (mesaj_durumu === 'sent') return (
        <svg className="w-4 h-4 mr-1 flex-shrink-0 text-gray-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M9,20.42L2.79,14.21L5.62,11.38L9,14.77L18.88,4.88L21.71,7.71L9,20.42Z"/>
        </svg>
      );
      if (mesaj_durumu === 'failed') return (
        <svg className="w-4 h-4 mr-1 flex-shrink-0 text-red-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"/>
        </svg>
      );
      // sending veya bilinmeyen → saat
      return (
        <svg className="w-4 h-4 mr-1 flex-shrink-0 text-gray-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z"/>
        </svg>
      );
    };

    return (
      <p className="text-sm text-gray-600 dark:text-[#A9AAAA] truncate flex items-center">
        {renderStatusIcon()}
        {preview}
      </p>
    );
  };

  // Filtered & sorted people
  const filteredPeople = people
    .filter(p => {
      // Hat filtresi
      if (phoneFilter && p.phone_number_id !== phoneFilter) return false;

      if (searchQuery) {
        if (!p.name?.toLowerCase().includes(searchQuery.toLowerCase())
          && !p.session_id?.toLowerCase().includes(searchQuery.toLowerCase())) {
          return false;
        }
        return true;
      }
      if (activeTab === 'unread') {
        if (!p.unread_count || p.unread_count <= 0) return false;
        return true;
      }
      if (activeTab === 'favorites') {
        if (!p.is_favorite) return false;
        return true;
      }
      if (viewMode === 'archived' && !p.is_archived) return false;
      if (viewMode === 'chats' && p.is_archived) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.is_pinned && !b.is_pinned) return -1;
      if (!a.is_pinned && b.is_pinned) return 1;
      const timeA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
      const timeB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
      return timeB - timeA;
    });

  // Arşivli okunmamış: backend değeri varsa onu kullan (daha güvenilir),
  // yoksa bellekteki people listesinden hesapla (optimistik fallback)
  const archivedUnreadMemory = people
    .filter(p => p.is_archived && p.unread_count > 0)
    .reduce((total, p) => total + Number(p.unread_count || 0), 0);
  const archivedUnreadCount = notificationCounts.archived_unread ?? archivedUnreadMemory;

  // Confirm dialog handlers
  const confirmBlockPerson = async () => {
    if (!personToBlock) return;
    try {
      await api.post(`/messages/block/${personToBlock.session_id}`, { is_blocked: true, phone_number_id: personToBlock.phone_number_id });
      setPeople(prev => prev.map(p =>
        (p.session_id === personToBlock.session_id && p.phone_number_id === personToBlock.phone_number_id) ? { ...p, is_blocked: true } : p
      ));
      if (selectedSession?.session_id === personToBlock.session_id) {
        setSelectedSession(prev => ({ ...prev, is_blocked: true }));
      }
      setShowBlockDialog(false);
      setPersonToBlock(null);
    } catch (error) {
      console.error('Block error:', error);
      alert('Engelleme başarısız: ' + (error.response?.data?.error || error.message));
    }
  };

  const confirmUnblockPerson = async () => {
    try {
      await api.post(`/messages/block/${personToUnblock.session_id}`, { is_blocked: false, phone_number_id: personToUnblock.phone_number_id });
      setSelectedSession(prev => (prev?.session_id === personToUnblock.session_id && prev?.phone_number_id === personToUnblock.phone_number_id) ? { ...prev, is_blocked: false } : prev);
      setPeople(prev => prev.map(p =>
        (p.session_id === personToUnblock.session_id && p.phone_number_id === personToUnblock.phone_number_id) ? { ...p, is_blocked: false } : p
      ));
      showToast('Engel kaldırıldı', 'success');
      setShowUnblockDialog(false);
      setPersonToUnblock(null);
    } catch (error) {
      showToast('Engel kaldırma başarısız: ' + error.message, 'error');
    }
  };

  const handleUnblockFromSettings = async (person) => {
    try {
      await api.post(`/messages/block/${person.session_id}`, { is_blocked: false, phone_number_id: person.phone_number_id });
      setSelectedSession(prev => (prev?.session_id === person.session_id && prev?.phone_number_id === person.phone_number_id) ? { ...prev, is_blocked: false } : prev);
      setPeople(prev => prev.map(p =>
        (p.session_id === person.session_id && p.phone_number_id === person.phone_number_id) ? { ...p, is_blocked: false } : p
      ));
      showToast(`${person.name || person.session_id} engeli kaldırıldı`, 'success');
    } catch (error) {
      showToast('Engel kaldırma başarısız: ' + error.message, 'error');
    }
  };

  const confirmDeleteChat = async () => {
    try {
      await api.delete(`/messages/chat/${chatToDelete.session_id}?phone_number_id=${chatToDelete.phone_number_id}`);
      setPeople(prev => prev.filter(p => !(p.session_id === chatToDelete.session_id && p.phone_number_id === chatToDelete.phone_number_id)));
      if (selectedSession?.session_id === chatToDelete.session_id) {
        setSelectedSession(null);
      }
      showToast('Sohbet silindi', 'success');
      setShowDeleteDialog(false);
      setChatToDelete(null);
    } catch (error) {
      showToast('Sohbet silme başarısız: ' + error.message, 'error');
    }
  };

  const confirmClearChat = async () => {
    try {
      await api.delete(`/messages/clear/${chatToClear.session_id}?phone_number_id=${chatToClear.phone_number_id}`);
      setMessages([]);
      setPeople(prev => prev.map(p =>
        p.session_id === chatToClear.session_id
          ? { ...p, last_message: null, last_message_at: null }
          : p
      ));
      showToast('Sohbet temizlendi', 'success');
      setShowClearDialog(false);
      setChatToClear(null);
    } catch (error) {
      showToast('Sohbet temizleme başarısız: ' + error.message, 'error');
    }
  };

  const handlePasswordChanged = () => setShowFirstLoginModal(false);

  // TaleplerPanel → "Sohbete Başla" — chat ekranına geç, sidebar otomatik açık
  const handleTaleplerOpenChat = (person) => {
    setViewMode('chats');
    setSelectedSession(person);
    setShowPersonInfo(false);
    setShowTicketsSidebar(true);
    if (window.innerWidth < 768) setMobileView('chat');
  };

  // Resize Handler
  const handleMouseDown = (e) => {
    setIsResizing(true);
    e.preventDefault();
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizing) return;
      const newWidth = e.clientX - 60; // 60px sidebar width
      if (newWidth >= 300 && newWidth <= 600) {
        setPanelWidth(newWidth);
        localStorage.setItem('chatPanelWidth', newWidth.toString());
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  return (
    <>
      <FirstLoginModal show={showFirstLoginModal} onPasswordChanged={handlePasswordChanged} />

      <div className="flex w-full h-full bg-gray-100 dark:bg-d-main">
        <div className="flex w-full h-full shadow-2xl bg-white dark:bg-d-panel">
          {/* Sidebar */}
          <Sidebar
            viewMode={viewMode}
            setViewMode={setViewMode}
            archivedUnreadCount={archivedUnreadCount}
            openTicketsCount={notificationCounts.open_tickets || 0}
            onOpenSettings={settings.handleOpenSettings}
            user={user}
            connected={connected}
            onOpenSupport={() => setShowSupportModal(true)}
            phoneNumbers={phoneNumbers}
          />

          {/* Talepler tam sayfa görünümü */}
          {viewMode === 'tickets' && hasTickets && (
            <div className="flex-1 overflow-hidden">
              <TaleplerPanel
                people={people}
                onOpenChat={handleTaleplerOpenChat}
              />
            </div>
          )}

          {/* WhatsApp Hatları görünümü */}
          {viewMode === 'phones' && (
            <div className="flex-1 overflow-hidden">
              <PhoneNumbersPanel
                setViewMode={setViewMode}
                phoneNumbers={phoneNumbers}
              />
            </div>
          )}

          {/* Chat List or Settings Panel */}
          {viewMode !== 'tickets' && viewMode !== 'phones' && viewMode === 'settings' ? (
            <div 
              style={isMobile ? { width: '100%' } : { width: `${panelWidth}px` }}
              className="relative overflow-hidden bg-white dark:bg-d-panel border-r border-gray-200 dark:border-d-border"
            >
              {/* Settings Panel - Sol Menü */}
              <div className={`absolute inset-0 transition-transform duration-300 ease-in-out ${
                selectedCategory ? '-translate-x-full' : 'translate-x-0'
              }`}>
                <SettingsPanel
                  setViewMode={setViewMode}
                  selectedCategory={selectedCategory}
                  setSelectedCategory={setSelectedCategory}
                  user={user}
                  onLogout={logout}
                />
              </div>

              {/* Settings Detail - İçerik Paneli */}
              <div className={`absolute inset-0 transition-transform duration-300 ease-in-out ${
                selectedCategory ? 'translate-x-0' : 'translate-x-full'
              }`}>
                <SettingDetail
                  selectedCategory={selectedCategory}
                  setSelectedCategory={setSelectedCategory}
                  isMobile={isMobile}
                  appSettings={appSettings.settings}
                  onMuteArchivedChange={appSettings.setMuteArchivedChats}
                  onNotifyTypesChange={appSettings.setNotifyTypes}
                  onQuietHoursChange={appSettings.setQuietHours}
                  people={people}
                  onShowBlockedList={() => setShowBlockedList(true)}
                />
              </div>

              {/* Resize Handle */}
              <div
                ref={resizeRef}
                onMouseDown={handleMouseDown}
                className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-emerald-500 transition-colors z-50 ${
                  isResizing ? 'bg-emerald-500' : 'bg-transparent'
                }`}
              >
                <div className="absolute top-1/2 right-0 transform -translate-y-1/2 w-1 h-12 bg-gray-300 dark:bg-d-border rounded-l-full" />
              </div>
            </div>
          ) : viewMode !== 'tickets' && viewMode !== 'phones' ? (
            <div
              style={isMobile ? { width: '100%' } : { width: `${panelWidth}px` }}
              className={`relative ${isMobile && mobileView === 'chat' ? 'hidden' : 'block'}`}
            >
              <ChatList
                viewMode={viewMode}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                filteredPeople={filteredPeople}
                selectedSession={selectedSession}
                onSelectPerson={handleSelectPerson}
                onContextMenu={handleContextMenu}
                renderLastMessage={renderLastMessage}
                loadingPeople={loadingPeople}
                onNewChat={() => setShowNewChatModal(true)}
                phoneNumbers={phoneNumbers}
                phoneFilter={phoneFilter}
                setPhoneFilter={setPhoneFilter}
              />

              {/* Resize Handle */}
              <div
                ref={resizeRef}
                onMouseDown={handleMouseDown}
                className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-emerald-500 transition-colors z-50 ${
                  isResizing ? 'bg-emerald-500' : 'bg-transparent'
                }`}
              >
                <div className="absolute top-1/2 right-0 transform -translate-y-1/2 w-1 h-12 bg-gray-300 dark:bg-d-border rounded-l-full" />
              </div>
            </div>
          ) : null}

          {/* Main Chat Area or Settings Wide Panel */}
          {viewMode !== 'settings' && viewMode !== 'tickets' && viewMode !== 'phones' && (
            <div className={`${isMobile && mobileView !== 'chat' ? 'hidden' : 'flex'} flex-1 relative overflow-hidden`}>
              <main className="flex-1 flex flex-col bg-gray-50 dark:bg-d-panel relative overflow-hidden">
                {!selectedSession ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-d-panel dark:to-d-main">
                  <div className="max-w-md flex flex-col items-center animate-fadeIn">
                    <div className="w-80 h-64 mb-10 relative">
                      <div className="absolute inset-0 bg-gradient-to-br from-emerald-100 to-emerald-50 dark:from-emerald-900/20 dark:to-emerald-800/10 rounded-3xl opacity-50 blur-2xl"></div>
                      <img
                        alt="Desktop Connectivity"
                        className="relative w-full h-full object-contain drop-shadow-lg"
                        src="https://lh3.googleusercontent.com/aida-public/AB6AXuAcm-DQnRKehSdrXJNZ0EDtgYatrN41F2nnTeRqmznGIUposvLa6YAKF_GxxEImS3Yc0JyqrChY1v_ThSWNLXq9s0ABiGxTq5RsvRT-pmSwwEr3t-olZo8iP4RS89YOLRkjmUL3mMDplyAz9wZ74lyXVMA7DXyyyLFOBjsv48rRuvnrIPBO_muiYUnajflZqAhrwAVco4mBgQtncVNCfMuJVSnw0_QOoPGMXL1siujxwk4-INgzyoSYS5nUZKHGBg3Qp0gTLprBE0E"
                      />
                    </div>
                    <h2 className="text-[32px] font-semibold text-gray-900 dark:text-d-text mb-4 tracking-tight">Sohbet Başlatın</h2>
                    <p className="text-[14px] leading-relaxed text-gray-600 dark:text-d-muted mb-8 max-w-sm">
                      Sol taraftan bir kişi seçerek sohbet başlatın
                    </p>
                    <div className="mt-20 flex items-center gap-2 text-gray-500 dark:text-d-muted text-[13px]">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1Z"/>
                      </svg>
                      Mesajlarınız uçtan uca şifreli
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <ChatHeader
                    selectedSession={selectedSession}
                    connected={connected}
                    phoneNumbers={phoneNumbers}
                    onMuteToggle={handleHeaderMuteToggle}
                    onFavoriteToggle={handleHeaderFavoriteToggle}
                    onArchiveToggle={handleHeaderArchiveToggle}
                    onCloseChat={() => setSelectedSession(null)}
                    onOpenPersonInfo={() => setShowPersonInfo(true)}
                    onBlock={handleHeaderBlock}
                    onClearChat={handleHeaderClearChat}
                    onDeleteChat={handleHeaderDeleteChat}
                    onMessageSelect={handleMessageSelect}
                    onMobileBack={handleMobileBack}
                    onSearchChange={handleChatSearchChange}
                    searchResultCount={chatSearchMatches.length}
                    searchResultIndex={chatSearchIndex}
                    onNextMatch={handleNextMatch}
                    onPrevMatch={handlePrevMatch}
                    showTicketsSidebar={showTicketsSidebar}
                    onToggleTicketsSidebar={hasTickets ? () => {
                      setShowTicketsSidebar(prev => !prev);
                      if (!showTicketsSidebar) setShowPersonInfo(false);
                    } : undefined}
                    ticketOpenCount={notificationCounts.open_tickets || 0}
                  />

                  <MessageArea
                    messages={messages}
                    loading={loading}
                    messagesContainerRef={messagesContainerRef}
                    token={mediaToken}
                    openImageViewer={imageViewer.openImageViewer}
                    downloadFile={downloadFile}
                    hasMoreMessages={hasMoreMessages}
                    loadingOlder={loadingOlder}
                    onLoadOlder={loadOlderMessages}
                    personName={selectedSession?.name || selectedSession?.session_id}
                    onReply={(msg) => setReplyingTo(msg)}
                    onScrollToMessage={scrollToMessage}
                    highlightedMsgId={highlightedMsgId}
                    chatSearchQuery={chatSearchQuery}
                  />

                  <MessageInput
                    selectedSession={selectedSession}
                    connectionType={selectedSession?.connection_type || user?.connectionType}
                    phoneStatus={(() => {
                      const phone = phoneNumbers.find(p => p.id === selectedSession?.phone_number_id);
                      if (!phone || phone.connection_type !== 'evolution_qr') return null;
                      return { status: phone.connection_status, reason: phone.connection_status_reason, phoneName: phone.name };
                    })()}
                    onGoToPhones={() => setViewMode('phones')}
                    messageText={messageText}
                    setMessageText={setMessageText}
                    selectedFile={selectedFile}
                    filePreview={filePreview}
                    onFileSelect={handleFileSelect}
                    onRemoveFile={handleRemoveFile}
                    onSendMessage={handleSendMessage}
                    fileInputRef={fileInputRef}
                    sendingMessage={sendingMessage}
                    setPersonToUnblock={setPersonToUnblock}
                    setShowUnblockDialog={setShowUnblockDialog}
                    setChatToDelete={setChatToDelete}
                    setShowDeleteDialog={setShowDeleteDialog}
                    onOpenTemplates={(selectedSession?.connection_type || user?.connectionType) === 'whatsapp_business' ? () => setShowTemplateModal(true) : undefined}
                    replyingTo={replyingTo}
                    onCancelReply={() => setReplyingTo(null)}
                  />
                </>
              )}
            </main>

            {/* Person Info Panel */}
            <PersonInfoPanel
              show={showPersonInfo}
              selectedSession={selectedSession}
              setSelectedSession={setSelectedSession}
              setPeople={setPeople}
              editMode={editMode}
              setEditMode={setEditMode}
              editedName={editedName}
              setEditedName={setEditedName}
              editedAbout={editedAbout}
              setEditedAbout={setEditedAbout}
              showToast={showToast}
              onClose={() => { setShowPersonInfo(false); setEditMode(false); }}
              onFavoriteToggle={handlePersonInfoFavoriteToggle}
              onBlock={handlePersonInfoBlock}
              onDeleteChat={handlePersonInfoDelete}
            />

            {/* Tickets Sidebar */}
            <TicketsSidebar
              show={showTicketsSidebar && !!selectedSession}
              selectedSession={selectedSession}
              onClose={() => setShowTicketsSidebar(false)}
            />
          </div>
          )}
        </div>
      </div>

      {/* Context Menu */}
      <ContextMenu
        contextMenu={contextMenu}
        contextMenuPerson={contextMenuPerson}
        onArchive={handleArchiveChat}
        onMute={handleMuteChat}
        onPin={handlePinChat}
        onMarkUnread={handleMarkUnread}
        onToggleFavorite={handleToggleFavoriteFromMenu}
        onBlock={handleBlockChat}
        onDelete={handleDeleteChat}
        onClose={closeContextMenu}
      />

      {/* Block Confirmation Dialog */}
      <ConfirmDialog
        show={showBlockDialog && !!personToBlock}
        title={`${personToBlock?.isim || personToBlock?.session_id} engellensin mi?`}
        description="Bu kişi sizi arayamayacak veya size mesaj gönderemeyecek. Söz konusu kişiye onu engellediğiniz ya da şikayet ettiğiniz bildirilmeyecek."
        confirmText="Engelle"
        confirmButtonColor="bg-red-600 hover:bg-red-700"
        onConfirm={confirmBlockPerson}
        onCancel={() => { setShowBlockDialog(false); setPersonToBlock(null); }}
      />

      {/* Unblock Confirmation Dialog */}
      <ConfirmDialog
        show={showUnblockDialog && !!personToUnblock}
        title={`${personToUnblock?.isim || personToUnblock?.session_id} engelini kaldır?`}
        description="Engeli kaldırdığınızda bu kişi size tekrar mesaj gönderebilecek ve siz de bu kişiye mesaj gönderebileceksiniz."
        confirmText="Engeli Kaldır"
        confirmButtonColor="bg-emerald-600 hover:bg-emerald-700"
        onConfirm={confirmUnblockPerson}
        onCancel={() => { setShowUnblockDialog(false); setPersonToUnblock(null); }}
      />

      {/* Delete Chat Confirmation Dialog */}
      <ConfirmDialog
        show={showDeleteDialog && !!chatToDelete}
        title={`${chatToDelete?.isim || chatToDelete?.session_id} sohbetini sil?`}
        warning="⚠️ Bu işlem geri alınamaz!"
        description="Bu kişiyle olan tüm mesajlarınız kalıcı olarak silinecek. Silinen mesajlar geri getirilemez."
        confirmText="Sohbeti Sil"
        confirmButtonColor="bg-red-600 hover:bg-red-700"
        onConfirm={confirmDeleteChat}
        onCancel={() => { setShowDeleteDialog(false); setChatToDelete(null); }}
      />

      {/* Clear Chat Confirmation Dialog */}
      <ConfirmDialog
        show={showClearDialog && !!chatToClear}
        title={`${chatToClear?.name || chatToClear?.session_id} sohbetini temizle?`}
        warning="⚠️ Tüm konuşmalar silinecek!"
        warningColor="orange"
        description="Bu kişiyle olan tüm mesajlarınız silinecek ancak kişi kayıtlı kalacak. Silinen mesajlar geri getirilemez."
        confirmText="Sohbeti Temizle"
        confirmButtonColor="bg-orange-600 hover:bg-orange-700"
        onConfirm={confirmClearChat}
        onCancel={() => { setShowClearDialog(false); setChatToClear(null); }}
      />

      {/* Blocked People Modal */}
      {showBlockedList && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowBlockedList(false)}>
          <div className="bg-white dark:bg-d-panel rounded-lg shadow-xl max-w-md w-full max-h-[80vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-gray-200 dark:border-d-border flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-d-text">Engellenen Kişiler</h3>
              <button
                onClick={() => setShowBlockedList(false)}
                className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
              >
                <svg className="w-5 h-5 text-gray-600 dark:text-d-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="overflow-y-auto max-h-[calc(80vh-80px)] custom-scrollbar">
              {people.filter(p => p.is_blocked).length === 0 ? (
                <div className="p-8 text-center">
                  <svg className="w-16 h-16 mx-auto text-gray-400 dark:text-d-muted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  </svg>
                  <p className="text-gray-600 dark:text-d-muted">Engellenmiş kişi yok</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-200 dark:divide-d-border">
                  {people.filter(p => p.is_blocked).map((person) => (
                    <div key={person.id} className="px-6 py-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-d-hover/50 transition-colors">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-gray-400 text-white flex items-center justify-center font-bold text-sm shrink-0">
                          {person.isim?.charAt(0)?.toUpperCase() || person.session_id?.charAt(0)?.toUpperCase() || '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 dark:text-d-text truncate">{person.isim || person.session_id}</p>
                          <p className="text-sm text-gray-500 dark:text-d-muted truncate">{person.session_id}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          handleUnblockFromSettings(person);
                          if (people.filter(p => p.is_blocked).length === 1) {
                            setShowBlockedList(false);
                          }
                        }}
                        className="px-4 py-2 text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-lg transition-colors shrink-0"
                      >
                        Engeli Kaldır
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Viewer */}
      <ImageViewer
        showImageViewer={imageViewer.showImageViewer}
        currentImage={imageViewer.currentImage}
        imageList={imageViewer.imageList}
        currentImageIndex={imageViewer.currentImageIndex}
        setShowImageViewer={imageViewer.setShowImageViewer}
        setCurrentImageIndex={imageViewer.setCurrentImageIndex}
        setCurrentImage={imageViewer.setCurrentImage}
        downloadFile={downloadFile}
        token={mediaToken}
      />

      {/* Support Modal */}
      <SupportModal
        show={showSupportModal}
        onClose={() => setShowSupportModal(false)}
        user={user}
      />

      {/* Yeni Sohbet Modal */}
      <NewChatModal
        show={showNewChatModal}
        onClose={() => setShowNewChatModal(false)}
        onSuccess={handleNewChatSuccess}
        phoneNumbers={phoneNumbers}
      />

      {/* Template Modal */}
      <TemplateModal
        show={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        sessionId={selectedSession?.session_id}
        sessionName={selectedSession?.name || selectedSession?.session_id}
        phoneNumberId={selectedSession?.phone_number_id}
        onSend={async ({ template_name, template_language, template_variables, rendered_text }) => {
          await api.post('/messages/send-template', {
            session_id: selectedSession.session_id,
            phone_number_id: selectedSession?.phone_number_id,
            template_name,
            template_language,
            template_variables,
            rendered_text,
          });
        }}
      />

      {/* Toast */}
      <ToastNotification toast={toast} />

      {/* Mobil Alt Navigasyon — sadece mobilde ve chat ekranında değilken göster */}
      {mobileView !== 'chat' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-d-panel border-t border-gray-200 dark:border-d-border flex h-14">
          <button
            onClick={() => { setViewMode('chats'); setMobileView('list'); }}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${viewMode === 'chats' ? 'text-emerald-600' : 'text-gray-500 dark:text-d-muted'}`}
          >
            <MessageCircle className="w-6 h-6" />
            <span className="text-[10px] font-medium">Sohbetler</span>
          </button>
          <button
            onClick={() => { setViewMode('archived'); setMobileView('list'); }}
            className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${viewMode === 'archived' ? 'text-emerald-600' : 'text-gray-500 dark:text-d-muted'}`}
          >
            <Archive className="w-6 h-6" />
            {archivedUnreadCount > 0 && (
              <span className="absolute top-1 left-1/2 ml-2 bg-emerald-600 text-white text-[9px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">
                {archivedUnreadCount > 99 ? '99+' : archivedUnreadCount}
              </span>
            )}
            <span className="text-[10px] font-medium">Arşiv</span>
          </button>
          <button
            onClick={() => { setViewMode('settings'); settings.handleOpenSettings(); setMobileView('list'); }}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${viewMode === 'settings' ? 'text-emerald-600' : 'text-gray-500 dark:text-d-muted'}`}
          >
            <Settings className="w-6 h-6" />
            <span className="text-[10px] font-medium">Ayarlar</span>
          </button>
          {/* Bağlantı durumu indikatörü */}
          <div className={`absolute top-0 right-3 w-2 h-2 rounded-full mt-1 ${connected ? 'bg-emerald-500' : 'bg-red-500'}`} />
        </nav>
      )}
    </>
  );
};

export default UserDashboard;
