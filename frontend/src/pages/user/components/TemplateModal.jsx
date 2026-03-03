import { useState, useEffect } from 'react';
import { X, ChevronLeft, Send, Loader2, FileText } from 'lucide-react';
import api from '../../../config/api';

// body_text içindeki {{1}}, {{2}} gibi değişkenleri çıkar
const extractVariables = (bodyText) => {
  if (!bodyText) return [];
  const matches = bodyText.match(/\{\{(\d+)\}\}/g) || [];
  const unique = [...new Set(matches.map(m => parseInt(m.replace(/\D/g, ''))))];
  return unique.sort((a, b) => a - b);
};

// Değişkenleri doldurulmuş preview göster (bracket'lı — görsel)
const renderPreview = (bodyText, variables) => {
  if (!bodyText) return '';
  let result = bodyText;
  variables.forEach((val, i) => {
    result = result.replace(`{{${i + 1}}}`, val ? `[${val}]` : `{{${i + 1}}}`);
  });
  return result;
};

// Gönderilecek temiz metin (bracket'sız)
const renderFinal = (bodyText, variables) => {
  if (!bodyText) return '';
  let result = bodyText;
  variables.forEach((val, i) => {
    result = result.replace(`{{${i + 1}}}`, val || '');
  });
  return result;
};

const TemplateModal = ({ show, onClose, onSend, sessionName }) => {
  const [view, setView] = useState('list'); // 'list' | 'detail'
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [variables, setVariables] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (show) {
      setView('list');
      setSelectedTemplate(null);
      setVariables([]);
      setError('');
      fetchTemplates();
    }
  }, [show]);

  const fetchTemplates = async () => {
    setLoading(true);
    setError('');
    try {
      console.log('[TemplateModal] GET /messages/templates isteği atılıyor...');
      const res = await api.get('/messages/templates');
      console.log('[TemplateModal] API cevabı tam:', res.data);
      console.log('[TemplateModal] res.data.templates:', res.data.templates);
      console.log('[TemplateModal] res.data.templates uzunluğu:', res.data.templates?.length);
      setTemplates(res.data.templates || []);
    } catch (err) {
      console.error('[TemplateModal] HATA:', err);
      console.error('[TemplateModal] HTTP status:', err.response?.status);
      console.error('[TemplateModal] Sunucu cevabı:', err.response?.data);
      setError(err.response?.data?.error || 'Template listesi alınamadı');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTemplate = (template) => {
    const varCount = extractVariables(template.body_text);
    setSelectedTemplate(template);
    setVariables(new Array(varCount.length).fill(''));
    setView('detail');
  };

  const handleSend = async () => {
    setSending(true);
    try {
      await onSend({
        template_name: selectedTemplate.name,
        template_language: selectedTemplate.language,
        template_variables: variables,
        rendered_text: renderFinal(selectedTemplate.body_text, variables),
      });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Gönderilemedi');
    } finally {
      setSending(false);
    }
  };

  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[10000]">
      <div className="bg-white dark:bg-d-header rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg mx-0 sm:mx-4 overflow-hidden flex flex-col max-h-[85vh]">

        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 dark:border-d-border flex-shrink-0">
          {view === 'detail' && (
            <button
              onClick={() => setView('list')}
              className="p-1.5 hover:bg-gray-100 dark:hover:bg-d-active rounded-full transition-colors"
            >
              <ChevronLeft className="w-5 h-5 text-gray-600 dark:text-d-muted" />
            </button>
          )}
          <div className="flex-1">
            <h2 className="text-base font-semibold text-gray-900 dark:text-d-text">
              {view === 'list' ? 'Template Seç' : selectedTemplate?.name?.replace(/_/g, ' ')}
            </h2>
            {sessionName && (
              <p className="text-xs text-gray-500 dark:text-d-muted mt-0.5">→ {sessionName}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-d-active rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-gray-600 dark:text-d-muted" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1">
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
              <p className="text-sm text-gray-500 dark:text-d-muted">Template'ler yükleniyor...</p>
            </div>
          )}

          {error && (
            <div className="m-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 rounded-lg text-sm text-red-700 dark:text-red-400">
              ❌ {error}
            </div>
          )}

          {/* Liste Görünümü */}
          {!loading && view === 'list' && (
            <div className="p-3 flex flex-col gap-2">
              {templates.length === 0 && !error && (
                <div className="text-center py-12 text-gray-500 dark:text-d-muted text-sm">
                  Onaylanmış template bulunamadı
                </div>
              )}
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleSelectTemplate(t)}
                  className="w-full text-left p-4 rounded-xl border border-gray-100 dark:border-d-border hover:bg-gray-50 dark:hover:bg-d-active transition-colors group"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center flex-shrink-0">
                      <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-gray-900 dark:text-d-text text-sm">
                          {t.name.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400">
                          {t.language}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-d-active text-gray-500 dark:text-d-muted">
                          {t.category}
                        </span>
                      </div>
                      {t.header_text && (
                        <p className="text-xs text-gray-500 dark:text-d-muted mt-1 font-medium">{t.header_text}</p>
                      )}
                      <p className="text-xs text-gray-600 dark:text-d-muted mt-1 line-clamp-2 leading-relaxed">
                        {t.body_text}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Detay Görünümü */}
          {!loading && view === 'detail' && selectedTemplate && (
            <div className="p-4 flex flex-col gap-4">
              {/* Template Önizleme */}
              <div className="bg-[#e7f8d0] dark:bg-emerald-900/20 rounded-xl p-4">
                {selectedTemplate.header_text && (
                  <p className="font-semibold text-gray-900 dark:text-d-text text-sm mb-2">
                    {selectedTemplate.header_text}
                  </p>
                )}
                <p className="text-gray-700 dark:text-d-muted text-sm leading-relaxed whitespace-pre-wrap">
                  {renderPreview(selectedTemplate.body_text, variables)}
                </p>
                {selectedTemplate.footer_text && (
                  <p className="text-gray-500 dark:text-d-muted text-xs mt-2 italic">
                    {selectedTemplate.footer_text}
                  </p>
                )}
              </div>

              {/* Değişken Alanları */}
              {extractVariables(selectedTemplate.body_text).length > 0 && (
                <div className="flex flex-col gap-3">
                  <p className="text-sm font-medium text-gray-700 dark:text-d-text">
                    Değişkenleri Doldur
                  </p>
                  {extractVariables(selectedTemplate.body_text).map((varNum, idx) => {
                    const example = selectedTemplate.body_example?.[idx];
                    return (
                      <div key={varNum}>
                        <label className="text-xs text-gray-500 dark:text-d-muted mb-1 flex items-center gap-1.5">
                          <span className="font-mono text-emerald-600 dark:text-emerald-400">{`{{${varNum}}}`}</span>
                          {example && (
                            <span className="text-gray-400 dark:text-d-muted truncate max-w-[220px]">— örn: <em>{example}</em></span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={variables[idx] || ''}
                          onChange={(e) => {
                            const newVars = [...variables];
                            newVars[idx] = e.target.value;
                            setVariables(newVars);
                          }}
                          placeholder={example ? `Örn: ${example}` : `${varNum}. değişkeni girin...`}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-d-border bg-white dark:bg-d-active text-gray-900 dark:text-d-text placeholder-gray-400 dark:placeholder-d-muted focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer - Gönder butonu */}
        {view === 'detail' && (
          <div className="px-4 py-3 border-t border-gray-100 dark:border-d-border flex-shrink-0">
            <button
              onClick={handleSend}
              disabled={sending}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-3 px-4 rounded-xl transition-colors"
            >
              {sending ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Gönderiliyor...</>
              ) : (
                <><Send className="w-4 h-4" /> Template Gönder</>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default TemplateModal;
