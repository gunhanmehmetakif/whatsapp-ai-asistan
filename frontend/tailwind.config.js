/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'primary': '#10b981',
        'sidebar-bg': '#f9fafb',
        'chat-bg': '#ffffff',
        'main-bg': '#f3f4f6',
        'panel-header': '#f9fafb',
        'text-main': '#111827',
        'text-muted': '#6b7280',
        'border-subtle': '#e5e7eb',
        'active-item': '#f3f4f6',
        // Dark mode colors (WhatsApp-style)
        'd-sidebar': '#161717',
        'd-panel': '#161717',
        'd-main': '#0b141a',
        'd-header': '#161717',
        'd-text': '#FAFAED',
        'd-muted': '#999999',
        'd-border': '#2a2a2a',
        'd-active': '#2a2a2a',
        'd-search': '#202020',
        'd-msg-out': '#005c4b',
        'd-msg-in': '#202020',
        'd-hover': '#2a2a2a',
      },
      fontFamily: {
        'sans': ['DM Sans', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      keyframes: {
        'slide-up': {
          '0%': { opacity: '0', transform: 'translate(-50%, 20px)' },
          '100%': { opacity: '1', transform: 'translate(-50%, 0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.92)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'slide-down': {
          '0%': { opacity: '0', transform: 'translateY(-100%)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-up': 'slide-up 0.3s ease-out',
        'scale-in': 'scale-in 0.15s ease-out',
        'slide-down': 'slide-down 0.2s ease-out',
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
    require('@tailwindcss/container-queries'),
  ],
}
