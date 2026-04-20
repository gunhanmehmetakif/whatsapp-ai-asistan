import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../config/api';

const UserDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  // Kullanıcı verisi
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saveLoading, setSaveLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Düzenleme formu
  const [editForm, setEditForm] = useState({
    fullName: '', email: '', tel: '', role: 'user', isActive: true, modules: [], maxEvolutionLines: 1,
  });

  // Modül listesi
  const [availableModules, setAvailableModules] = useState([]);

  // Telefon hatları
  const [phoneNumbers, setPhoneNumbers] = useState([]);
  const [phonesLoading, setPhonesLoading] = useState(false);

  // Hat ekle/düzenle modal
  const [showAddPhoneModal, setShowAddPhoneModal] = useState(false);
  const [showEditPhoneModal, setShowEditPhoneModal] = useState(false);
  const [newPhoneData, setNewPhoneData] = useState({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
  const [editPhoneData, setEditPhoneData] = useState(null);
  const [phoneError, setPhoneError] = useState('');

  // API key / credential modals
  const [phoneApiKeyResult, setPhoneApiKeyResult] = useState(null);
  const [resetPasswordResult, setResetPasswordResult] = useState(null);
  const [regeneratedApiKey, setRegeneratedApiKey] = useState(null);

  // Bootstrap CSS'i sadece bu component için yükle
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css';
    link.id = 'bootstrap-css-detail';
    if (!document.getElementById('bootstrap-css') && !document.getElementById('bootstrap-css-detail')) {
      document.head.appendChild(link);
    }
    return () => {
      const el = document.getElementById('bootstrap-css-detail');
      if (el) el.remove();
    };
  }, []);

  // Veri yükle
  const loadUser = useCallback(async () => {
    try {
      const [usersRes, modulesRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/admin/modules'),
      ]);
      setAvailableModules(modulesRes.data);

      const user = usersRes.data.find(u => u.id === parseInt(id, 10));
      if (!user) {
        setError('Kullanıcı bulunamadı');
        setLoading(false);
        return;
      }
      setUserData(user);
      setEditForm({
        fullName: user.full_name || '',
        email: user.email || '',
        tel: user.tel || '',
        role: user.role || 'user',
        isActive: user.is_active,
        modules: Array.isArray(user.modules) ? [...user.modules] : [],
        maxEvolutionLines: user.max_evolution_lines ?? 1,
      });
    } catch (err) {
      console.error('Load user error:', err);
      setError('Kullanıcı bilgileri yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadPhoneNumbers = useCallback(async () => {
    setPhonesLoading(true);
    try {
      const response = await api.get(`/admin/users/${id}/phone-numbers`);
      setPhoneNumbers(response.data.data || response.data || []);
    } catch (err) {
      console.error('Phone numbers error:', err);
      setPhoneNumbers([]);
    } finally {
      setPhonesLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadUser();
    loadPhoneNumbers();
  }, [loadUser, loadPhoneNumbers]);

  // Başarı mesajını otomatik kapat
  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(''), 3000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  // Kullanıcı güncelle
  const handleSaveUser = async (e) => {
    e.preventDefault();
    setSaveLoading(true);
    setError('');
    try {
      await api.put(`/admin/users/${id}`, {
        full_name: editForm.fullName,
        email: editForm.email,
        tel: editForm.tel,
        role: editForm.role,
        is_active: editForm.isActive,
        max_evolution_lines: editForm.maxEvolutionLines,
      });

      if (editForm.role !== 'admin') {
        await api.put(`/admin/users/${id}/modules`, { modules: editForm.modules || [] });
      }

      setSuccessMsg('Kullanıcı bilgileri güncellendi');
      await loadUser();
    } catch (err) {
      setError(err.response?.data?.error || 'Güncelleme başarısız');
    } finally {
      setSaveLoading(false);
    }
  };

  // Şifre sıfırla
  const handleResetPassword = async () => {
    if (!confirm('Bu kullanıcının şifresini sıfırlamak istediğinize emin misiniz?')) return;
    try {
      const response = await api.post(`/admin/users/${id}/reset-password`);
      setResetPasswordResult({
        userNumber: userData.user_number,
        temporaryPassword: response.data.temporaryPassword,
      });
      await loadUser();
    } catch (err) {
      alert(err.response?.data?.error || 'Şifre sıfırlanamadı');
    }
  };

  // Kullanıcı sil
  const handleDeleteUser = async () => {
    if (!confirm('Bu kullanıcıyı silmek istediğinize emin misiniz? Bu işlem geri alınamaz.')) return;
    try {
      await api.delete(`/admin/users/${id}`);
      alert('Kullanıcı silindi');
      navigate('/admin/dashboard');
    } catch (err) {
      alert(err.response?.data?.error || 'Kullanıcı silinemedi');
    }
  };

  // Hat ekleme
  const handleAddPhone = async (e) => {
    e.preventDefault();
    setPhoneError('');
    try {
      const response = await api.post(`/admin/users/${id}/phone-numbers`, newPhoneData);
      if (response.data.apiKey) {
        setPhoneApiKeyResult({ apiKey: response.data.apiKey, phoneName: newPhoneData.name });
      }
      setShowAddPhoneModal(false);
      setNewPhoneData({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
      await loadPhoneNumbers();
    } catch (err) {
      setPhoneError(err.response?.data?.error || 'Hat eklenemedi');
    }
  };

  // Hat güncelleme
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
      await loadPhoneNumbers();
    } catch (err) {
      setPhoneError(err.response?.data?.error || 'Hat güncellenemedi');
    }
  };

  // Hat silme
  const handleDeletePhone = async (phoneId) => {
    if (!confirm('Bu hattı silmek istediğinize emin misiniz?')) return;
    try {
      await api.delete(`/admin/phone-numbers/${phoneId}`);
      await loadPhoneNumbers();
    } catch (err) {
      alert(err.response?.data?.error || 'Hat silinemedi');
    }
  };

  // Hat API key yenileme
  const handleRegeneratePhoneApiKey = async (phoneId, phoneName) => {
    if (!confirm(`"${phoneName}" hattının API key'i yenilenecek. Eski key geçersiz olacak. Devam?`)) return;
    try {
      const response = await api.post(`/admin/phone-numbers/${phoneId}/regenerate-api-key`);
      setPhoneApiKeyResult({ apiKey: response.data.apiKey, phoneName });
      await loadPhoneNumbers();
    } catch (err) {
      alert(err.response?.data?.error || 'API key yenilenemedi');
    }
  };

  if (loading) {
    return (
      <div className="min-vh-100 d-flex justify-content-center align-items-center">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (!userData) {
    return (
      <div className="container mt-5">
        <div className="alert alert-danger">{error || 'Kullanıcı bulunamadı'}</div>
        <button className="btn btn-secondary" onClick={() => navigate('/admin/dashboard')}>← Geri Dön</button>
      </div>
    );
  }

  return (
    <>
      {/* Üst bar */}
      <nav className="navbar navbar-dark bg-dark">
        <div className="container-fluid">
          <div className="d-flex align-items-center gap-3">
            <button className="btn btn-outline-light btn-sm" onClick={() => navigate('/admin/dashboard')}>
              ← Geri
            </button>
            <span className="navbar-brand mb-0 h6">
              👤 {userData.full_name || userData.email} <span className="text-muted">({userData.user_number})</span>
            </span>
            <span className={`badge ${userData.role === 'admin' ? 'bg-danger' : 'bg-primary'}`}>
              {userData.role === 'admin' ? 'Admin' : 'Kullanıcı'}
            </span>
            <span className={`badge ${userData.is_active ? 'bg-success' : 'bg-secondary'}`}>
              {userData.is_active ? 'Aktif' : 'Pasif'}
            </span>
          </div>
        </div>
      </nav>

      <div className="container-fluid mt-4 mb-5">
        {/* Durum mesajları */}
        {successMsg && <div className="alert alert-success alert-dismissible fade show">{successMsg}<button type="button" className="btn-close" onClick={() => setSuccessMsg('')} /></div>}
        {error && <div className="alert alert-danger alert-dismissible fade show">{error}<button type="button" className="btn-close" onClick={() => setError('')} /></div>}

        <div className="row g-4">
          {/* Sol: Kullanıcı Bilgileri */}
          <div className="col-lg-6">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center">
                <h5 className="mb-0">📝 Kullanıcı Bilgileri</h5>
                <small className="text-muted">Kayıt: {new Date(userData.created_at).toLocaleDateString('tr-TR')}</small>
              </div>
              <div className="card-body">
                <form onSubmit={handleSaveUser}>
                  <div className="mb-3">
                    <label className="form-label">Ad Soyad</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editForm.fullName}
                      onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                      placeholder="Örn: Ahmet Yılmaz"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      className="form-control"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      placeholder="ornek@mail.com"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon</label>
                    <input
                      type="tel"
                      className="form-control"
                      value={editForm.tel}
                      onChange={(e) => setEditForm({ ...editForm, tel: e.target.value })}
                      placeholder="+90 5XX XXX XX XX"
                    />
                  </div>
                  <div className="row mb-3">
                    <div className="col-6">
                      <label className="form-label">Rol</label>
                      <select
                        className="form-select"
                        value={editForm.role}
                        onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                      >
                        <option value="user">Normal Kullanıcı</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                    <div className="col-6 d-flex align-items-end">
                      <div className="form-check">
                        <input
                          type="checkbox"
                          className="form-check-input"
                          id="isActiveCheck"
                          checked={editForm.isActive}
                          onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                        />
                        <label className="form-check-label" htmlFor="isActiveCheck">
                          Aktif Kullanıcı
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Evolution hat limiti */}
                  {editForm.role !== 'admin' && (
                    <div className="mb-3">
                      <label className="form-label">Maks. Evolution QR Hat</label>
                      <input
                        type="number"
                        className="form-control"
                        min="0"
                        max="20"
                        value={editForm.maxEvolutionLines}
                        onChange={(e) => setEditForm({ ...editForm, maxEvolutionLines: parseInt(e.target.value) || 0 })}
                      />
                      <small className="text-muted">Kullanıcının ekleyebileceği Evolution QR hat sayısı.</small>
                    </div>
                  )}

                  {/* Modül erişimi */}
                  {editForm.role !== 'admin' && availableModules.length > 0 && (
                    <div className="mb-3">
                      <label className="form-label">Modül Erişimi</label>
                      <div className="border rounded p-2">
                        {availableModules.map(m => (
                          <div className="form-check" key={m.id}>
                            <input
                              type="checkbox"
                              className="form-check-input"
                              id={`mod-${m.id}`}
                              checked={(editForm.modules || []).includes(m.id)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setEditForm(prev => ({
                                  ...prev,
                                  modules: checked
                                    ? [...(prev.modules || []), m.id]
                                    : (prev.modules || []).filter(x => x !== m.id),
                                }));
                              }}
                            />
                            <label className="form-check-label" htmlFor={`mod-${m.id}`}>
                              {m.label} <small className="text-muted">({m.id})</small>
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button type="submit" className="btn btn-primary w-100" disabled={saveLoading}>
                    {saveLoading ? 'Kaydediliyor...' : '💾 Kaydet'}
                  </button>
                </form>
              </div>
            </div>

            {/* İşlemler kartı */}
            <div className="card mt-4">
              <div className="card-header"><h5 className="mb-0">⚡ İşlemler</h5></div>
              <div className="card-body d-flex flex-wrap gap-2">
                <button className="btn btn-warning" onClick={handleResetPassword}>
                  🔑 Şifre Sıfırla
                </button>
                <button className="btn btn-danger" onClick={handleDeleteUser}>
                  🗑️ Kullanıcıyı Sil
                </button>
              </div>
            </div>
          </div>

          {/* Sağ: Telefon Hatları */}
          <div className="col-lg-6">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center">
                <h5 className="mb-0">📞 Telefon Hatları</h5>
                <button
                  className="btn btn-success btn-sm"
                  onClick={() => {
                    setNewPhoneData({ name: '', webhook: '', phone: '', connection_type: 'whatsapp_business' });
                    setPhoneError('');
                    setShowAddPhoneModal(true);
                  }}
                >
                  ➕ Yeni Hat Ekle
                </button>
              </div>
              <div className="card-body">
                {phonesLoading ? (
                  <div className="text-center py-3"><div className="spinner-border spinner-border-sm" /></div>
                ) : phoneNumbers.length === 0 ? (
                  <p className="text-muted mb-0">Henüz hat eklenmemiş.</p>
                ) : (
                  <div className="d-flex flex-column gap-3">
                    {phoneNumbers.map(pn => (
                      <div key={pn.id} className="border rounded p-3">
                        <div className="d-flex justify-content-between align-items-start mb-2">
                          <div>
                            <h6 className="mb-1">{pn.name}</h6>
                            <small className="text-muted">{pn.phone || 'Telefon belirtilmemiş'}</small>
                          </div>
                          <div className="d-flex gap-1">
                            <span className={`badge ${pn.is_active ? 'bg-success' : 'bg-secondary'}`}>
                              {pn.is_active ? 'Aktif' : 'Pasif'}
                            </span>
                            {pn.connection_type === 'evolution_qr' ? (
                              <span className="badge bg-info">📷 Evolution QR</span>
                            ) : (
                              <span className="badge bg-primary">📱 Business API</span>
                            )}
                          </div>
                        </div>
                        <div className="mb-2">
                          <small className="text-muted d-block">Webhook:</small>
                          <code className="small" style={{ wordBreak: 'break-all' }}>{pn.webhook}</code>
                        </div>
                        <div className="mb-2">
                          <small className="text-muted d-block">API Key:</small>
                          {pn.api_key_prefix ? (
                            <span className="badge bg-dark" style={{ fontFamily: 'monospace' }}>{pn.api_key_prefix}...</span>
                          ) : (
                            <span className="badge bg-secondary">Yok</span>
                          )}
                        </div>
                        <div className="d-flex gap-1 mt-2">
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setEditPhoneData({ ...pn });
                              setPhoneError('');
                              setShowEditPhoneModal(true);
                            }}
                          >
                            ✏️ Düzenle
                          </button>
                          <button
                            className="btn btn-info btn-sm"
                            onClick={() => handleRegeneratePhoneApiKey(pn.id, pn.name)}
                          >
                            🔄 Key Yenile
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeletePhone(pn.id)}
                          >
                            🗑️ Sil
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Ek bilgi kartı */}
            <div className="card mt-4">
              <div className="card-header d-flex justify-content-between align-items-center">
                <h5 className="mb-0">🔑 Kullanıcı API Key (Sipariş Erişimi)</h5>
                <button
                  className="btn btn-warning btn-sm"
                  onClick={async () => {
                    if (!confirm('Kullanıcının API key\'i yenilenecek. Eski key geçersiz olacak. Devam?')) return;
                    try {
                      const response = await api.post(`/admin/users/${id}/regenerate-api-key`);
                      setRegeneratedApiKey(response.data.apiKey);
                    } catch (err) {
                      alert(err.response?.data?.error || 'API key yenilenemedi');
                    }
                  }}
                >
                  🔄 Key Yenile
                </button>
              </div>
              <div className="card-body">
                {regeneratedApiKey ? (
                  <div className="alert alert-success mb-0">
                    <strong>Yeni API Key:</strong>
                    <div className="d-flex gap-2 mt-2 align-items-center">
                      <code className="bg-dark text-white px-3 py-2 rounded flex-grow-1" style={{ wordBreak: 'break-all' }}>
                        {regeneratedApiKey}
                      </code>
                      <button
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() => { navigator.clipboard.writeText(regeneratedApiKey); }}
                      >
                        📋 Kopyala
                      </button>
                    </div>
                    <small className="text-danger d-block mt-2">⚠️ Bu key sadece bir kez gösterilir. Şimdi kopyalayın!</small>
                  </div>
                ) : (
                  <div className="d-flex align-items-center gap-2">
                    <span className="text-muted">Prefix:</span>
                    {userData.api_key_prefix ? (
                      <span className="badge bg-dark" style={{ fontFamily: 'monospace' }}>{userData.api_key_prefix}...</span>
                    ) : (
                      <span className="badge bg-secondary">Henüz oluşturulmamış</span>
                    )}
                    <small className="text-muted ms-2">Bu key ile dışardan sipariş oluşturma/sorgulama yapılır.</small>
                  </div>
                )}
              </div>
            </div>

            {/* Ek bilgi kartı */}
            <div className="card mt-4">
              <div className="card-header"><h5 className="mb-0">ℹ️ Bilgiler</h5></div>
              <div className="card-body">
                <table className="table table-sm mb-0">
                  <tbody>
                    <tr><td className="text-muted">Kullanıcı No</td><td><strong>{userData.user_number}</strong></td></tr>
                    <tr><td className="text-muted">Son Giriş</td><td>{userData.last_login ? new Date(userData.last_login).toLocaleString('tr-TR') : 'Henüz giriş yapmadı'}</td></tr>
                    <tr><td className="text-muted">İlk Giriş Bekliyor</td><td>{userData.is_first_login ? '⚠️ Evet' : '✅ Hayır'}</td></tr>
                    <tr><td className="text-muted">Kayıt Tarihi</td><td>{new Date(userData.created_at).toLocaleString('tr-TR')}</td></tr>
                    <tr><td className="text-muted">Hat Sayısı</td><td>{phoneNumbers.length}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* === MODALS === */}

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
                    <input type="text" className="form-control" value={newPhoneData.name} onChange={(e) => setNewPhoneData({ ...newPhoneData, name: e.target.value })} placeholder="Örn: Satış Hattı" required />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input type="text" className="form-control" value={newPhoneData.phone} onChange={(e) => setNewPhoneData({ ...newPhoneData, phone: e.target.value })} placeholder="+90 5XX XXX XX XX" />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Webhook URL <span className="text-danger">*</span></label>
                    <input type="url" className="form-control" value={newPhoneData.webhook} onChange={(e) => setNewPhoneData({ ...newPhoneData, webhook: e.target.value })} placeholder="https://n8n.example.com/webhook/..." required />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Bağlantı Tipi</label>
                    <select className="form-select" value={newPhoneData.connection_type} onChange={(e) => setNewPhoneData({ ...newPhoneData, connection_type: e.target.value })}>
                      <option value="whatsapp_business">📱 WhatsApp Business API</option>
                      <option value="evolution_qr">📷 Evolution QR</option>
                    </select>
                  </div>
                  {phoneError && <div className="alert alert-danger"><strong>❌</strong> {phoneError}</div>}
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
                    <input type="text" className="form-control" value={editPhoneData.name} onChange={(e) => setEditPhoneData({ ...editPhoneData, name: e.target.value })} required />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Telefon Numarası</label>
                    <input type="text" className="form-control" value={editPhoneData.phone || ''} onChange={(e) => setEditPhoneData({ ...editPhoneData, phone: e.target.value })} />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Webhook URL <span className="text-danger">*</span></label>
                    <input type="url" className="form-control" value={editPhoneData.webhook} onChange={(e) => setEditPhoneData({ ...editPhoneData, webhook: e.target.value })} required />
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Bağlantı Tipi</label>
                    <select className="form-select" value={editPhoneData.connection_type} onChange={(e) => setEditPhoneData({ ...editPhoneData, connection_type: e.target.value })}>
                      <option value="whatsapp_business">📱 WhatsApp Business API</option>
                      <option value="evolution_qr">📷 Evolution QR</option>
                    </select>
                  </div>
                  {phoneError && <div className="alert alert-danger"><strong>❌</strong> {phoneError}</div>}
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

      {/* API Key Sonuç Modal */}
      {phoneApiKeyResult && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-info text-white">
                <h5 className="modal-title">🔑 Hat API Key - {phoneApiKeyResult.phoneName}</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-warning">
                  <strong>⚠️ ÖNEMLİ:</strong> Bu key bir daha gösterilmeyecektir!
                </div>
                <div className="mb-3">
                  <strong>API Key:</strong>
                  <div className="input-group mt-1">
                    <input type="text" className="form-control fw-bold" value={phoneApiKeyResult.apiKey} readOnly style={{ fontSize: '0.85rem', fontFamily: 'monospace' }} />
                    <button className="btn btn-outline-secondary" onClick={() => navigator.clipboard.writeText(phoneApiKeyResult.apiKey)}>📋 Kopyala</button>
                  </div>
                </div>
                <div className="alert alert-info">
                  <strong>n8n'de güncelle:</strong><br />
                  Authorization header: <code>Bearer {phoneApiKeyResult.apiKey}</code>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-primary" onClick={() => setPhoneApiKeyResult(null)}>Kopyaladım, Kapat</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Şifre Sıfırlama Sonuç Modal */}
      {resetPasswordResult && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.8)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-warning text-dark">
                <h5 className="modal-title">🔑 Şifre Sıfırlandı!</h5>
              </div>
              <div className="modal-body">
                <div className="alert alert-danger">
                  <strong>⚠️ ÇOK ÖNEMLİ:</strong> Bu bilgiler bir daha gösterilmeyecektir!
                </div>
                <div className="card">
                  <div className="card-body">
                    <div className="mb-3">
                      <strong>Kullanıcı No:</strong>
                      <div className="input-group mt-1">
                        <input type="text" className="form-control text-center fw-bold" value={resetPasswordResult.userNumber} readOnly style={{ fontSize: '1.5rem', letterSpacing: '0.5rem' }} />
                        <button className="btn btn-outline-secondary" onClick={() => navigator.clipboard.writeText(resetPasswordResult.userNumber)}>📋</button>
                      </div>
                    </div>
                    <div>
                      <strong>Yeni Tek Seferlik Şifre:</strong>
                      <div className="input-group mt-1">
                        <input type="text" className="form-control text-center fw-bold" value={resetPasswordResult.temporaryPassword} readOnly style={{ fontSize: '1.5rem', color: '#d9534f' }} />
                        <button className="btn btn-outline-secondary" onClick={() => navigator.clipboard.writeText(resetPasswordResult.temporaryPassword)}>📋</button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="alert alert-info mt-2">
                  Kullanıcı bu şifre ile giriş yaptığında yeni şifre belirlemek zorunda kalacaktır.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-primary" onClick={() => setResetPasswordResult(null)}>Anladım, Kapat</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default UserDetail;
