const ConfirmDialog = ({ show, title, description, warning, warningColor = 'red', confirmText, confirmButtonColor = 'bg-red-600 hover:bg-red-700', onConfirm, onCancel }) => {
  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000]">
      <div className="bg-white dark:bg-d-header rounded-2xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
        <div className="p-6 pb-4">
          <h3 className="text-xl font-semibold text-gray-900 dark:text-d-text">{title}</h3>
          {warning && (
            <p className={`text-${warningColor}-600 text-sm mt-3 leading-relaxed font-medium`}>
              {warning}
            </p>
          )}
          <p className="text-gray-600 dark:text-d-muted text-sm mt-2 leading-relaxed">{description}</p>
        </div>
        <div className="px-6 pb-6 flex flex-col gap-3">
          <button
            onClick={onConfirm}
            className={`w-full ${confirmButtonColor} text-white font-semibold py-3 px-4 rounded-lg transition-colors`}
          >
            {confirmText}
          </button>
          <button
            onClick={onCancel}
            className="w-full bg-gray-100 dark:bg-d-active hover:bg-gray-200 dark:hover:bg-d-hover text-gray-700 dark:text-d-text font-medium py-3 px-4 rounded-lg transition-colors"
          >
            İptal
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
