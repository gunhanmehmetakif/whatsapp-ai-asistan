import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Link, useLocation } from 'react-router-dom';
import api from '../../config/api';

const Profile = () => {
  const { user, setUser, logout } = useAuth();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [profileData, setProfileData] = useState({
    fullName: '',
    email: '',
  });
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Profil bilgilerini yükle
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await api.get('/user/profile');
        setProfileData({
          fullName: response.data.full_name || '',
          email: response.data.email || '',
        });
      } catch (error) {
        console.error('Profil yükleme hatası:', error);
        setProfileError('Profil bilgileri yüklenemedi');
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  // Profil güncelleme
  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileLoading(true);

    try {
      const response = await api.put('/user/profile', {
        fullName: profileData.fullName,
        email: profileData.email,
      });

      // Context'teki user bilgisini güncelle
      setUser({
        ...user,
        fullName: response.data.user.full_name,
        email: response.data.user.email,
      });

      setProfileSuccess('Profil başarıyla güncellendi!');
      setTimeout(() => setProfileSuccess(''), 3000);
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Profil güncellenemedi';
      setProfileError(errorMessage);
    } finally {
      setProfileLoading(false);
    }
  };

  // Şifre değiştirme
  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    // Validasyon
    if (passwordData.newPassword.length < 8) {
      setPasswordError('Yeni şifre en az 8 karakter olmalıdır');
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError('Yeni şifreler eşleşmiyor');
      return;
    }

    if (passwordData.currentPassword === passwordData.newPassword) {
      setPasswordError('Yeni şifre mevcut şifre ile aynı olamaz');
      return;
    }

    setPasswordLoading(true);

    try {
      await api.put('/user/change-password', {
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });

      setPasswordSuccess('Şifre başarıyla değiştirildi!');
      setPasswordData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      setTimeout(() => setPasswordSuccess(''), 3000);
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Şifre değiştirilemedi';
      setPasswordError(errorMessage);
    } finally {
      setPasswordLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '400px' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Yükleniyor...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <nav className="navbar navbar-expand-lg navbar-dark" style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' }}>
        <div className="container-fluid">
          <a className="navbar-brand" href="#">💬 Sohbet Paneli</a>
          <div className="d-flex align-items-center">
            <Link 
              to="/user/profile" 
              className={`btn btn-sm me-2 ${location.pathname === '/user/profile' ? 'btn-light' : 'btn-outline-light'}`}
            >
              👤 Profil
            </Link>
            <Link
              to="/m/chat"
              className={`btn btn-sm me-3 ${location.pathname === '/m/chat' ? 'btn-light' : 'btn-outline-light'}`}
            >
              💬 Sohbet
            </Link>
            <Link
              to="/home"
              className="btn btn-sm btn-outline-light me-3"
            >
              🏠 Ana Sayfa
            </Link>
            <span className="text-white me-3">{user?.fullName || user?.userNumber}</span>
            <button className="btn btn-outline-light btn-sm" onClick={logout}>
              Çıkış
            </button>
          </div>
        </div>
      </nav>

      <div className="container mt-4">
        <h2 className="mb-4">👤 Profil Ayarları</h2>

        <div className="row">
          {/* Profil Bilgileri */}
          <div className="col-md-6 mb-4">
          <div className="card shadow-sm">
            <div className="card-header bg-primary text-white">
              <h5 className="mb-0">📋 Kişisel Bilgiler</h5>
            </div>
            <div className="card-body">
              {profileError && (
                <div className="alert alert-danger" role="alert">
                  {profileError}
                </div>
              )}
              {profileSuccess && (
                <div className="alert alert-success" role="alert">
                  {profileSuccess}
                </div>
              )}

              <form onSubmit={handleProfileUpdate}>
                <div className="mb-3">
                  <label className="form-label fw-bold">Kullanıcı Numarası</label>
                  <input
                    type="text"
                    className="form-control"
                    value={user?.userNumber || ''}
                    disabled
                    readOnly
                  />
                  <small className="text-muted">Kullanıcı numarası değiştirilemez</small>
                </div>

                <div className="mb-3">
                  <label className="form-label fw-bold">Ad Soyad</label>
                  <input
                    type="text"
                    className="form-control"
                    value={profileData.fullName}
                    onChange={(e) => setProfileData({ ...profileData, fullName: e.target.value })}
                    required
                    minLength={3}
                    maxLength={100}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fw-bold">Email</label>
                  <input
                    type="email"
                    className="form-control"
                    value={profileData.email}
                    onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary w-100"
                  disabled={profileLoading}
                >
                  {profileLoading ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                      Güncelleniyor...
                    </>
                  ) : (
                    '💾 Bilgileri Güncelle'
                  )}
                </button>
              </form>
            </div>
          </div>
          </div>

          {/* Şifre Değiştirme */}
          <div className="col-md-6 mb-4">
          <div className="card shadow-sm">
            <div className="card-header bg-success text-white">
              <h5 className="mb-0">🔐 Şifre Değiştir</h5>
            </div>
            <div className="card-body">
              {passwordError && (
                <div className="alert alert-danger" role="alert">
                  {passwordError}
                </div>
              )}
              {passwordSuccess && (
                <div className="alert alert-success" role="alert">
                  {passwordSuccess}
                </div>
              )}

              <form onSubmit={handlePasswordChange}>
                <div className="mb-3">
                  <label className="form-label fw-bold">Mevcut Şifre</label>
                  <input
                    type="password"
                    className="form-control"
                    value={passwordData.currentPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                    required
                    autoComplete="current-password"
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fw-bold">Yeni Şifre</label>
                  <input
                    type="password"
                    className="form-control"
                    value={passwordData.newPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                  <small className="text-muted">
                    En az 8 karakter, 1 büyük harf, 1 küçük harf ve 1 rakam
                  </small>
                </div>

                <div className="mb-3">
                  <label className="form-label fw-bold">Yeni Şifre (Tekrar)</label>
                  <input
                    type="password"
                    className="form-control"
                    value={passwordData.confirmPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-success w-100"
                  disabled={passwordLoading}
                >
                  {passwordLoading ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                      Değiştiriliyor...
                    </>
                  ) : (
                    '🔑 Şifreyi Değiştir'
                  )}
                </button>
              </form>
            </div>
          </div>
          </div>
        </div>

        {/* Bilgi Kartları */}
        <div className="row">
        <div className="col-md-4">
          <div className="card text-center shadow-sm">
            <div className="card-body">
              <h6 className="text-muted">Rol</h6>
              <h4>
                {user?.role === 'admin' ? (
                  <span className="badge bg-danger">👑 Admin</span>
                ) : (
                  <span className="badge bg-primary">👤 Kullanıcı</span>
                )}
              </h4>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card text-center shadow-sm">
            <div className="card-body">
              <h6 className="text-muted">Durum</h6>
              <h4>
                <span className="badge bg-success">✅ Aktif</span>
              </h4>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card text-center shadow-sm">
            <div className="card-body">
              <h6 className="text-muted">Güvenlik</h6>
              <h4>
                <span className="badge bg-info">🔒 Güvenli</span>
              </h4>
            </div>
          </div>
        </div>
        </div>
      </div>
    </>
  );
};

export default Profile;
