import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import FirstLoginModal from '../../components/FirstLoginModal';
import api from '../../config/api';

const AdminDashboard = () => {
  const { user, logout, isFirstLogin } = useAuth();
  const [activeSection, setActiveSection] = useState('users');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ totalUsers: 0, activeUsers: 0, adminCount: 0 });
  const [showFirstLoginModal, setShowFirstLoginModal] = useState(isFirstLogin);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [resetPasswordData, setResetPasswordData] = useState(null);
  const [newUserData, setNewUserData] = useState({
    fullName: '',
    email: '',
    tel: '',
    role: 'user',
    modules: [],
    // İlk hat bilgisi
    phoneName: 'Ana Hat',
    phoneWebhook: '',
    phoneConnectionType: 'whatsapp_business',
  });
  const [editUserData, setEditUserData] = useState(null);
  const [createUserError, setCreateUserError] = useState('');
  const [editUserError, setEditUserError] = useState('');
  const [createdUserCredentials, setCreatedUserCredentials] = useState(null);
  const [regeneratedApiKey, setRegeneratedApiKey] = useState(null);

  // Phone number management states
  const [expandedUserId, setExpandedUserId] = useState(null);
  const [userPhoneNumbers, setUserPhoneNumbers] = useState([]);
  const [phoneNumbersLoading, setPhoneNumbersLoading] = useState(false);
  const [showAddPhoneModal, setShowAddPhoneModal] = useState(false);
  const [showEditPhoneModal, setShowEditPhoneModal] = useState(false);
  const [addPhoneUserId, setAddPhoneUserId] = useState(null);
  const [newPhoneData, setNewPhoneData] = useState({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
  const [editPhoneData, setEditPhoneData] = useState(null);
  const [phoneError, setPhoneError] = useState('');
  const [phoneApiKeyResult, setPhoneApiKeyResult] = useState(null);

  // Modül listesi (backend'den)
  const [availableModules, setAvailableModules] = useState([]);

  // Audit log state
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditPagination, setAuditPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [auditFilters, setAuditFilters] = useState({ user_id: '', start: '', end: '', action: '' });
  const [auditAvailableActions, setAuditAvailableActions] = useState([]);
  const [auditExporting, setAuditExporting] = useState(false);

  // Bootstrap CSS'i sadece bu component için yükle
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css';
    link.id = 'bootstrap-css';
    document.head.appendChild(link);

    return () => {
      const bootstrapLink = document.getElementById('bootstrap-css');
      if (bootstrapLink) {
        bootstrapLink.remove();
      }
    };
  }, []);

  useEffect(() => {
    loadUsers();
    loadStats();
    loadModules();
  }, []);

  const loadModules = async () => {
    try {
      const response = await api.get('/admin/modules');
      setAvailableModules(response.data);
      // Varsayılan seçili modüller (yeni kullanıcı oluşturma için)
      const defaults = response.data.filter(m => m.is_default).map(m => m.id);
      setNewUserData(prev => ({ ...prev, modules: defaults }));
    } catch (error) {
      console.error('Modules load error:', error);
    }
  };

  // Phone number management functions
  const loadPhoneNumbers = async (userId) => {
    setPhoneNumbersLoading(true);
    try {
      const response = await api.get(`/admin/users/${userId}/phone-numbers`);
      setUserPhoneNumbers(response.data);
    } catch (error) {
      console.error('Phone numbers load error:', error);
      setUserPhoneNumbers([]);
    } finally {
      setPhoneNumbersLoading(false);
    }
  };

  const togglePhoneNumbers = async (userId) => {
    if (expandedUserId === userId) {
      setExpandedUserId(null);
      setUserPhoneNumbers([]);
    } else {
      setExpandedUserId(userId);
      await loadPhoneNumbers(userId);
    }
  };

  const handleAddPhone = async (e) => {
    e.preventDefault();
    setPhoneError('');
    try {
      const response = await api.post(`/admin/users/${addPhoneUserId}/phone-numbers`, newPhoneData);
      if (response.data.apiKey) {
        setPhoneApiKeyResult({ apiKey: response.data.apiKey, phoneName: newPhoneData.name });
      }
      setShowAddPhoneModal(false);
      setNewPhoneData({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
      await loadPhoneNumbers(addPhoneUserId);
    } catch (error) {
      setPhoneError(error.response?.data?.error || 'Hat eklenemedi');
    }
  };

  const handleUpdatePhone = async (e) => {
    e.preventDefault();
    setPhoneError('');
    try {
      await api.put(`/admin/phone-numbers/${editPhoneData.id}`, {
        name: editPhoneData.name,
        webhook: editPhoneData.webhook,
        phone: editPhoneData.phone,
        connection_type: editPhoneData.connection_type,
      });
      setShowEditPhoneModal(false);
      setEditPhoneData(null);
      if (expandedUserId) await loadPhoneNumbers(expandedUserId);
    } catch (error) {
      setPhoneError(error.response?.data?.error || 'Hat güncellenemedi');
    }
  };

  const handleDeletePhone = async (phoneId) => {
    if (!confirm('Bu hattı silmek istediğinize emin misiniz?')) return;
    try {
      await api.delete(`/admin/phone-numbers/${phoneId}`);
      if (expandedUserId) await loadPhoneNumbers(expandedUserId);
    } catch (error) {
      alert(error.response?.data?.error || 'Hat silinemedi');
    }
  };

  const handleRegeneratePhoneApiKey = async (phoneId, phoneName) => {
    if (!confirm(`"${phoneName}" hattının API key'i yenilenecek. Eski key geçersiz olacak. Devam edilsin mi?`)) return;
    try {
      const response = await api.post(`/admin/phone-numbers/${phoneId}/regenerate-api-key`);
      setPhoneApiKeyResult({ apiKey: response.data.apiKey, phoneName });
      if (expandedUserId) await loadPhoneNumbers(expandedUserId);
    } catch (error) {
      alert(error.response?.data?.error || 'API key yenilenemedi');
    }
  };

  const loadUsers = async () => {
    try {
      const response = await api.get('/admin/users');
      setUsers(response.data);
      setLoading(false);
    } catch (error) {
      console.error('Users load error:', error);
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await api.get('/admin/stats');
      setStats(response.data);
    } catch (error) {
      console.error('Stats load error:', error);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateUserError('');

    try {
      const response = await api.post('/admin/users', newUserData);
      
      // Kullanıcı oluşturuldu, credentials'ı göster
      setCreatedUserCredentials(response.data.credentials);
      const defaultModules = availableModules.filter(m => m.is_default).map(m => m.id);
      setNewUserData({ fullName: '', email: '', tel: '', role: 'user', modules: defaultModules, phoneName: 'Ana Hat', phoneWebhook: '', phoneConnectionType: 'whatsapp_business' });
      
      // Listeyi yenile
      loadUsers();
      loadStats();
      
    } catch (error) {
      console.error('Create user error:', error);
      setCreateUserError(error.response?.data?.error || 'Kullanıcı oluşturulamadı');
    }
  };

  const handleCloseCredentialsModal = () => {
    setCreatedUserCredentials(null);
    setShowCreateUserModal(false);
  };

  const handleResetPassword = async (userId) => {
    if (!confirm('Bu kullanıcının şifresini sıfırlamak istediğinize emin misiniz?\n\nKullanıcı yeni tek seferlik şifre ile giriş yapacaktır.')) return;

    try {
      const response = await api.post(`/admin/users/${userId}/reset-password`);
      
      // Modal ile göster
      setResetPasswordData({
        userNumber: users.find(u => u.id === userId)?.user_number,
        temporaryPassword: response.data.temporaryPassword
      });
      setShowResetPasswordModal(true);
      
      loadUsers();
    } catch (error) {
      alert(error.response?.data?.error || 'Şifre sıfırlanamadı');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!confirm('Bu kullanıcıyı silmek istediğinize emin misiniz?')) return;

    try {
      await api.delete(`/admin/users/${userId}`);
      loadUsers();
      loadStats();
      alert('Kullanıcı silindi');
    } catch (error) {
      alert(error.response?.data?.error || 'Kullanıcı silinemedi');
    }
  };

  const handleRegenerateApiKey = async (userId) => {
    const targetUser = users.find(u => u.id === userId);
    if (!confirm(`${targetUser?.full_name || 'Bu kullanıcı'} için API key yenilenecek.\n\nEski key geçersiz olacak ve n8n workflow'u güncellenmelidir.\n\nDevam edilsin mi?`)) return;

    try {
      const response = await api.post(`/admin/users/${userId}/regenerate-api-key`);
      setRegeneratedApiKey({
        userName: targetUser?.full_name || targetUser?.email,
        apiKey: response.data.apiKey,
        apiKeyPrefix: response.data.apiKeyPrefix
      });
      loadUsers();
    } catch (error) {
      alert(error.response?.data?.error || 'API key yenilenemedi');
    }
  };

  const handleEditUser = (userData) => {
    setEditUserData({
      id: userData.id,
      fullName: userData.full_name || '',
      email: userData.email || '',
      tel: userData.tel || '',
      role: userData.role || 'user',
      isActive: userData.is_active,
      modules: Array.isArray(userData.modules) ? [...userData.modules] : [],
    });
    setEditUserError('');
    setShowEditUserModal(true);
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    setEditUserError('');

    try {
      await api.put(`/admin/users/${editUserData.id}`, {
        full_name: editUserData.fullName,
        email: editUserData.email,
        tel: editUserData.tel,
        role: editUserData.role,
        is_active: editUserData.isActive,
      });

      // Modül atamalarını ayrı endpoint'te kaydet (sadece admin olmayan kullanıcılar için)
      if (editUserData.role !== 'admin') {
        try {
          await api.put(`/admin/users/${editUserData.id}/modules`, {
            modules: editUserData.modules || [],
          });
        } catch (modErr) {
          console.error('Module update error:', modErr);
          setEditUserError(modErr.response?.data?.error || 'Modüller güncellenemedi');
          return;
        }
      }

      setShowEditUserModal(false);
      setEditUserData(null);
      loadUsers();
      loadStats();
      alert('Kullanıcı başarıyla güncellendi');
    } catch (error) {
      console.error('Update user error:', error);
      setEditUserError(error.response?.data?.error || 'Kullanıcı güncellenemedi');
    }
  };

  const handlePasswordChanged = () => {
    setShowFirstLoginModal(false);
  };

  // Audit log fonksiyonları
  const ACTION_LABELS = {
    LOGIN_SUCCESS: 'Giriş', LOGIN_FAILED: 'Başarısız Giriş', LOGOUT: 'Çıkış',
    LOGOUT_ALL: 'Tüm Oturumları Kapat', SESSION_REVOKED: 'Oturum İptal',
    PASSWORD_CHANGED: 'Şifre Değişikliği', PROFILE_UPDATED: 'Profil Güncelleme',
    SETTINGS_CHANGED: 'Ayar Değişikliği', DATA_EXPORTED: 'Veri Dışa Aktarma',
    AUDIT_LOG_EXPORTED: 'Log Dışa Aktarma', ADMIN_AUDIT_EXPORT: 'Admin Log Export',
    USER_CREATED: 'Kullanıcı Oluşturma', USER_UPDATED: 'Kullanıcı Güncelleme',
    USER_DELETED: 'Kullanıcı Silme', PASSWORD_RESET_ADMIN: 'Admin Şifre Sıfırlama',
    FILE_DOWNLOADED: 'Dosya İndirme', CHAT_DELETED: 'Sohbet Silme',
    CONTACT_BLOCKED: 'Kişi Engelleme',
  };

  const loadAuditLogs = async (page = 1) => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 50 });
      if (auditFilters.user_id) params.append('user_id', auditFilters.user_id);
      if (auditFilters.start) params.append('start', auditFilters.start);
      if (auditFilters.end) params.append('end', auditFilters.end);
      if (auditFilters.action) params.append('action', auditFilters.action);

      const response = await api.get(`/admin/audit-logs?${params}`);
      setAuditLogs(response.data.logs);
      setAuditPagination({ page: response.data.page, totalPages: response.data.totalPages, total: response.data.total });
      if (response.data.availableActions) setAuditAvailableActions(response.data.availableActions);
    } catch (error) {
      console.error('Audit logs load error:', error);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleAuditExport = async (format = 'csv') => {
    if (!auditFilters.start || !auditFilters.end) {
      alert('Dışa aktarma için başlangıç ve bitiş tarihi zorunludur.');
      return;
    }
    setAuditExporting(true);
    try {
      const params = new URLSearchParams({ start: auditFilters.start, end: auditFilters.end, format });
      if (auditFilters.user_id) params.append('user_id', auditFilters.user_id);
      if (auditFilters.action) params.append('action', auditFilters.action);

      const response = await api.get(`/admin/audit-logs/export?${params}`, { responseType: 'blob' });
      const ext = format === 'json' ? 'json' : 'csv';
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `denetim-loglari-${auditFilters.start}-${auditFilters.end}.${ext}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      alert('Dışa aktarma başarısız: ' + (error.response?.data?.error || error.message));
    } finally {
      setAuditExporting(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'audit-logs') loadAuditLogs();
  }, [activeSection]);

  return (
    <>
      <FirstLoginModal 
        show={showFirstLoginModal} 
        onPasswordChanged={handlePasswordChanged} 
      />

      {/* Şifre Sıfırlama Modal'ı */}
      {showResetPasswordModal && resetPasswordData && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-warning text-dark">
                <h5 className="modal-title">🔑 Şifre Başarıyla Sıfırlandı!</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-danger">
                  <strong>⚠️ ÇOK ÖNEMLİ:</strong> Bu bilgiler bir daha gösterilmeyecektir! 
                  Lütfen kullanıcıya güvenli bir şekilde iletin.
                </div>

                <div className="card mb-3">
                  <div className="card-body">
                    <h6 className="card-title">Yeni Giriş Bilgileri</h6>
                    <hr />
                    <div className="mb-3">
                      <strong>Kullanıcı Numarası:</strong>
                      <div className="input-group mt-1">
                        <input 
                          type="text" 
                          className="form-control text-center fw-bold" 
                          value={resetPasswordData.userNumber} 
                          readOnly 
                          style={{ fontSize: '1.5rem', letterSpacing: '0.5rem' }}
                        />
                        <button 
                          className="btn btn-outline-secondary" 
                          onClick={() => navigator.clipboard.writeText(resetPasswordData.userNumber)}
                        >
                          📋 Kopyala
                        </button>
                      </div>
                    </div>
                    <div className="mb-2">
                      <strong>Yeni Tek Seferlik Şifre:</strong>
                      <div className="input-group mt-1">
                        <input 
                          type="text" 
                          className="form-control text-center fw-bold" 
                          value={resetPasswordData.temporaryPassword} 
                          readOnly 
                          style={{ fontSize: '1.5rem', color: '#d9534f' }}
                        />
                        <button 
                          className="btn btn-outline-secondary" 
                          onClick={() => navigator.clipboard.writeText(resetPasswordData.temporaryPassword)}
                        >
                          📋 Kopyala
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="alert alert-info">
                  <strong>ℹ️ Not:</strong> Kullanıcı bu şifre ile giriş yaptığında yeni bir şifre belirlemek zorunda kalacaktır.
                </div>
              </div>
              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={() => {
                    setShowResetPasswordModal(false);
                    setResetPasswordData(null);
                  }}
                >
                  Anladım, Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kullanıcı Oluşturma Modal'ı */}
      {showCreateUserModal && !createdUserCredentials && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">➕ Yeni Kullanıcı Ekle</h5>
                <button type="button" className="btn-close" onClick={() => setShowCreateUserModal(false)}></button>
              </div>
              <form onSubmit={handleCreateUser}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label">Ad Soyad</label>
                    <input
                      type="text"
                      className="form-control"
                      value={newUserData.fullName}
                      onChange={(e) => setNewUserData({ ...newUserData, fullName: e.target.value })}
                      placeholder="Örn: Ahmet Yılmaz"
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      className="form-control"
                      value={newUserData.email}
                      onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                      placeholder="ornek@mail.com"
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input
                      type="tel"
                      className="form-control"
                      value={newUserData.tel}
                      onChange={(e) => setNewUserData({ ...newUserData, tel: e.target.value })}
                      placeholder="+90 5XX XXX XX XX"
                    />
                  </div>
                  <hr />
                  <h6 className="mb-3">📞 İlk Hat Bilgileri</h6>
                  <div className="mb-3">
                    <label className="form-label">Hat Adı <span className="text-danger">*</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={newUserData.phoneName}
                      onChange={(e) => setNewUserData({ ...newUserData, phoneName: e.target.value })}
                      placeholder="Örn: Ana Hat, Satış Hattı"
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Webhook URL <span className="text-danger">*</span></label>
                    <input
                      type="url"
                      className="form-control"
                      value={newUserData.phoneWebhook}
                      onChange={(e) => setNewUserData({ ...newUserData, phoneWebhook: e.target.value })}
                      placeholder="https://n8n.example.com/webhook/..."
                      required
                    />
                    <small className="text-muted">Bu hattın n8n webhook adresi</small>
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Bağlantı Tipi</label>
                    <select
                      className="form-select"
                      value={newUserData.phoneConnectionType}
                      onChange={(e) => setNewUserData({ ...newUserData, phoneConnectionType: e.target.value })}
                    >
                      <option value="whatsapp_business">📱 WhatsApp Business API</option>
                      <option value="evolution_qr">📷 Evolution QR</option>
                    </select>
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Rol</label>
                    <select
                      className="form-select"
                      value={newUserData.role}
                      onChange={(e) => setNewUserData({ ...newUserData, role: e.target.value })}
                    >
                      <option value="user">Normal Kullanıcı</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>

                  {newUserData.role !== 'admin' && availableModules.length > 0 && (
                    <div className="mb-3">
                      <label className="form-label">Modül Erişimi</label>
                      <div className="border rounded p-2">
                        {availableModules.map(m => (
                          <div className="form-check" key={m.id}>
                            <input
                              type="checkbox"
                              className="form-check-input"
                              id={`new-mod-${m.id}`}
                              checked={newUserData.modules.includes(m.id)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setNewUserData(prev => ({
                                  ...prev,
                                  modules: checked
                                    ? [...prev.modules, m.id]
                                    : prev.modules.filter(x => x !== m.id),
                                }));
                              }}
                            />
                            <label className="form-check-label" htmlFor={`new-mod-${m.id}`}>
                              {m.label} <small className="text-muted">({m.id})</small>
                            </label>
                          </div>
                        ))}
                      </div>
                      <small className="text-muted">Kullanıcının erişebileceği modülleri seçin</small>
                    </div>
                  )}

                  <div className="alert alert-info">
                    <strong>ℹ️ Bilgi:</strong> Kullanıcı numarası ve tek seferlik şifre otomatik oluşturulacaktır.
                  </div>

                  {createUserError && (
                    <div className="alert alert-danger">
                      <strong>❌</strong> {createUserError}
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCreateUserModal(false)}>
                    İptal
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Kullanıcı Oluştur
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Kullanıcı Credentials Modal'ı */}
      {createdUserCredentials && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-success text-white">
                <h5 className="modal-title">✅ Kullanıcı Başarıyla Oluşturuldu!</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-warning">
                  <strong>⚠️ ÖNEMLİ:</strong> Bu bilgiler bir daha gösterilmeyecektir! 
                  Lütfen kullanıcıya güvenli bir şekilde iletin.
                </div>

                <div className="card mb-3">
                  <div className="card-body">
                    <h6 className="card-title">Giriş Bilgileri</h6>
                    <hr />
                    <div className="mb-2">
                      <strong>Kullanıcı Numarası:</strong>
                      <div className="input-group mt-1">
                        <input 
                          type="text" 
                          className="form-control text-center fw-bold" 
                          value={createdUserCredentials.userNumber} 
                          readOnly 
                          style={{ fontSize: '1.5rem', letterSpacing: '0.5rem' }}
                        />
                        <button 
                          className="btn btn-outline-secondary" 
                          onClick={() => navigator.clipboard.writeText(createdUserCredentials.userNumber)}
                        >
                          📋 Kopyala
                        </button>
                      </div>
                    </div>
                    <div className="mb-2">
                      <strong>Tek Seferlik Şifre:</strong>
                      <div className="input-group mt-1">
                        <input 
                          type="text" 
                          className="form-control text-center fw-bold" 
                          value={createdUserCredentials.temporaryPassword} 
                          readOnly 
                          style={{ fontSize: '1.2rem' }}
                        />
                        <button 
                          className="btn btn-outline-secondary" 
                          onClick={() => navigator.clipboard.writeText(createdUserCredentials.temporaryPassword)}
                        >
                          📋 Kopyala
                        </button>
                      </div>
                    </div>
                    {createdUserCredentials.apiKey && (
                      <div className="mb-2">
                        <strong>🔑 API Key (n8n webhook için):</strong>
                        <div className="input-group mt-1">
                          <input 
                            type="text" 
                            className="form-control fw-bold" 
                            value={createdUserCredentials.apiKey} 
                            readOnly 
                            style={{ fontSize: '0.85rem', fontFamily: 'monospace' }}
                          />
                          <button 
                            className="btn btn-outline-secondary" 
                            onClick={() => navigator.clipboard.writeText(createdUserCredentials.apiKey)}
                          >
                            📋 Kopyala
                          </button>
                        </div>
                        <small className="text-muted">n8n Authorization header: <code>Bearer {createdUserCredentials.apiKey}</code></small>
                      </div>
                    )}
                  </div>
                </div>

                <div className="alert alert-info">
                  <strong>ℹ️ Not:</strong> Kullanıcı ilk girişinde şifresini değiştirmek zorunda kalacaktır.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-primary" onClick={handleCloseCredentialsModal}>
                  Anladım, Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* API Key Yenileme Modal'ı */}
      {regeneratedApiKey && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-info text-white">
                <h5 className="modal-title">🔑 API Key Yenilendi</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-warning">
                  <strong>⚠️ ÖNEMLİ:</strong> Bu key bir daha gösterilmeyecektir! Şimdi kopyalayın.
                </div>
                <p><strong>Kullanıcı:</strong> {regeneratedApiKey.userName}</p>
                <div className="mb-3">
                  <strong>Yeni API Key:</strong>
                  <div className="input-group mt-1">
                    <input 
                      type="text" 
                      className="form-control fw-bold" 
                      value={regeneratedApiKey.apiKey} 
                      readOnly 
                      style={{ fontSize: '0.85rem', fontFamily: 'monospace' }}
                    />
                    <button 
                      className="btn btn-outline-secondary" 
                      onClick={() => navigator.clipboard.writeText(regeneratedApiKey.apiKey)}
                    >
                      📋 Kopyala
                    </button>
                  </div>
                </div>
                <div className="alert alert-info">
                  <strong>ℹ️ n8n'de güncelle:</strong><br />
                  Authorization header: <code>Bearer {regeneratedApiKey.apiKey}</code>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-primary" onClick={() => setRegeneratedApiKey(null)}>
                  Kopyaladım, Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kullanıcı Düzenleme Modal'ı */}
      {showEditUserModal && editUserData && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">✏️ Kullanıcı Düzenle</h5>
                <button type="button" className="btn-close" onClick={() => setShowEditUserModal(false)}></button>
              </div>
              <form onSubmit={handleUpdateUser}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label">Ad Soyad</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editUserData.fullName}
                      onChange={(e) => setEditUserData({ ...editUserData, fullName: e.target.value })}
                      placeholder="Örn: Ahmet Yılmaz"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      className="form-control"
                      value={editUserData.email}
                      onChange={(e) => setEditUserData({ ...editUserData, email: e.target.value })}
                      placeholder="ornek@mail.com"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input
                      type="tel"
                      className="form-control"
                      value={editUserData.tel}
                      onChange={(e) => setEditUserData({ ...editUserData, tel: e.target.value })}
                      placeholder="+90 5XX XXX XX XX"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Rol</label>
                    <select
                      className="form-select"
                      value={editUserData.role}
                      onChange={(e) => setEditUserData({ ...editUserData, role: e.target.value })}
                    >
                      <option value="user">Normal Kullanıcı</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="alert alert-info mb-3">
                    <small>📞 Hat yönetimi (webhook, bağlantı tipi) için kullanıcı tablosundaki "Hatlar" butonunu kullanın.</small>
                  </div>
                  <div className="mb-3 form-check">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      id="isActiveCheck"
                      checked={editUserData.isActive}
                      onChange={(e) => setEditUserData({ ...editUserData, isActive: e.target.checked })}
                    />
                    <label className="form-check-label" htmlFor="isActiveCheck">
                      Aktif Kullanıcı
                    </label>
                  </div>

                  {editUserData.role !== 'admin' && availableModules.length > 0 && (
                    <div className="mb-3">
                      <label className="form-label">Modül Erişimi</label>
                      <div className="border rounded p-2">
                        {availableModules.map(m => (
                          <div className="form-check" key={m.id}>
                            <input
                              type="checkbox"
                              className="form-check-input"
                              id={`edit-mod-${m.id}`}
                              checked={(editUserData.modules || []).includes(m.id)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setEditUserData(prev => ({
                                  ...prev,
                                  modules: checked
                                    ? [...(prev.modules || []), m.id]
                                    : (prev.modules || []).filter(x => x !== m.id),
                                }));
                              }}
                            />
                            <label className="form-check-label" htmlFor={`edit-mod-${m.id}`}>
                              {m.label} <small className="text-muted">({m.id})</small>
                            </label>
                          </div>
                        ))}
                      </div>
                      <small className="text-muted">Kullanıcının erişebileceği modüller</small>
                    </div>
                  )}

                  {editUserError && (
                    <div className="alert alert-danger">
                      <strong>❌</strong> {editUserError}
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowEditUserModal(false)}>
                    İptal
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Güncelle
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <nav className="navbar navbar-expand-lg navbar-dark bg-dark">
        <div className="container-fluid">
          <a className="navbar-brand" href="#">🔧 Admin Panel</a>
          <div className="d-flex align-items-center">
            <span className="text-white me-3">👤 {user?.fullName || user?.userNumber}</span>
            <button className="btn btn-outline-light btn-sm" onClick={logout}>
              Çıkış
            </button>
          </div>
        </div>
      </nav>

      <div className="container-fluid mt-4">
        <div className="row">
          <div className="col-12 mb-4">
            <div className="row">
              <div className="col-md-4">
                <div className="card bg-primary text-white">
                  <div className="card-body">
                    <h5>Toplam Kullanıcı</h5>
                    <h2>{stats.totalUsers}</h2>
                  </div>
                </div>
              </div>
              <div className="col-md-4">
                <div className="card bg-success text-white">
                  <div className="card-body">
                    <h5>Aktif Kullanıcı</h5>
                    <h2>{stats.activeUsers}</h2>
                  </div>
                </div>
              </div>
              <div className="col-md-4">
                <div className="card bg-danger text-white">
                  <div className="card-body">
                    <h5>Admin Sayısı</h5>
                    <h2>{stats.adminCount}</h2>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-md-2 bg-light" style={{ minHeight: '80vh' }}>
            <div className="list-group list-group-flush">
              <button
                className={`list-group-item list-group-item-action ${activeSection === 'users' ? 'active' : ''}`}
                onClick={() => setActiveSection('users')}
              >
                👥 Kullanıcılar
              </button>
              <button
                className={`list-group-item list-group-item-action ${activeSection === 'audit-logs' ? 'active' : ''}`}
                onClick={() => setActiveSection('audit-logs')}
              >
                📋 Denetim Logları
              </button>
            </div>
          </div>

          <div className="col-md-10">
            {activeSection === 'users' && (
              <div>
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h4>Kullanıcı Yönetimi</h4>
                  <button 
                    className="btn btn-primary"
                    onClick={() => setShowCreateUserModal(true)}
                  >
                    ➕ Yeni Kullanıcı Ekle
                  </button>
                </div>

                {loading ? (
                  <div className="text-center">
                    <div className="spinner-border" role="status">
                      <span className="visually-hidden">Yükleniyor...</span>
                    </div>
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-striped table-hover">
                      <thead>
                        <tr>
                          <th>Kullanıcı No</th>
                          <th>Ad Soyad</th>
                          <th>Email</th>
                          <th>Telefon</th>
                          <th>Hatlar</th>
                          <th>Rol</th>
                          <th>Modüller</th>
                          <th>Durum</th>
                          <th>Kayıt Tarihi</th>
                          <th>İşlemler</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u) => (
                          <React.Fragment key={u.id}>
                          <tr>
                            <td><strong>{u.user_number}</strong></td>
                            <td>{u.full_name || '-'}</td>
                            <td>{u.email}</td>
                            <td>{u.tel || '-'}</td>
                            <td>
                              <button
                                className={`btn btn-sm ${expandedUserId === u.id ? 'btn-success' : 'btn-outline-success'}`}
                                onClick={() => togglePhoneNumbers(u.id)}
                                title="Hat yönetimi"
                              >
                                📞 {Array.isArray(u.phone_numbers) ? u.phone_numbers.length : 0} Hat
                                {expandedUserId === u.id ? ' ▲' : ' ▼'}
                              </button>
                            </td>
                            <td>
                              <span className={`badge ${u.role === 'admin' ? 'bg-danger' : 'bg-primary'}`}>
                                {u.role === 'admin' ? 'Admin' : 'Kullanıcı'}
                              </span>
                            </td>
                            <td>
                              {u.role === 'admin' ? (
                                <span className="badge bg-danger" title="Admin tüm modüllere erişir">TÜMÜ</span>
                              ) : Array.isArray(u.modules) && u.modules.length > 0 ? (
                                <div className="d-flex flex-wrap gap-1">
                                  {u.modules.map(modId => {
                                    const mod = availableModules.find(m => m.id === modId);
                                    return (
                                      <span key={modId} className="badge bg-info" title={mod?.label || modId}>
                                        {mod?.label || modId}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span className="badge bg-secondary">Yok</span>
                              )}
                            </td>
                            <td>
                              <span className={`badge ${u.is_active ? 'bg-success' : 'bg-secondary'}`}>
                                {u.is_active ? 'Aktif' : 'Pasif'}
                              </span>
                            </td>
                            <td>{new Date(u.created_at).toLocaleDateString('tr-TR')}</td>
                            <td>
                              <div className="d-flex flex-wrap gap-1">
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => handleEditUser(u)}
                                  title="Kullanıcı bilgilerini düzenle"
                                >
                                  ✏️ Düzenle
                                </button>
                                <button
                                  className="btn btn-warning btn-sm"
                                  onClick={() => handleResetPassword(u.id)}
                                  disabled={u.id === user.id}
                                  title="Şifre sıfırla"
                                >
                                  🔑 Şifre
                                </button>
                                <button
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleDeleteUser(u.id)}
                                  disabled={u.id === user.id}
                                  title="Kullanıcıyı sil"
                                >
                                  🗑️ Sil
                                </button>
                              </div>
                            </td>
                          </tr>
                          {/* Expanded phone numbers row */}
                          {expandedUserId === u.id && (
                            <tr>
                              <td colSpan="10" className="bg-light p-3">
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                  <h6 className="mb-0">📞 {u.full_name || u.email} - Hatlar</h6>
                                  <button
                                    className="btn btn-success btn-sm"
                                    onClick={() => {
                                      setAddPhoneUserId(u.id);
                                      setNewPhoneData({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
                                      setPhoneError('');
                                      setShowAddPhoneModal(true);
                                    }}
                                  >
                                    ➕ Yeni Hat Ekle
                                  </button>
                                </div>
                                {phoneNumbersLoading ? (
                                  <div className="text-center py-2"><div className="spinner-border spinner-border-sm" /></div>
                                ) : userPhoneNumbers.length === 0 ? (
                                  <p className="text-muted mb-0">Henüz hat eklenmemiş.</p>
                                ) : (
                                  <table className="table table-sm table-bordered mb-0">
                                    <thead>
                                      <tr>
                                        <th>Hat Adı</th>
                                        <th>Telefon</th>
                                        <th>Bağlantı Tipi</th>
                                        <th>Webhook</th>
                                        <th>API Key</th>
                                        <th>Durum</th>
                                        <th>İşlemler</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {userPhoneNumbers.map(pn => (
                                        <tr key={pn.id}>
                                          <td><strong>{pn.name}</strong></td>
                                          <td>{pn.phone || '-'}</td>
                                          <td>
                                            {pn.connection_type === 'evolution_qr' ? (
                                              <span className="badge bg-info">📷 Evolution QR</span>
                                            ) : (
                                              <span className="badge bg-success">📱 Business API</span>
                                            )}
                                          </td>
                                          <td>
                                            <span className="badge bg-info" title={pn.webhook} style={{maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-block'}}>
                                              🔗 {pn.webhook?.substring(0, 30)}...
                                            </span>
                                          </td>
                                          <td>
                                            {pn.api_key_prefix ? (
                                              <span className="badge bg-dark" style={{ fontFamily: 'monospace' }}>{pn.api_key_prefix}...</span>
                                            ) : (
                                              <span className="badge bg-secondary">Yok</span>
                                            )}
                                          </td>
                                          <td>
                                            <span className={`badge ${pn.is_active ? 'bg-success' : 'bg-secondary'}`}>
                                              {pn.is_active ? 'Aktif' : 'Pasif'}
                                            </span>
                                          </td>
                                          <td>
                                            <div className="d-flex flex-wrap gap-1">
                                              <button
                                                className="btn btn-primary btn-sm"
                                                onClick={() => {
                                                  setEditPhoneData({ ...pn });
                                                  setPhoneError('');
                                                  setShowEditPhoneModal(true);
                                                }}
                                                title="Düzenle"
                                              >
                                                ✏️
                                              </button>
                                              <button
                                                className="btn btn-info btn-sm"
                                                onClick={() => handleRegeneratePhoneApiKey(pn.id, pn.name)}
                                                title="API Key Yenile"
                                              >
                                                🔄 Key
                                              </button>
                                              <button
                                                className="btn btn-danger btn-sm"
                                                onClick={() => handleDeletePhone(pn.id)}
                                                title="Sil"
                                              >
                                                🗑️
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </td>
                            </tr>
                          )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeSection === 'audit-logs' && (
              <div>
                <h4 className="mb-3">📋 Denetim Logları</h4>

                {/* Filtreler */}
                <div className="card mb-3">
                  <div className="card-body">
                    <div className="row g-2 align-items-end">
                      <div className="col-md-3">
                        <label className="form-label">Kullanıcı</label>
                        <select className="form-select form-select-sm" value={auditFilters.user_id} onChange={e => setAuditFilters(f => ({...f, user_id: e.target.value}))}>
                          <option value="">Tümü</option>
                          {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.email} ({u.user_number})</option>)}
                        </select>
                      </div>
                      <div className="col-md-2">
                        <label className="form-label">Başlangıç</label>
                        <input type="date" className="form-control form-control-sm" value={auditFilters.start} onChange={e => setAuditFilters(f => ({...f, start: e.target.value}))} />
                      </div>
                      <div className="col-md-2">
                        <label className="form-label">Bitiş</label>
                        <input type="date" className="form-control form-control-sm" value={auditFilters.end} onChange={e => setAuditFilters(f => ({...f, end: e.target.value}))} />
                      </div>
                      <div className="col-md-2">
                        <label className="form-label">İşlem Tipi</label>
                        <select className="form-select form-select-sm" value={auditFilters.action} onChange={e => setAuditFilters(f => ({...f, action: e.target.value}))}>
                          <option value="">Tümü</option>
                          {auditAvailableActions.map(a => <option key={a} value={a}>{ACTION_LABELS[a] || a}</option>)}
                        </select>
                      </div>
                      <div className="col-md-3 d-flex gap-1">
                        <button className="btn btn-primary btn-sm" onClick={() => loadAuditLogs(1)}>🔍 Filtrele</button>
                        <button className="btn btn-outline-success btn-sm" onClick={() => handleAuditExport('csv')} disabled={auditExporting}>📥 CSV</button>
                        <button className="btn btn-outline-info btn-sm" onClick={() => handleAuditExport('json')} disabled={auditExporting}>📥 JSON</button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Toplam kayıt */}
                <p className="text-muted small mb-2">Toplam {auditPagination.total} kayıt</p>

                {/* Tablo */}
                {auditLoading ? (
                  <div className="text-center py-4"><div className="spinner-border" role="status"><span className="visually-hidden">Yükleniyor...</span></div></div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-striped table-hover table-sm">
                      <thead>
                        <tr>
                          <th>Tarih</th>
                          <th>Kullanıcı</th>
                          <th>İşlem</th>
                          <th>Kaynak</th>
                          <th>IP</th>
                          <th>Detay</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.length === 0 ? (
                          <tr><td colSpan="6" className="text-center text-muted py-3">Kayıt bulunamadı</td></tr>
                        ) : auditLogs.map(log => (
                          <tr key={log.id}>
                            <td className="text-nowrap" style={{fontSize: '0.85rem'}}>{new Date(log.created_at).toLocaleString('tr-TR')}</td>
                            <td>{log.user_name || '-'} <small className="text-muted">({log.user_number || '?'})</small></td>
                            <td><span className="badge bg-secondary">{ACTION_LABELS[log.action] || log.action}</span></td>
                            <td>{log.resource_type ? `${log.resource_type}${log.resource_id ? `:${log.resource_id}` : ''}` : '-'}</td>
                            <td style={{fontSize: '0.8rem'}}>{log.ip_address || '-'}</td>
                            <td style={{fontSize: '0.8rem', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} title={log.details ? JSON.stringify(log.details) : ''}>
                              {log.details ? JSON.stringify(log.details).substring(0, 60) : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pagination */}
                {auditPagination.totalPages > 1 && (
                  <nav className="d-flex justify-content-center">
                    <ul className="pagination pagination-sm">
                      <li className={`page-item ${auditPagination.page <= 1 ? 'disabled' : ''}`}>
                        <button className="page-link" onClick={() => loadAuditLogs(auditPagination.page - 1)}>‹</button>
                      </li>
                      {Array.from({ length: Math.min(5, auditPagination.totalPages) }, (_, i) => {
                        const startPage = Math.max(1, Math.min(auditPagination.page - 2, auditPagination.totalPages - 4));
                        const p = startPage + i;
                        if (p > auditPagination.totalPages) return null;
                        return (
                          <li key={p} className={`page-item ${p === auditPagination.page ? 'active' : ''}`}>
                            <button className="page-link" onClick={() => loadAuditLogs(p)}>{p}</button>
                          </li>
                        );
                      })}
                      <li className={`page-item ${auditPagination.page >= auditPagination.totalPages ? 'disabled' : ''}`}>
                        <button className="page-link" onClick={() => loadAuditLogs(auditPagination.page + 1)}>›</button>
                      </li>
                    </ul>
                  </nav>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hat Ekleme Modal */}
      {showAddPhoneModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">📞 Yeni Hat Ekle</h5>
                <button type="button" className="btn-close" onClick={() => setShowAddPhoneModal(false)}></button>
              </div>
              <form onSubmit={handleAddPhone}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label">Hat Adı <span className="text-danger">*</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={newPhoneData.name}
                      onChange={(e) => setNewPhoneData({ ...newPhoneData, name: e.target.value })}
                      placeholder="Örn: Satış Hattı, Destek Hattı"
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input
                      type="text"
                      className="form-control"
                      value={newPhoneData.phone}
                      onChange={(e) => setNewPhoneData({ ...newPhoneData, phone: e.target.value })}
                      placeholder="+90 5XX XXX XX XX"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Webhook URL <span className="text-danger">*</span></label>
                    <input
                      type="url"
                      className="form-control"
                      value={newPhoneData.webhook}
                      onChange={(e) => setNewPhoneData({ ...newPhoneData, webhook: e.target.value })}
                      placeholder="https://n8n.example.com/webhook/..."
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Bağlantı Tipi</label>
                    <select
                      className="form-select"
                      value={newPhoneData.connection_type}
                      onChange={(e) => setNewPhoneData({ ...newPhoneData, connection_type: e.target.value })}
                    >
                      <option value="whatsapp_business">📱 WhatsApp Business API</option>
                      <option value="evolution_qr">📷 Evolution QR</option>
                    </select>
                  </div>
                  {phoneError && (
                    <div className="alert alert-danger"><strong>❌</strong> {phoneError}</div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowAddPhoneModal(false)}>İptal</button>
                  <button type="submit" className="btn btn-success">Hat Ekle</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Hat Düzenleme Modal */}
      {showEditPhoneModal && editPhoneData && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">✏️ Hat Düzenle - {editPhoneData.name}</h5>
                <button type="button" className="btn-close" onClick={() => setShowEditPhoneModal(false)}></button>
              </div>
              <form onSubmit={handleUpdatePhone}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label">Hat Adı <span className="text-danger">*</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={editPhoneData.name}
                      onChange={(e) => setEditPhoneData({ ...editPhoneData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editPhoneData.phone || ''}
                      onChange={(e) => setEditPhoneData({ ...editPhoneData, phone: e.target.value })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Webhook URL <span className="text-danger">*</span></label>
                    <input
                      type="url"
                      className="form-control"
                      value={editPhoneData.webhook}
                      onChange={(e) => setEditPhoneData({ ...editPhoneData, webhook: e.target.value })}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Bağlantı Tipi</label>
                    <select
                      className="form-select"
                      value={editPhoneData.connection_type}
                      onChange={(e) => setEditPhoneData({ ...editPhoneData, connection_type: e.target.value })}
                    >
                      <option value="whatsapp_business">📱 WhatsApp Business API</option>
                      <option value="evolution_qr">📷 Evolution QR</option>
                    </select>
                  </div>
                  {phoneError && (
                    <div className="alert alert-danger"><strong>❌</strong> {phoneError}</div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowEditPhoneModal(false)}>İptal</button>
                  <button type="submit" className="btn btn-primary">Güncelle</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Hat API Key Sonuç Modal */}
      {phoneApiKeyResult && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-info text-white">
                <h5 className="modal-title">🔑 Hat API Key - {phoneApiKeyResult.phoneName}</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-warning">
                  <strong>⚠️ ÖNEMLİ:</strong> Bu key bir daha gösterilmeyecektir! Şimdi kopyalayın.
                </div>
                <div className="mb-3">
                  <strong>API Key:</strong>
                  <div className="input-group mt-1">
                    <input
                      type="text"
                      className="form-control fw-bold"
                      value={phoneApiKeyResult.apiKey}
                      readOnly
                      style={{ fontSize: '0.85rem', fontFamily: 'monospace' }}
                    />
                    <button
                      className="btn btn-outline-secondary"
                      onClick={() => navigator.clipboard.writeText(phoneApiKeyResult.apiKey)}
                    >
                      📋 Kopyala
                    </button>
                  </div>
                </div>
                <div className="alert alert-info">
                  <strong>n8n'de güncelle:</strong><br />
                  Authorization header: <code>Bearer {phoneApiKeyResult.apiKey}</code>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-primary" onClick={() => setPhoneApiKeyResult(null)}>
                  Kopyaladım, Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AdminDashboard;
