export const groupMessagesByDate = (messages) => {
  const groups = [];
  let currentDate = null;
  messages.forEach((msg) => {
    // Tarih kontrolü
    if (!msg.zaman) return;
    
    const msgDate = new Date(msg.zaman);
    
    // Geçersiz tarih kontrolü
    if (isNaN(msgDate.getTime())) return;
    
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    let dateLabel;
    if (msgDate.toDateString() === today.toDateString()) {
      dateLabel = 'Bugün';
    } else if (msgDate.toDateString() === yesterday.toDateString()) {
      dateLabel = 'Dün';
    } else {
      dateLabel = msgDate.toLocaleDateString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: msgDate.getFullYear() !== today.getFullYear() ? 'numeric' : undefined
      });
    }
    if (dateLabel !== currentDate) {
      groups.push({ type: 'date', label: dateLabel });
      currentDate = dateLabel;
    }
    groups.push({ type: 'message', data: msg });
  });
  return groups;
};

export const formatMessageTime = (timestamp) => {
  if (!timestamp) return '';
  const now = new Date();
  const messageDate = new Date(timestamp);
  const diffMs = now - messageDate;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    return messageDate.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  } else if (diffDays <= 6) {
    return messageDate.toLocaleDateString('tr-TR', { weekday: 'long' });
  } else {
    return messageDate.toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }
};

export const checkCanSendMessage = (selectedSession, connectionType) => {
  // Evolution QR kullanıcıları için 24 saat kuralı yok
  if (connectionType === 'evolution_qr') return true;
  if (!selectedSession?.last_message_at) return false;
  const lastMessageTime = new Date(selectedSession.last_message_at);
  const now = new Date();
  const diffHours = (now - lastMessageTime) / (1000 * 60 * 60);
  return diffHours <= 24;
};

// Readable label for a contact without a saved name: "905551234567@s.whatsapp.net" -> "+90 555 123 45 67"
export const formatContact = (sessionId) => {
  if (!sessionId || sessionId.endsWith('@g.us')) return sessionId || '';
  const d = sessionId.replace(/@.*$/, '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('90')) return `+90 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  return d ? `+${d}` : sessionId;
};
