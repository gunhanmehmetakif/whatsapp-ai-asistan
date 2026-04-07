import React, { useState, useEffect, useRef } from 'react';
import { X, MessageSquarePlus, User, AlertCircle, ChevronDown } from 'lucide-react';
import api from '../../../config/api';

// En yaygın 30 ülke — ihtiyaç halinde genişletilebilir
// localMin/localMax: yerel numara (ülke kodu olmadan) basamak sayısı
const COUNTRIES = [
  { code: 'TR', name: 'Türkiye',              dial: '90',  flag: '🇹🇷', placeholder: '532 123 45 67', localMin: 10, localMax: 10 },
  { code: 'DE', name: 'Almanya',              dial: '49',  flag: '🇩🇪', placeholder: '151 234 56789', localMin: 10, localMax: 11 },
  { code: 'US', name: 'ABD',                  dial: '1',   flag: '🇺🇸', placeholder: '212 345 6789',  localMin: 10, localMax: 10 },
  { code: 'GB', name: 'İngiltere',            dial: '44',  flag: '🇬🇧', placeholder: '7911 123456',   localMin: 10, localMax: 10 },
  { code: 'FR', name: 'Fransa',               dial: '33',  flag: '🇫🇷', placeholder: '6 12 34 56 78', localMin: 9,  localMax: 9  },
  { code: 'IT', name: 'İtalya',               dial: '39',  flag: '🇮🇹', placeholder: '312 345 6789',  localMin: 9,  localMax: 10 },
  { code: 'NL', name: 'Hollanda',             dial: '31',  flag: '🇳🇱', placeholder: '6 12345678',    localMin: 9,  localMax: 9  },
  { code: 'BE', name: 'Belçika',              dial: '32',  flag: '🇧🇪', placeholder: '470 12 34 56',  localMin: 8,  localMax: 9  },
  { code: 'AT', name: 'Avusturya',            dial: '43',  flag: '🇦🇹', placeholder: '664 123456',    localMin: 10, localMax: 11 },
  { code: 'CH', name: 'İsviçre',              dial: '41',  flag: '🇨🇭', placeholder: '78 123 45 67',  localMin: 9,  localMax: 9  },
  { code: 'ES', name: 'İspanya',              dial: '34',  flag: '🇪🇸', placeholder: '612 345 678',   localMin: 9,  localMax: 9  },
  { code: 'PT', name: 'Portekiz',             dial: '351', flag: '🇵🇹', placeholder: '912 345 678',   localMin: 9,  localMax: 9  },
  { code: 'PL', name: 'Polonya',              dial: '48',  flag: '🇵🇱', placeholder: '512 345 678',   localMin: 9,  localMax: 9  },
  { code: 'RU', name: 'Rusya',                dial: '7',   flag: '🇷🇺', placeholder: '912 345-67-89', localMin: 10, localMax: 10 },
  { code: 'UA', name: 'Ukrayna',              dial: '380', flag: '🇺🇦', placeholder: '50 123 4567',   localMin: 9,  localMax: 9  },
  { code: 'AZ', name: 'Azerbaycan',           dial: '994', flag: '🇦🇿', placeholder: '50 123 45 67',  localMin: 9,  localMax: 9  },
  { code: 'SA', name: 'Suudi Arabistan',      dial: '966', flag: '🇸🇦', placeholder: '50 123 4567',   localMin: 9,  localMax: 9  },
  { code: 'AE', name: 'Birleşik Arap Emir.', dial: '971', flag: '🇦🇪', placeholder: '50 123 4567',   localMin: 9,  localMax: 9  },
  { code: 'KW', name: 'Kuveyt',               dial: '965', flag: '🇰🇼', placeholder: '5012 3456',     localMin: 8,  localMax: 8  },
  { code: 'QA', name: 'Katar',                dial: '974', flag: '🇶🇦', placeholder: '5012 3456',     localMin: 8,  localMax: 8  },
  { code: 'BH', name: 'Bahreyn',              dial: '973', flag: '🇧🇭', placeholder: '3612 3456',     localMin: 8,  localMax: 8  },
  { code: 'OM', name: 'Umman',                dial: '968', flag: '🇴🇲', placeholder: '9212 3456',     localMin: 8,  localMax: 8  },
  { code: 'IQ', name: 'Irak',                 dial: '964', flag: '🇮🇶', placeholder: '791 234 5678',  localMin: 10, localMax: 10 },
  { code: 'EG', name: 'Mısır',                dial: '20',  flag: '🇪🇬', placeholder: '10 1234 5678',  localMin: 10, localMax: 10 },
  { code: 'LB', name: 'Lübnan',               dial: '961', flag: '🇱🇧', placeholder: '71 123 456',    localMin: 7,  localMax: 8  },
  { code: 'JO', name: 'Ürdün',                dial: '962', flag: '🇯🇴', placeholder: '7 9012 3456',   localMin: 9,  localMax: 9  },
  { code: 'MA', name: 'Fas',                  dial: '212', flag: '🇲🇦', placeholder: '6 12 34 56 78', localMin: 9,  localMax: 9  },
  { code: 'SY', name: 'Suriye',               dial: '963', flag: '🇸🇾', placeholder: '944 567 890',   localMin: 9,  localMax: 9  },
  { code: 'CA', name: 'Kanada',               dial: '1',   flag: '🇨🇦', placeholder: '416 123 4567',  localMin: 10, localMax: 10 },
  { code: 'AU', name: 'Avustralya',           dial: '61',  flag: '🇦🇺', placeholder: '412 345 678',   localMin: 9,  localMax: 9  },
];

const LS_KEY = 'newchat_last_country';

const getInitialCountry = () => {
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
      const found = COUNTRIES.find(c => c.code === saved);
      if (found) return found;
    }
  } catch {}
  return COUNTRIES[0]; // TR
};

const NewChatModal = ({ show, onClose, onSuccess, phoneNumbers = [] }) => {
  const [selectedCountry, setSelectedCountry] = useState(getInitialCountry);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [name, setName] = useState('');
  const [selectedPhoneNumberId, setSelectedPhoneNumberId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const phoneInputRef = useRef(null);
  const dropdownRef = useRef(null);

  // Modal açılınca input'a odaklan, numara/hata sıfırla (ülke kalsın)
  useEffect(() => {
    if (show) {
      setPhoneNumber('');
      setName('');
      setError('');
      setDropdownOpen(false);
      setSearch('');
      // İlk aktif hat'ı seç
      if (phoneNumbers.length > 0 && !selectedPhoneNumberId) {
        setSelectedPhoneNumberId(phoneNumbers[0].id);
      }
      setTimeout(() => phoneInputRef.current?.focus(), 100);
    }
  }, [show]);

  // Dropdown dışına tıklanınca kapat
  useEffect(() => {
    if (!dropdownOpen) return;
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  const handleCountrySelect = (country) => {
    setSelectedCountry(country);
    try { localStorage.setItem(LS_KEY, country.code); } catch {}
    setDropdownOpen(false);
    setSearch('');
    setError('');
    setTimeout(() => phoneInputRef.current?.focus(), 50);
  };

  const handlePhoneChange = (e) => {
    // Sadece rakam
    let val = e.target.value.replace(/\D/g, '');
    // Başındaki 0'ları sil
    if (val.startsWith('0')) val = val.replace(/^0+/, '');
    // Seçili ülkenin dial koduyla başlıyorsa otomatik kırp ve uyar
    if (val.startsWith(selectedCountry.dial)) {
      val = val.slice(selectedCountry.dial.length);
      setError(`Ülke kodunu (+${selectedCountry.dial}) tekrar girmeyin — zaten seçili. Yerel numarayı girin.`);
    } else {
      if (error) setError('');
    }
    setPhoneNumber(val);
  };

  const filteredCountries = search
    ? COUNTRIES.filter(c =>
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.dial.includes(search.replace('+', ''))
      )
    : COUNTRIES;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const local = phoneNumber.trim();

    if (!local) {
      setError('Telefon numarası gerekli');
      return;
    }
    const { localMin, localMax, name: countryName } = selectedCountry;
    if (local.length < localMin || local.length > localMax) {
      const range = localMin === localMax
        ? `${localMin} rakam`
        : `${localMin}–${localMax} rakam`;
      setError(`${countryName} numaraları ${range} olmalı (girilen: ${local.length} rakam)`);
      return;
    }

    // E.164 birleştir: ülke kodu + yerel numara
    const fullNumber = selectedCountry.dial + local;

    setLoading(true);
    setError('');

    try {
      const response = await api.post('/messages/new-chat', {
        phone_number: fullNumber,
        phone_number_id: selectedPhoneNumberId,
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
    if (e.key === 'Escape') {
      if (dropdownOpen) { setDropdownOpen(false); setSearch(''); }
      else onClose();
    }
  };

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={handleKeyDown}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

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
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors">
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
            <div className="flex gap-2">
              {/* Ülke seçici */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => { setDropdownOpen(o => !o); setSearch(''); }}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-300 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text hover:bg-gray-100 dark:hover:bg-white/10 transition-all text-sm whitespace-nowrap"
                >
                  <span className="text-base">{selectedCountry.flag}</span>
                  <span className="font-mono text-xs text-gray-600 dark:text-d-muted">+{selectedCountry.dial}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Dropdown */}
                {dropdownOpen && (
                  <div className="absolute left-0 top-full mt-1 w-64 bg-white dark:bg-d-panel border border-gray-200 dark:border-d-border rounded-xl shadow-xl z-50 overflow-hidden">
                    {/* Arama */}
                    <div className="p-2 border-b border-gray-100 dark:border-d-border">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Ülke ara..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>
                    {/* Liste */}
                    <ul className="max-h-52 overflow-y-auto">
                      {filteredCountries.length === 0 && (
                        <li className="px-4 py-3 text-sm text-gray-400 dark:text-d-muted">Ülke bulunamadı</li>
                      )}
                      {filteredCountries.map(c => (
                        <li key={c.code}>
                          <button
                            type="button"
                            onClick={() => handleCountrySelect(c)}
                            className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 dark:hover:bg-white/5 transition-colors text-left ${
                              selectedCountry.code === c.code ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400' : 'text-gray-800 dark:text-d-text'
                            }`}
                          >
                            <span className="text-base">{c.flag}</span>
                            <span className="flex-1 truncate">{c.name}</span>
                            <span className="font-mono text-xs text-gray-400 dark:text-d-muted">+{c.dial}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Numara input */}
              <input
                ref={phoneInputRef}
                type="text"
                inputMode="numeric"
                placeholder={selectedCountry.placeholder}
                value={phoneNumber}
                onChange={handlePhoneChange}
                maxLength={selectedCountry.localMax}
                className="flex-1 min-w-0 px-4 py-2.5 rounded-xl border border-gray-300 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text placeholder:text-gray-400 dark:placeholder:text-d-muted focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all text-sm"
              />
            </div>
            <p className="text-xs text-gray-500 dark:text-d-muted mt-1.5">
              Ülke kodunu seç, ardından yerel numarayı gir (başına 0 ekleme)
            </p>
          </div>

          {/* Hat seçici (birden fazla hat varsa) */}
          {phoneNumbers.length > 1 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-d-text mb-1.5">
                Hat
              </label>
              <select
                value={selectedPhoneNumberId || ''}
                onChange={(e) => setSelectedPhoneNumberId(parseInt(e.target.value, 10))}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-d-border bg-gray-50 dark:bg-d-search text-gray-900 dark:text-d-text focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all text-sm"
              >
                {phoneNumbers.map(pn => (
                  <option key={pn.id} value={pn.id}>{pn.name}{pn.phone ? ` (${pn.phone})` : ''}</option>
                ))}
              </select>
            </div>
          )}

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
