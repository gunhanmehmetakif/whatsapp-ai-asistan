import { useState, useEffect } from 'react';
import api from '../../../config/api';

/**
 * useAppSettings Hook
 * 
 * Kullanıcı ayarlarını yönetir:
 * - Database (ana kaynak): TÜM ayarlar burada tutulur
 * - LocalStorage (cache): Hızlı erişim ve login öncesi tema desteği
 * 
 * Akış:
 * 1. LocalStorage'dan oku (login öncesi hızlı tema uygulaması)
 * 2. Login olduysa Database'den çek → LocalStorage'a kaydet
 * 3. Değişiklik olunca → Database + LocalStorage güncelle
 * 
 * Öncelik: Database > LocalStorage > Default
 */

const DEFAULT_SETTINGS = {
  // Görünüm
  theme: 'light', // light, dark, system
  fontSize: 100, // 70-150
  
  // Dil
  language: 'tr', // tr, en, de
  
  // Ses
  soundEnabled: true,
  soundVolume: 70, // 0-100
  
  // Bildirimler
  notificationsEnabled: true,
  desktopNotifications: true,
  emailNotifications: false,
  
  // Mesajlaşma
  enterToSend: true,
  muteArchivedChats: true,
};

const LOCALSTORAGE_KEY = 'kodbox_settings';

// Module-level cache: sayfa geçişlerinde gereksiz API çağrılarını engeller
let settingsCache = null;

export const useAppSettings = (user) => {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // LocalStorage'dan ayarları yükle (cache)
  const loadLocalSettings = () => {
    try {
      const stored = localStorage.getItem(LOCALSTORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (err) {
      console.error('LocalStorage okuma hatası:', err);
    }
    return null;
  };

  // LocalStorage'a kaydet (cache)
  const saveLocalSettings = (newSettings) => {
    try {
      localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(newSettings));
    } catch (err) {
      console.error('LocalStorage kayıt hatası:', err);
    }
  };

  // Backend'den ayarları yükle
  const loadDatabaseSettings = async () => {
    if (!user) return null;
    
    try {
      const response = await api.get('/preferences');
      if (response.data.success) {
        const prefs = response.data.preferences;
        return {
          theme: prefs.theme,
          fontSize: prefs.font_size,
          language: prefs.language,
          soundEnabled: prefs.sound_enabled,
          soundVolume: prefs.sound_volume,
          notificationsEnabled: prefs.notifications_enabled,
          desktopNotifications: prefs.desktop_notifications,
          emailNotifications: prefs.email_notifications,
          enterToSend: prefs.enter_to_send,
          muteArchivedChats: prefs.mute_archived_chats,
        };
      }
    } catch (err) {
      console.error('Backend ayarları yükleme hatası:', err);
    }
    return null;
  };

  // Backend'e kaydet
  const saveDatabaseSettings = async (newSettings) => {
    if (!user) return;
    
    try {
      await api.put('/preferences', {
        theme: newSettings.theme,
        font_size: newSettings.fontSize,
        language: newSettings.language,
        sound_enabled: newSettings.soundEnabled,
        sound_volume: newSettings.soundVolume,
        notifications_enabled: newSettings.notificationsEnabled,
        desktop_notifications: newSettings.desktopNotifications,
        email_notifications: newSettings.emailNotifications,
        enter_to_send: newSettings.enterToSend,
        mute_archived_chats: newSettings.muteArchivedChats,
      });
      // LocalStorage + module cache güncelle
      saveLocalSettings(newSettings);
      settingsCache = newSettings;
    } catch (err) {
      console.error('Backend ayarları kayıt hatası:', err);
      throw err;
    }
  };

  // Temayı uygula
  const applyTheme = (theme) => {
    const html = document.documentElement;
    
    if (theme === 'dark') {
      html.classList.add('dark');
    } else if (theme === 'light') {
      html.classList.remove('dark');
    } else if (theme === 'system') {
      // Sistem tercihini kontrol et
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        html.classList.add('dark');
      } else {
        html.classList.remove('dark');
      }
    }
  };

  // Yazı boyutunu uygula
  const applyFontSize = (fontSize) => {
    document.documentElement.style.fontSize = `${fontSize}%`;
  };

  // İlk yükleme
  useEffect(() => {
    const initSettings = async () => {
      setLoading(true);
      
      // 1. LocalStorage'dan yükle (cache, login öncesi bile çalışır)
      const localSettings = loadLocalSettings();
      
      // 2. Geçici ayarlarla temayı hemen uygula (login ekranı için)
      if (localSettings) {
        applyTheme(localSettings.theme || DEFAULT_SETTINGS.theme);
        applyFontSize(localSettings.fontSize || DEFAULT_SETTINGS.fontSize);
      } else {
        applyTheme(DEFAULT_SETTINGS.theme);
        applyFontSize(DEFAULT_SETTINGS.fontSize);
      }
      
      // 3. Kullanıcı login olduysa backend'den yükle
      let finalSettings = { ...DEFAULT_SETTINGS };
      
      if (user) {
        // Module-level cache varsa API'ye gitme
        if (settingsCache) {
          finalSettings = settingsCache;
        } else {
          const dbSettings = await loadDatabaseSettings();
          if (dbSettings) {
            finalSettings = { ...DEFAULT_SETTINGS, ...dbSettings };
            saveLocalSettings(finalSettings);
          } else if (localSettings) {
            finalSettings = { ...DEFAULT_SETTINGS, ...localSettings };
          }
        }
        settingsCache = finalSettings;
        applyTheme(finalSettings.theme);
        applyFontSize(finalSettings.fontSize);
      } else if (localSettings) {
        // Login olmamış, LocalStorage varsa kullan
        finalSettings = { ...DEFAULT_SETTINGS, ...localSettings };
      }
      
      setSettings(finalSettings);
      setLoading(false);
    };

    initSettings();
  }, [user]);

  // Sistem tema değişikliklerini dinle
  useEffect(() => {
    if (settings.theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleChange = () => applyTheme('system');
      
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, [settings.theme]);

  // Tema değiştir
  const setTheme = async (theme) => {
    try {
      const newSettings = { ...settings, theme };
      setSettings(newSettings);
      applyTheme(theme);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Tema değiştirilirken hata oluştu');
      return false;
    }
  };

  // Yazı boyutu değiştir
  const setFontSize = async (fontSize) => {
    try {
      const newSettings = { ...settings, fontSize };
      setSettings(newSettings);
      applyFontSize(fontSize);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Yazı boyutu değiştirilirken hata oluştu');
      return false;
    }
  };

  // Ses ayarını değiştir
  const setSoundEnabled = async (enabled) => {
    try {
      const newSettings = { ...settings, soundEnabled: enabled };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Ses ayarı değiştirilirken hata oluştu');
      return false;
    }
  };

  // Ses seviyesi değiştir
  const setSoundVolume = async (volume) => {
    try {
      const newSettings = { ...settings, soundVolume: volume };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Ses seviyesi değiştirilirken hata oluştu');
      return false;
    }
  };

  // Dil değiştir
  const setLanguage = async (language) => {
    try {
      const newSettings = { ...settings, language };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Dil değiştirilirken hata oluştu');
      return false;
    }
  };

  // Bildirimler açık/kapalı
  const setNotificationsEnabled = async (enabled) => {
    try{
      const newSettings = { ...settings, notificationsEnabled: enabled };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Bildirim ayarı değiştirilirken hata oluştu');
      return false;
    }
  };

  // Desktop bildirimler
  const setDesktopNotifications = async (enabled) => {
    try {
      const newSettings = { ...settings, desktopNotifications: enabled };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Desktop bildirim ayarı değiştirilirken hata oluştu');
      return false;
    }
  };

  // Email bildirimler
  const setEmailNotifications = async (enabled) => {
    try {
      const newSettings = { ...settings, emailNotifications: enabled };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Email bildirim ayarı değiştirilirken hata oluştu');
      return false;
    }
  };

  // Enter davranışını değiştir
  const setEnterToSend = async (enterToSend) => {
    try {
      const newSettings = { ...settings, enterToSend };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Ayar kaydedilirken hata oluştu');
      return false;
    }
  };

  // Arşiv sessiz modunu değiştir
  const setMuteArchivedChats = async (muteArchivedChats) => {
    try {
      const newSettings = { ...settings, muteArchivedChats };
      setSettings(newSettings);
      if (user) {
        await saveDatabaseSettings(newSettings);
      } else {
        saveLocalSettings(newSettings);
      }
      return true;
    } catch (err) {
      setError('Ayar kaydedilirken hata oluştu');
      return false;
    }
  };

  // Tüm ayarları sıfırla
  const resetSettings = async () => {
    try {
      // Database sıfırla (kullanıcı varsa)
      if (user) {
        await api.post('/preferences/reset');
      }
      
      // LocalStorage + module cache temizle
      localStorage.removeItem(LOCALSTORAGE_KEY);
      settingsCache = null;
      
      // Default ayarları uygula
      setSettings(DEFAULT_SETTINGS);
      applyTheme(DEFAULT_SETTINGS.theme);
      applyFontSize(DEFAULT_SETTINGS.fontSize);
      
      // LocalStorage'a varsayılanları kaydet
      saveLocalSettings(DEFAULT_SETTINGS);
      
      return true;
    } catch (err) {
      setError('Ayarlar sıfırlanırken hata oluştu');
      return false;
    }
  };

  return {
    settings,
    loading,
    error,
    
    // Setters
    setTheme,
    setFontSize,
    setSoundEnabled,
    setSoundVolume,
    setLanguage,
    setNotificationsEnabled,
    setDesktopNotifications,
    setEmailNotifications,
    setEnterToSend,
    setMuteArchivedChats,
    resetSettings,
  };
};

export default useAppSettings;
