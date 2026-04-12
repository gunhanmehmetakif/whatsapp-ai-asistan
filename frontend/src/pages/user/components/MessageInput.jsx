import { Send, Paperclip, X, LayoutTemplate, Reply, Image, Video, Mic, FileText, MapPin, WifiOff } from 'lucide-react';
import { checkCanSendMessage } from '../utils/chatUtils';

const MessageInput = ({
  selectedSession,
  connectionType,
  phoneStatus,      // { status, reason, phoneName } — evolution_qr hatları için
  onGoToPhones,     // () => setViewMode('phones')
  messageText,
  setMessageText,
  selectedFile,
  filePreview,
  onFileSelect,
  onRemoveFile,
  onSendMessage,
  fileInputRef,
  sendingMessage,
  setPersonToUnblock,
  setShowUnblockDialog,
  setChatToDelete,
  setShowDeleteDialog,
  onOpenTemplates,
  replyingTo,
  onCancelReply,
}) => {
  const canSend = checkCanSendMessage(selectedSession, connectionType);

  // Evolution QR hattı bağlı değilse mesaj gönderilemez
  const isPhoneDisconnected =
    connectionType === 'evolution_qr' &&
    phoneStatus?.status &&
    phoneStatus.status !== 'open' &&
    phoneStatus.status !== 'connecting' &&
    phoneStatus.status !== 'unknown';

  const handleInputKeyDown = (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    if (sendingMessage || !canSend) return;
    onSendMessage(e, replyingTo?.whatsapp_message_id || null);
  };

  const handleSubmit = (e) => {
    onSendMessage(e, replyingTo?.whatsapp_message_id || null);
  };

  const handleAutoResize = (e) => {
    const lineHeight = parseFloat(window.getComputedStyle(e.target).lineHeight) || 20;
    const maxHeight = lineHeight * 7;
    e.target.style.height = 'auto';
    const nextHeight = Math.min(e.target.scrollHeight, maxHeight);
    e.target.style.height = `${nextHeight}px`;
    e.target.style.overflowY = e.target.scrollHeight > maxHeight ? 'auto' : 'hidden';
  };

  return (
    <footer className="absolute bottom-0 left-0 right-0 px-4 py-3 pb-4 bg-transparent border-none z-10">
      {filePreview && (
        <div className="mb-2 p-2 bg-white dark:bg-d-panel rounded-lg shadow-sm">
          <div className="flex items-center gap-3">
            {filePreview.type === 'image' && (
              <img src={filePreview.url} alt="Preview" className="w-16 h-16 object-cover rounded" />
            )}
            {filePreview.type === 'video' && (
              <video src={filePreview.url} className="w-16 h-16 object-cover rounded" />
            )}
            {filePreview.type === 'audio' && (
              <audio src={filePreview.url} controls className="w-[250px] h-8" />
            )}
            {filePreview.type === 'file' && (
              <div className="flex items-center gap-2 text-gray-600 dark:text-d-muted">
                <Paperclip className="w-4 h-4" />
                <span className="text-sm">{selectedFile?.name}</span>
              </div>
            )}
            <div className="flex-1"></div>
            <button onClick={onRemoveFile} className="p-1 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full" disabled={sendingMessage}>
              <X className="w-5 h-5 text-red-500" />
            </button>
          </div>
        </div>
      )}
      {/* Yanıtlanan mesaj önizleme barı */}
      {replyingTo && (
        <div className="mb-2 px-3 py-2 bg-white dark:bg-d-panel border-l-4 border-emerald-500 rounded-lg shadow-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Reply className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {replyingTo.direction === 'out' ? 'Sizin mesajınız' : 'Yanıtlanan mesaj'}
              </p>
              <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-d-muted">
                {replyingTo.mesaj_turu === 'image'    && <Image   className="w-3 h-3 flex-shrink-0" />}
                {replyingTo.mesaj_turu === 'video'    && <Video   className="w-3 h-3 flex-shrink-0" />}
                {replyingTo.mesaj_turu === 'audio'    && <Mic     className="w-3 h-3 flex-shrink-0" />}
                {replyingTo.mesaj_turu === 'file'     && <FileText className="w-3 h-3 flex-shrink-0" />}
                {replyingTo.mesaj_turu === 'location' && <MapPin  className="w-3 h-3 flex-shrink-0 text-red-500" />}
                <span className="truncate">
                  {replyingTo.mesaj_turu === 'image'    ? 'Fotoğraf'
                   : replyingTo.mesaj_turu === 'video'    ? 'Video'
                   : replyingTo.mesaj_turu === 'audio'    ? 'Ses kaydı'
                   : replyingTo.mesaj_turu === 'file'     ? 'Dosya'
                   : replyingTo.mesaj_turu === 'location' ? 'Konum'
                   : (replyingTo.mesaj || '[Mesaj]')}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onCancelReply}
            className="flex-shrink-0 p-1 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full"
            title="Yanıtlama iptal"
          >
            <X className="w-4 h-4 text-gray-400 hover:text-red-500" />
          </button>
        </div>
      )}
      {isPhoneDisconnected && (
        <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 rounded-lg">
          <div className="flex items-center gap-3">
            <WifiOff className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                {phoneStatus.phoneName ? `"${phoneStatus.phoneName}" hattı bağlı değil` : 'Hat bağlı değil'}
              </p>
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                {phoneStatus.reason === '401' ? 'Cihaz kaldırıldı' :
                 phoneStatus.reason === '408' ? 'Zaman aşımı' :
                 phoneStatus.reason === '503' ? 'Sunucu hatası' :
                 phoneStatus.status === 'refused' ? 'QR süresi doldu' :
                 'Bağlantı kesildi'} — mesaj göndermek için hattı yeniden bağlayın.
              </p>
            </div>
            {onGoToPhones && (
              <button
                type="button"
                onClick={onGoToPhones}
                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium rounded-lg transition-colors"
              >
                WhatsApp Hatları →
              </button>
            )}
          </div>
        </div>
      )}

      {selectedSession?.is_blocked && !isPhoneDisconnected && (
        <div className="p-4 bg-gray-100 dark:bg-d-active border border-gray-300 dark:border-d-border rounded-lg text-center">
          <p className="text-gray-700 dark:text-d-text text-sm font-medium mb-2">🚫 Bu kişi engellenmiştir</p>
          <p className="text-gray-600 dark:text-d-muted text-xs mb-4">Bu kişi size mesaj gönderemeyecek ve siz de bu kişiye mesaj gönderemezsiniz.</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => {
                setPersonToUnblock(selectedSession);
                setShowUnblockDialog(true);
              }}
              className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium transition-colors"
            >
              Engeli Kaldır
            </button>
            <button
              onClick={() => {
                setChatToDelete(selectedSession);
                setShowDeleteDialog(true);
              }}
              className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium transition-colors"
            >
              Sohbeti Sil
            </button>
          </div>
        </div>
      )}

      {!selectedSession?.is_blocked && !isPhoneDisconnected && (
        <form onSubmit={handleSubmit}>
          <div className={`flex gap-2 bg-white/90 dark:bg-[#1f2c33]/90 backdrop-blur-xl border-none rounded-3xl px-2 py-1.5 ${(!canSend && connectionType !== 'evolution_qr') ? 'items-center' : 'items-end'}`} style={{ boxShadow: '0 2px 12px rgba(0,0,0,0.15)' }}>
            {!canSend && connectionType !== 'evolution_qr' && (
              <>
                <span className="flex-1 pl-2 text-sm text-gray-400 dark:text-[#8a9399] italic select-none truncate">
                  ⚠️ {!selectedSession.last_message_at
                    ? 'Karşı taraf henüz size mesaj göndermedi.'
                    : 'Karşı taraf son 24 saatte mesaj göndermedi.'}
                </span>
                {connectionType === 'whatsapp_business' && onOpenTemplates && (
                  <button
                    type="button"
                    onClick={onOpenTemplates}
                    className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-full transition-colors"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    Template Gönder
                  </button>
                )}
              </>
            )}
            {(canSend || connectionType === 'evolution_qr') && (
            <>
            <button
              type="button"
              className="p-2.5 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
              disabled={sendingMessage || !canSend}
            >
              <Paperclip className="w-5 h-5 text-gray-600 dark:text-d-muted" />
            </button>
            {connectionType === 'whatsapp_business' && onOpenTemplates && (
              <button
                type="button"
                className="p-2.5 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
                onClick={onOpenTemplates}
                title="Template mesaj gönder"
                disabled={sendingMessage}
              >
                <LayoutTemplate className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={onFileSelect}
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx"
            />
            <div className="flex-1 bg-white/0 dark:bg-transparent rounded-2xl px-2 py-1 focus-within:ring-2 focus-within:ring-emerald-500/30 transition-all">
              <textarea
                rows={1}
                className="w-full bg-transparent border-none focus:ring-0 text-base placeholder:text-gray-500 dark:placeholder:text-[#a0a0a0] text-gray-900 dark:text-[#e9edef] p-0 focus:outline-none resize-none leading-relaxed overflow-hidden message-input-scrollbar"
                placeholder={selectedFile ? "Mesaj (opsiyonel)..." : "Mesajınızı yazın..."}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                onKeyDown={handleInputKeyDown}
                onInput={handleAutoResize}
                disabled={sendingMessage || !canSend}
              />
            </div>
            <button
              type="submit"
              className="p-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-105 active:scale-95"
              disabled={sendingMessage || (!messageText.trim() && !selectedFile) || !canSend}
            >
              {sendingMessage ? (
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
            </>
            )}
          </div>
        </form>
      )}
    </footer>
  );
};

export default MessageInput;
