const ToastNotification = ({ toast }) => {
  if (!toast) return null;

  return (
    <div className="fixed top-4 right-4 z-[10001] animate-slide-in-right">
      <div className={`px-6 py-3 rounded-lg shadow-2xl flex items-center gap-3 ${
        toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
      }`}>
        <span className="text-lg">{toast.type === 'success' ? '✓' : '✕'}</span>
        <span className="font-medium">{toast.message}</span>
      </div>
    </div>
  );
};

export default ToastNotification;
