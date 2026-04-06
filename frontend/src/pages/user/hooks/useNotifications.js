import { useEffect, useRef } from 'react';

let permissionRequested = false;

export const useNotifications = () => {
  const notificationAudioRef = useRef(null);

  useEffect(() => {
    if (!permissionRequested && 'Notification' in window && Notification.permission === 'default') {
      permissionRequested = true;
      Notification.requestPermission();
    }
  }, []);

  const playNotificationSound = (volume = 70) => {
    try {
      if (notificationAudioRef.current) {
        notificationAudioRef.current.volume = volume / 100;
        notificationAudioRef.current.play().catch(() => {
          // Fallback to Web Audio API if audio file fails
          const audioContext = new (window.AudioContext || window.webkitAudioContext)();
          const oscillator = audioContext.createOscillator();
          const gainNode = audioContext.createGain();

          oscillator.connect(gainNode);
          gainNode.connect(audioContext.destination);

          oscillator.frequency.value = 800;
          oscillator.type = 'sine';

          const adjustedVolume = (volume / 100) * 0.3; // Scale volume to reasonable level
          gainNode.gain.setValueAtTime(adjustedVolume, audioContext.currentTime);
          gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

          oscillator.start(audioContext.currentTime);
          oscillator.stop(audioContext.currentTime + 0.5);
        });
      }
    } catch (err) {
      console.log('Audio play error:', err);
    }
  };

  const showDesktopNotification = (title, body, icon) => {
    if (!('Notification' in window)) return;

    if (Notification.permission === 'granted') {
      try {
        const uniqueTag = `chat-message-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        
        const notification = new Notification(title, {
          body,
          icon: icon || '/favicon-48x48.png',
          badge: '/favicon-48x48.png',
          tag: uniqueTag,
          requireInteraction: !document.hidden,
          silent: false,
          renotify: true,
        });

        notification.onclick = () => {
          window.focus();
          notification.close();
        };

        const timeoutDuration = document.hidden ? 10000 : 5000;
        setTimeout(() => {
          try { notification.close(); } catch (e) {}
        }, timeoutDuration);
      } catch (error) {
        console.error('Failed to create desktop notification:', error);
      }
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          showDesktopNotification(title, body, icon);
        }
      });
    }
  };

  return { notificationAudioRef, playNotificationSound, showDesktopNotification };
};
