import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import api from '../../../config/api';

export const useSettings = () => {
  const { user, setUser } = useAuth();

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState('profile');
  const [profileData, setProfileData] = useState({ fullName: '', email: '', tel: '' });
  const [passwordData, setPasswordData] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  const handleOpenSettings = async () => {
    setShowSettingsModal(true);
    setSettingsTab('profile');
    try {
      const response = await api.get('/user/profile');
      setProfileData({
        fullName: response.data.full_name || '',
        email: response.data.email || '',
        tel: response.data.tel || '',
      });
    } catch (error) {
      console.error('Profil yükleme hatası:', error);
    }
  };

  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileLoading(true);
    try {
      const response = await api.put('/user/profile', {
        fullName: profileData.fullName,
        email: profileData.email,
        tel: profileData.tel,
      });
      setUser({
        ...user,
        fullName: response.data.user.full_name,
        email: response.data.user.email,
        tel: response.data.user.tel,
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

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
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
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordSuccess(''), 3000);
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Şifre değiştirilemedi';
      setPasswordError(errorMessage);
    } finally {
      setPasswordLoading(false);
    }
  };

  return {
    showSettingsModal,
    setShowSettingsModal,
    settingsTab,
    setSettingsTab,
    profileData,
    setProfileData,
    passwordData,
    setPasswordData,
    profileError,
    profileSuccess,
    profileLoading,
    passwordError,
    passwordSuccess,
    passwordLoading,
    handleOpenSettings,
    handleProfileUpdate,
    handlePasswordChange,
    user,
  };
};
