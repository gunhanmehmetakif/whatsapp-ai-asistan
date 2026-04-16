import { useEffect, useCallback, useState } from 'react';
import { MessageCircle, Paperclip, Loader2, Download, Play, Reply, Image, Video, Mic, FileText, MapPin, ExternalLink, Bot } from 'lucide-react';
import { groupMessagesByDate } from '../utils/chatUtils';
import { BASE_API_URL } from '../../../config/api';

// Durum ikonu ayrı component — karmaşık ternary zincirini önler
const StatusIcon = ({ durumu, error }) => {
  if (durumu === 'failed') return (
    <span
      className="relative group cursor-default"
      title={error || 'Gönderilemedi'}
    >
      <svg className="w-3.5 h-3.5 text-red-500" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"/>
      </svg>
      {error && (
        <span className="pointer-events-none absolute bottom-full right-0 mb-1 z-50 whitespace-nowrap rounded bg-gray-900 dark:bg-gray-700 px-2 py-1 text-xs text-white opacity-0 group-hover:opacity-100 transition-opacity max-w-48 truncate">
          {error}
        </span>
      )}
    </span>
  );
  if (durumu === 'read') return (
    <svg className="w-3.5 h-3.5 text-blue-500" viewBox="0 0 24 24" fill="currentColor">
      <path d="M0.41,13.41L6,19L7.41,17.58L1.83,12M22.24,5.58L11.66,16.17L7.5,12L6.07,13.41L11.66,19L23.66,7M18,7L16.59,5.58L10.24,11.93L11.66,13.34L18,7Z"/>
    </svg>
  );
  if (durumu === 'delivered') return (
    <svg className="w-3.5 h-3.5 text-gray-400 dark:text-d-muted" viewBox="0 0 24 24" fill="currentColor">
      <path d="M0.41,13.41L6,19L7.41,17.58L1.83,12M22.24,5.58L11.66,16.17L7.5,12L6.07,13.41L11.66,19L23.66,7M18,7L16.59,5.58L10.24,11.93L11.66,13.34L18,7Z"/>
    </svg>
  );
  if (durumu === 'sent') return (
    <svg className="w-3.5 h-3.5 text-gray-400 dark:text-d-muted" viewBox="0 0 24 24" fill="currentColor">
      <path d="M9,20.42L2.79,14.21L5.62,11.38L9,14.77L18.88,4.88L21.71,7.71L9,20.42Z"/>
    </svg>
  );
  return (
    <svg className="w-3.5 h-3.5 text-gray-400 dark:text-d-muted" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z"/>
    </svg>
  );
};

// Dosya boyutunu formatla
const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Alıntı bloğu medya önizleme: resim thumbnail, diğerleri ikon
const ReplyMediaContent = ({ snapshot, token }) => {
  if (!snapshot) return null;
  const { mesaj_turu, mesaj, file_id } = snapshot;

  if (mesaj_turu === 'image' && file_id) {
    return (
      <div className="flex items-center gap-2">
        <img
          src={`${BASE_API_URL}/api/messages/file/${file_id}?token=${token}`}
          alt=""
          className="w-10 h-10 rounded object-cover flex-shrink-0 bg-gray-200 dark:bg-gray-700"
        />
        <span className="text-xs text-gray-500 dark:text-d-muted">Fotoğraf</span>
      </div>
    );
  }
  if (mesaj_turu === 'video') {
    return (
      <div className="flex items-center gap-1.5 text-gray-500 dark:text-d-muted">
        <Video className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="text-xs">Video</span>
      </div>
    );
  }
  if (mesaj_turu === 'audio') {
    return (
      <div className="flex items-center gap-1.5 text-gray-500 dark:text-d-muted">
        <Mic className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="text-xs">Ses kaydı</span>
      </div>
    );
  }
  if (mesaj_turu === 'file') {
    return (
      <div className="flex items-center gap-1.5 text-gray-500 dark:text-d-muted">
        <FileText className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="text-xs truncate">Dosya</span>
      </div>
    );
  }
  if (mesaj_turu === 'sticker') {
    return (
      <div className="flex items-center gap-1.5 text-gray-500 dark:text-d-muted">
        <Image className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="text-xs">Sticker</span>
      </div>
    );
  }
  if (mesaj_turu === 'location') {
    return (
      <div className="flex items-center gap-1.5 text-gray-500 dark:text-d-muted">
        <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-red-500" />
        <span className="text-xs">{mesaj || 'Konum'}</span>
      </div>
    );
  }
  // text veya template
  return (
    <span className="text-xs text-gray-600 dark:text-d-muted truncate leading-snug">
      {mesaj || '[Mesaj]'}
    </span>
  );
};

const MessageArea = ({ messages, loading, messagesContainerRef, token, openImageViewer, downloadFile, hasMoreMessages, loadingOlder, onLoadOlder, onReply, personName, onScrollToMessage, highlightedMsgId, chatSearchQuery }) => {
  // Arama metnini vurgula
  const highlightText = (text) => {
    if (!chatSearchQuery?.trim() || !text) return text;
    const escaped = chatSearchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === chatSearchQuery.toLowerCase()
        ? <mark key={i} className="bg-yellow-300 dark:bg-yellow-500/60 text-inherit rounded-sm">{part}</mark>
        : part
    );
  };
  // Hangi medyaların yüklendiğini takip et
  const [loadedMedia, setLoadedMedia] = useState(new Set());
  // Hover'daki mesaj id'si (reply butonu için)
  const [hoveredMsgId, setHoveredMsgId] = useState(null);
  // Yukarı scroll ile eski mesajları yükle
  const handleScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container || loadingOlder || !hasMoreMessages) return;
    // Scroll pozisyonu en üste 100px'den yakınsa eski mesajları yükle
    if (container.scrollTop < 100) {
      onLoadOlder();
    }
  }, [loadingOlder, hasMoreMessages, onLoadOlder, messagesContainerRef]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, [handleScroll, messagesContainerRef]);

  return (
    <div
      ref={messagesContainerRef}
      className="flex-1 overflow-y-auto px-2 md:px-8 py-4 pb-20 custom-scrollbar bg-[#e5ddd5] dark:bg-d-main"
      style={{
        backgroundImage: 'url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGcgZmlsbD0ibm9uZSIgZmlsbC1ydWxlPSJldmVub2RkIj48Y2lyY2xlIGZpbGw9IiNGRkYiIGZpbGwtb3BhY2l0eT0iLjA1IiBjeD0iMjAiIGN5PSIyMCIgcj0iMiIvPjwvZz48L3N2Zz4=)',
      }}
    >
      {loading ? (
        <div className="flex justify-center items-center h-full">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full text-gray-500 dark:text-d-muted">
          <MessageCircle className="w-16 h-16 mb-4" />
          <p className="text-lg">Henüz mesaj yok</p>
          <p className="text-sm mt-2">İlk mesajı göndererek sohbete başlayın</p>
        </div>
      ) : (
        <>
          {/* Eski mesajlar yüklenirken spinner */}
          {loadingOlder && (
            <div className="flex justify-center py-3">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          )}
          {/* Daha fazla mesaj varsa bilgi */}
          {hasMoreMessages && !loadingOlder && (
            <div className="flex justify-center py-2">
              <button
                onClick={onLoadOlder}
                className="text-xs text-gray-500 dark:text-d-muted hover:text-gray-700 dark:hover:text-d-text transition-colors px-3 py-1 rounded-full bg-white/60 dark:bg-d-header/60"
              >
                ↑ Eski mesajları yükle
              </button>
            </div>
          )}
          {groupMessagesByDate(messages).map((item, index) => {
          if (item.type === 'date') {
            return (
              <div key={`date-${index}`} className="text-center my-4">
                <span className="bg-white/70 dark:bg-d-header/90 text-gray-600 dark:text-d-muted px-3 py-1 rounded-lg text-xs shadow-sm">
                  {item.label}
                </span>
              </div>
            );
          }
          const msg = item.data;
          const isOutgoing = msg.direction === 'out';
          const isAI = msg.sender_type === 'ai';
          const hasReactions = msg.reactions && Object.keys(msg.reactions).length > 0;
          const isHighlighted = highlightedMsgId === msg.id;
          return (
            <div
              key={msg.id}
              id={`msg-${msg.id}`}
              className={`flex ${hasReactions ? 'mb-5' : 'mb-2'} ${isOutgoing ? 'justify-end' : 'justify-start'} group/msg transition-all duration-150
                ${isHighlighted ? 'animate-msg-flash' : ''}`}
              onMouseEnter={() => setHoveredMsgId(msg.id)}
              onMouseLeave={() => setHoveredMsgId(null)}
            >
              {/* Gelen mesajlarda reply butonu solda */}
              {!isOutgoing && (
                <button
                  onClick={() => onReply && onReply(msg)}
                  className={`hidden md:flex self-center mr-1 p-1.5 rounded-full text-gray-400 dark:text-d-muted hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-100 dark:hover:bg-white/10 transition-all
                    ${hoveredMsgId === msg.id ? 'opacity-100' : 'opacity-0'}`}
                  title="Yanıtla"
                >
                  <Reply className="w-4 h-4" />
                </button>
              )}
              <div className="relative max-w-[85%] md:max-w-[65%]">
              <div className={`rounded-lg px-3 py-2 shadow-sm ${
                msg.mesaj === '⚠️ Desteklenmeyen mesaj türü'
                  ? 'bg-gray-100 dark:bg-gray-800/60 text-gray-400 dark:text-gray-500 border border-dashed border-gray-300 dark:border-gray-600'
                  : isAI
                    ? 'bg-violet-50 dark:bg-violet-900/30 text-gray-900 dark:text-d-text'
                    : isOutgoing
                      ? 'bg-emerald-50 dark:bg-d-msg-out text-gray-900 dark:text-d-text'
                      : 'bg-white dark:bg-d-msg-in text-gray-900 dark:text-d-text'
              }`}>
                {/* AI rozeti */}
                {isAI && (
                  <div className="flex items-center gap-1 mb-1.5">
                    <Bot className="w-3 h-3 text-violet-500 dark:text-violet-400" />
                    <span className="text-[10px] font-semibold text-violet-600 dark:text-violet-400 uppercase tracking-wide">AI</span>
                  </div>
                )}
                {/* Yanıtlanan mesaj bloğu — tıklayınca orijinal mesaja scroll */}
                {msg.replied_to_snapshot && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => msg.replied_to_id && onScrollToMessage && onScrollToMessage(msg.replied_to_id)}
                    onKeyDown={(e) => e.key === 'Enter' && msg.replied_to_id && onScrollToMessage && onScrollToMessage(msg.replied_to_id)}
                    className={`mb-2 rounded overflow-hidden border-l-4 cursor-pointer transition-opacity hover:opacity-80 ${
                      isAI ? 'border-violet-500 bg-violet-100/60 dark:bg-violet-900/30'
                        : isOutgoing ? 'border-emerald-600 bg-emerald-100/60 dark:bg-emerald-900/30'
                        : 'border-emerald-500 bg-black/5 dark:bg-white/5'
                    } px-2.5 py-1.5`}>
                    <p className={`text-[11px] font-semibold mb-1 ${
                      isAI ? 'text-violet-700 dark:text-violet-400'
                        : isOutgoing ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {msg.replied_to_snapshot.direction === 'out'
                        ? (msg.replied_to_snapshot.sender_type === 'ai' ? 'AI' : 'Siz')
                        : (personName || 'Karşı Taraf')}
                    </p>
                    <ReplyMediaContent snapshot={msg.replied_to_snapshot} token={token} />
                  </div>
                )}
                {/* KONUM MESAJI */}
                {msg.mesaj_turu === 'location' && msg.metadata?.latitude != null && (
                  <a
                    href={`https://www.google.com/maps?q=${msg.metadata.latitude},${msg.metadata.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 min-w-[220px] max-w-[280px] px-3 py-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <MapPin className="w-5 h-5 text-red-500 flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate leading-tight">
                        {msg.metadata.location_name || 'Konum'}
                      </p>
                      <p className="text-[11px] text-gray-500 dark:text-d-muted mt-0.5">
                        {msg.metadata.latitude.toFixed(5)}, {msg.metadata.longitude.toFixed(5)}
                      </p>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-gray-400 dark:text-d-muted flex-shrink-0" />
                  </a>
                )}

                {/* STİCKER */}
                {msg.mesaj_turu === 'sticker' && msg.file_id && (
                  <img
                    src={`${BASE_API_URL}/api/messages/file/${msg.file_id}?token=${token}`}
                    alt="Sticker"
                    className="w-[160px] h-[160px] object-contain select-none"
                    draggable={false}
                  />
                )}

                {msg.file_id && msg.mesaj_turu !== 'sticker' && (
                  <div className="mb-2">
                    {/* RESİM */}
                    {msg.mesaj_turu === 'image' && (
                      <div className="relative rounded-lg overflow-hidden max-w-[320px] bg-gray-200 dark:bg-gray-700">
                        {!loadedMedia.has(msg.file_id) ? (
                          // Placeholder + Yükleme butonu
                          <div 
                            className="relative w-full h-64 flex flex-col items-center justify-center gap-3 cursor-pointer hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                            onClick={() => {
                              setLoadedMedia(prev => new Set([...prev, msg.file_id]));
                            }}
                          >
                            <div className="absolute inset-0 bg-gradient-to-br from-gray-300 to-gray-400 dark:from-gray-700 dark:to-gray-800" />
                            <button className="relative z-10 flex items-center gap-2 px-4 py-2.5 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors">
                              <Download className="w-5 h-5" />
                              <span className="text-sm font-medium">{formatFileSize(msg.file_size)}</span>
                            </button>
                          </div>
                        ) : (
                          // Yüklenmiş resim
                          <>
                            <img
                              src={`${BASE_API_URL}/api/messages/file/${msg.file_id}?token=${token}`}
                              alt="Resim"
                              className="w-full max-h-80 object-contain cursor-pointer hover:opacity-90 transition-opacity"
                              onClick={() => {
                                const images = messages.filter(m => m.mesaj_turu === 'image' && m.file_id);
                                openImageViewer(images, msg.file_id);
                              }}
                            />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadFile(msg.file_id, msg.original_name || msg.file_name || 'resim.jpg');
                              }}
                              className="absolute top-2 right-2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors"
                              title="İndir"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* VİDEO */}
                    {msg.mesaj_turu === 'video' && (
                      <div className="relative rounded-lg overflow-hidden max-w-[320px] bg-gray-200 dark:bg-gray-700">
                        {!loadedMedia.has(msg.file_id) ? (
                          // Placeholder + Yükleme butonu
                          <div 
                            className="relative w-full h-64 flex flex-col items-center justify-center gap-3 cursor-pointer hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                            onClick={() => {
                              setLoadedMedia(prev => new Set([...prev, msg.file_id]));
                            }}
                          >
                            <div className="absolute inset-0 bg-gradient-to-br from-gray-400 to-gray-500 dark:from-gray-600 dark:to-gray-700" />
                            <button className="relative z-10 flex items-center gap-2 px-4 py-2.5 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors">
                              <Download className="w-5 h-5" />
                              <span className="text-sm font-medium">{formatFileSize(msg.file_size)}</span>
                            </button>
                            {/* Video ikonu sol alt */}
                            <div className="absolute bottom-2 left-2 flex items-center gap-1.5 text-white text-xs font-medium bg-black/60 px-2 py-1 rounded">
                              <Play className="w-3 h-3" />
                              <span>Video</span>
                            </div>
                          </div>
                        ) : (
                          // Yüklenmiş video
                          <>
                            <video 
                              controls 
                              className="w-full max-h-80 bg-black"
                              preload="metadata"
                            >
                              <source src={`${BASE_API_URL}/api/messages/file/${msg.file_id}?token=${token}`} />
                            </video>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadFile(msg.file_id, msg.original_name || msg.file_name || 'video.mp4');
                              }}
                              className="absolute top-2 right-2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors"
                              title="İndir"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* AUDIO */}
                    {msg.mesaj_turu === 'audio' && (
                      <div className="bg-black/5 dark:bg-white/5 rounded-lg p-3 min-w-[280px] max-w-[320px]">
                        {!loadedMedia.has(msg.file_id) ? (
                          <button
                            onClick={() => setLoadedMedia(prev => new Set([...prev, msg.file_id]))}
                            className="flex items-center gap-3 w-full text-left hover:bg-black/5 dark:hover:bg-white/5 rounded p-1 transition-colors"
                          >
                            <div className="w-10 h-10 rounded-full bg-green-500 dark:bg-green-600 flex items-center justify-center">
                              <Play className="w-5 h-5 text-white ml-0.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate">{msg.original_name || 'Ses Kaydı'}</div>
                              <div className="text-xs text-gray-500 dark:text-d-muted">{formatFileSize(msg.file_size)}</div>
                            </div>
                          </button>
                        ) : (
                          <div>
                            <div className="text-xs text-gray-600 dark:text-d-muted mb-2">{msg.original_name || 'Ses Kaydı'}</div>
                            <audio controls className="w-full" preload="metadata">
                              <source src={`${BASE_API_URL}/api/messages/file/${msg.file_id}?token=${token}`} />
                            </audio>
                          </div>
                        )}
                      </div>
                    )}

                    {/* DOSYA */}
                    {msg.mesaj_turu === 'file' && (
                      <button
                        onClick={() => downloadFile(msg.file_id, msg.original_name || msg.file_name || 'dosya')}
                        className="flex items-center gap-3 p-3 bg-black/5 dark:bg-white/5 rounded-lg min-w-[240px] max-w-[320px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors group"
                      >
                        <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                          <Paperclip className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{msg.original_name || msg.file_name || 'Dosya'}</div>
                          <div className="text-xs text-gray-500 dark:text-d-muted">{formatFileSize(msg.file_size)}</div>
                        </div>
                        <Download className="w-5 h-5 text-gray-600 dark:text-gray-400 flex-shrink-0" />
                      </button>
                    )}
                  </div>
                )}
                {msg.mesaj && (
                  <div className="flex items-end gap-1.5 flex-wrap">
                    {msg.mesaj === '⚠️ Desteklenmeyen mesaj türü' ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <span className="text-sm italic text-gray-400 dark:text-gray-500 select-none">
                          Desteklenmeyen mesaj türü
                        </span>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap text-sm leading-relaxed flex-1">{highlightText(msg.mesaj)}</div>
                    )}
                    <div className="flex items-center gap-0.5 flex-shrink-0">
                      <span className="text-[11px] text-[#637360] dark:text-[#AABFB8]">
                        {new Date(msg.zaman).toLocaleTimeString('tr-TR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {isOutgoing && <StatusIcon durumu={msg.mesaj_durumu} error={msg.webhook_error} />}
                    </div>
                  </div>
                )}
                {/* Sadece dosya varsa timestamp */}
                {!msg.mesaj && msg.file_id && (
                  <div className="flex items-center gap-0.5 justify-end mt-1">
                    <span className="text-[11px] text-[#637360] dark:text-[#AABFB8]">
                      {new Date(msg.zaman).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {isOutgoing && <StatusIcon durumu={msg.mesaj_durumu} error={msg.webhook_error} />}
                  </div>
                )}
                {/* Konum mesajında timestamp — dosya ve metin yok */}
                {msg.mesaj_turu === 'location' && (
                  <div className="flex items-center gap-0.5 justify-end mt-1 px-1">
                    <span className="text-[11px] text-[#637360] dark:text-[#AABFB8]">
                      {new Date(msg.zaman).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {isOutgoing && <StatusIcon durumu={msg.mesaj_durumu} error={msg.webhook_error} />}
                  </div>
                )}
              </div>
              {/* Reactions — balonun dışında alt köşede, WhatsApp stili */}
              {hasReactions && (() => {
                const grouped = Object.values(msg.reactions).reduce((acc, emoji) => {
                  acc[emoji] = (acc[emoji] || 0) + 1;
                  return acc;
                }, {});
                return (
                  <div className={`absolute -bottom-4 ${isOutgoing ? 'right-1' : 'left-1'} flex gap-0.5`}>
                    {Object.entries(grouped).map(([emoji, count]) => (
                      <span
                        key={emoji}
                        className="inline-flex items-center gap-0.5 bg-white dark:bg-d-header border border-gray-200 dark:border-d-border rounded-full px-1.5 py-0.5 shadow-md select-none text-sm"
                        title={`${count} kişi`}
                      >
                        {emoji}{count > 1 && <span className="text-[11px] text-gray-500 dark:text-d-muted font-medium ml-0.5">{count}</span>}
                      </span>
                    ))}
                  </div>
                );
              })()}
              </div>
              {/* Giden mesajlarda reply butonu sağda */}
              {isOutgoing && (
                <button
                  onClick={() => onReply && onReply(msg)}
                  className={`hidden md:flex self-center ml-1 p-1.5 rounded-full text-gray-400 dark:text-d-muted hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-100 dark:hover:bg-white/10 transition-all
                    ${hoveredMsgId === msg.id ? 'opacity-100' : 'opacity-0'}`}
                  title="Yanıtla"
                >
                  <Reply className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })}
        </>
      )}
    </div>
  );
};

export default MessageArea;
