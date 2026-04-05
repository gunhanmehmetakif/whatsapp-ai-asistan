import { MessageSquare, ListOrdered } from 'lucide-react';

// Frontend modül konfigürasyonu — ID, etiket, ikon, route
// Backend'deki `modules` tablosuyla senkron kalmalı
export const MODULE_CONFIG = {
  chat: {
    id: 'chat',
    label: 'Sohbet',
    description: 'WhatsApp mesajlarınızı yönetin',
    icon: MessageSquare,
    path: '/m/chat',
    color: 'emerald',
  },
  queue: {
    id: 'queue',
    label: 'Sırapiş',
    description: 'Randevu ve sıra takibi',
    icon: ListOrdered,
    path: '/m/queue',
    color: 'blue',
  },
};

// Sıralı modül listesi (Navbar, Home vs. için)
export const MODULE_ORDER = ['chat', 'queue'];

export const getModuleConfig = (moduleId) => MODULE_CONFIG[moduleId] || null;
