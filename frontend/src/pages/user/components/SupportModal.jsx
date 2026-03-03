import React, { useState } from 'react';
import { X, Send, Phone } from 'lucide-react';
import api from '../../../config/api';

const SupportModal = ({ show, onClose, user }) => {
  const [formData, setFormData] = useState({
    problem: '',
    isUrgent: false,
  });
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.problem.trim()) {
      setError('Lütfen sorununuzu açıklayın');
      return;
    }

    setSending(true);
    setError('');

    try {
      const response = await api.post('/support/request', {
        problem: formData.problem,
        isUrgent: formData.isUrgent,
      });

      if (response.data.success) {
        setSuccess(true);
        setFormData({ problem: '', isUrgent: false });
        setTimeout(() => {
          setSuccess(false);
          onClose();
        }, 2000);
      } else {
        throw new Error('Gönderim başarısız');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Talep gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSending(false);
    }
  };

  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-d-panel rounded-lg shadow-xl max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-d-border flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-d-text">Destek Talebi</h3>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5 text-gray-600 dark:text-d-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {success ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-lg font-semibold text-gray-900 dark:text-d-text mb-2">Talebiniz Gönderildi!</p>
              <p className="text-sm text-gray-600 dark:text-d-muted">En kısa sürede size dönüş yapılacak.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* User Info Display */}
              <div className="p-3 bg-gray-50 dark:bg-d-search rounded-lg space-y-1 text-sm">
                <p className="text-gray-600 dark:text-d-muted"><span className="font-medium">Ad Soyad:</span> {user?.fullName}</p>
                <p className="text-gray-600 dark:text-d-muted"><span className="font-medium">Email:</span> {user?.email}</p>
                {user?.tel && <p className="text-gray-600 dark:text-d-muted"><span className="font-medium">Telefon:</span> {user?.tel}</p>}
              </div>

              {/* Problem Description */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-d-text mb-2">
                  Yaşadığınız Sorunu Açıklayın
                </label>
                <textarea
                  value={formData.problem}
                  onChange={(e) => setFormData({ ...formData, problem: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 dark:border-d-border rounded-lg bg-white dark:bg-d-panel text-gray-900 dark:text-d-text placeholder:text-gray-500 dark:placeholder:text-d-muted focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all resize-none"
                  rows="5"
                  placeholder="Sorununuzu detaylı bir şekilde açıklayın..."
                  disabled={sending}
                />
              </div>

              {/* Urgent Checkbox */}
              <label className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/20 rounded-lg cursor-pointer hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors">
                <input
                  type="checkbox"
                  checked={formData.isUrgent}
                  onChange={(e) => setFormData({ ...formData, isUrgent: e.target.checked })}
                  className="w-5 h-5 text-red-600 rounded focus:ring-red-500"
                  disabled={sending}
                />
                <div className="flex-1">
                  <p className="font-medium text-red-900 dark:text-red-400">🚨 Acil Durum</p>
                  <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">
                    Kritik bir sorunsa işaretleyin, hemen aranacaksınız
                  </p>
                </div>
              </label>

              {/* Phone Info */}
              {formData.isUrgent && (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg flex items-center gap-3">
                  <Phone className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="text-sm font-medium text-emerald-900 dark:text-emerald-400">
                      Acil durumda arayabilirsiniz:
                    </p>
                    <a 
                      href="tel:05000000000" 
                      className="text-lg font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      0500 000 00 00
                    </a>
                  </div>
                </div>
              )}

              {/* Error Message */}
              {error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                  <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={sending || !formData.problem.trim()}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {sending ? (
                  <>
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                    Gönderiliyor...
                  </>
                ) : (
                  <>
                    <Send className="w-5 h-5" />
                    Talep Gönder
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportModal;
