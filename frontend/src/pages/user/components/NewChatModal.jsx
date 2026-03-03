import React, { useState, useEffect, useRef } from 'react';
import { X, MessageSquarePlus, Phone, User, AlertCircle } from 'lucide-react';
import api from '../../../config/api';

const NewChatModal = ({ show, onClose, onSuccess }) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const phoneInputRef = useRef(null);

  // Modal açılınca input'a odaklan ve form'u sıfırla
  useEffect(() => {
    if (show) {
      setPhoneNumber('');
      setName('');
      setError('');
      setTimeout(() => phoneInputRef.current?.focus(), 100);
    }
  }, [show]);

  const handlePhoneChange = (e) => {
    // Sadece rakam kabul et
    const val = e.target.value.replace(/\D/g, '');
    setPhoneNumber(val);
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedPhone = phoneNumber.trim();

    if (!trimmedPhone) {
      setError('Telefon numarası gerekli');
      return;
    }
    if (trimmedPhone.length < 7 || trimmedPhone.length > 15) {
      setError('Telefon numarası 7-15 rakam arasında olmalı');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await api.post('/messages/new-chat', {
        phone_number: trimmedPhone,
        name: name.trim() || undefined,
      });

      if (response.data.success) {
        onSuccess(response.data.data);
        onClose();
      } else {
        setError(response.data.error || 'Sohbet başlatılamadı');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Sohbet başlatılamadı');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
  };

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={handleKeyDown}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-sm bg-white dark:bg-d-panel rounded-2xl shadow-2xl border border-gray-200 dark:border-d-border overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-d-border bg-gray-50 dark:bg-d-header">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center">
              <MessageSquarePlus className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900 dark:text-d-text">Yeni Sohbet</h2>
              <p className="text-xs text-gray-500 dark:text-d-muted">Telefon numarası ile kişi ekle</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4 text-gray-500 dark:text-d-muted" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Telefon numarası */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-d-text mb-1.5">
              Telefon Numarası <span className="text-red-500">*</span>
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 flex items-center gap-1 text-gray-500 dark:text-d-muted pointer-events-none select-none">
                <Phone className="w-4 h-4" />
                <span className="text-sm font-medium">+</span>
              </span>
              <input
                ref={phoneInputRef}
                type="text"
                inputMode="numeric"
                placeholder="905321234567"
                value={phoneNumber}
                onChange={handlePhoneChange}
                maxLength={15}
                className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text placeholder:text-gray-400 dark:placeholder:text-d-muted focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all text-sm"
              />
            </div>
            <p className="text-xs text-gray-500 dark:text-d-muted mt-1">
              Ülke kodu dahil sadece rakam girin. Örn: 905321234567
            </p>
          </div>

          {/* İsim (opsiyonel) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-d-text mb-1.5">
              İsim <span className="text-xs text-gray-400 font-normal">(isteğe bağlı)</span>
            </label>
            <div className="relative flex items-center">
              <User className="absolute left-3 w-4 h-4 text-gray-400 dark:text-d-muted pointer-events-none" />
              <input
                type="text"
                placeholder="Ad soyad veya takma ad"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text placeholder:text-gray-400 dark:placeholder:text-d-muted focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all text-sm"
              />
            </div>
          </div>

          {/* Hata mesajı */}
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            </div>
          )}

          {/* Butonlar */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-gray-300 dark:border-d-border text-sm font-medium text-gray-700 dark:text-d-text hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={loading || !phoneNumber.trim()}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <MessageSquarePlus className="w-4 h-4" />
              )}
              {loading ? 'Ekleniyor...' : 'Sohbete Başla'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default NewChatModal;
