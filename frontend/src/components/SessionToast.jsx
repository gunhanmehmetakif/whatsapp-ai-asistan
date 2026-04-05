import { useEffect, useState } from 'react';

/**
 * Session-expired toast — AuthContext'teki clearSession öncesi 1.5 sn gösterilir.
 * Kullanıcı apansız login sayfasında bulmaz kendini; ne olduğunu anlayacak kadar
 * süre görür, sonra yönlendirilir.
 */
const SessionToast = ({ message, onClose }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Fade-in
    const showTimer = setTimeout(() => setVisible(true), 10);
    // Fade-out + unmount
    const hideTimer = setTimeout(() => {
      setVisible(false);
      setTimeout(onClose, 300); // fade-out animation bitsin
    }, 1500);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [onClose]);

  return (
    <div
      className={`fixed top-6 left-1/2 -translate-x-1/2 z-[9999] transition-all duration-300 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4'
      }`}
      role="alert"
      aria-live="assertive"
    >
      <div className="bg-red-600 text-white px-6 py-3 rounded-lg shadow-2xl flex items-center gap-3 min-w-[320px]">
        <svg
          className="w-5 h-5 flex-shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <span className="text-sm font-medium">{message}</span>
      </div>
    </div>
  );
};

export default SessionToast;
