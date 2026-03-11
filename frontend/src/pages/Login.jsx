import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../config/api';

const Login = () => {
  const [formData, setFormData] = useState({
    userNumber: localStorage.getItem('rememberedUserNumber') || '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(!!localStorage.getItem('rememberedUserNumber'));
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotPasswordData, setForgotPasswordData] = useState('');
  const [forgotPasswordLoading, setForgotPasswordLoading] = useState(false);
  const [forgotPasswordMessage, setForgotPasswordMessage] = useState('');
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const navigate = useNavigate();
  const { login, user, loading: authLoading } = useAuth();

  // Kullanıcı zaten giriş yapmışsa dashboard'a yönlendir
  useEffect(() => {
    if (!authLoading && user) {
      if (user.role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else {
        navigate('/user/dashboard', { replace: true });
      }
    }
  }, [user, authLoading, navigate]);

  // Geri sayım sayacı
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds(prev => {
        if (prev <= 1) {
          setError('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    // Kullanıcı numarası sadece rakam ve 6 karakter
    if (name === 'userNumber') {
      const numericValue = value.replace(/\D/g, '').slice(0, 6);
      setFormData({
        ...formData,
        [name]: numericValue,
      });
    } else {
      setFormData({
        ...formData,
        [name]: value,
      });
    }
    
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Validasyon
    if (formData.userNumber.length !== 6) {
      setError('Kullanıcı numarası 6 haneli olmalıdır');
      setLoading(false);
      return;
    }

    if (!formData.password) {
      setError('Şifre gereklidir');
      setLoading(false);
      return;
    }

    try {
      const user = await login(formData.userNumber, formData.password);
      
      // Beni Hatırla işaretliyse kullanıcı numarasını kaydet
      if (rememberMe) {
        localStorage.setItem('rememberedUserNumber', formData.userNumber);
      } else {
        localStorage.removeItem('rememberedUserNumber');
      }
      
      // İlk girişse modal açılacak, değilse dashboard'a git
      if (user.role === 'admin') {
        navigate('/admin/dashboard');
      } else {
        navigate('/user/dashboard');
      }
    } catch (err) {
      console.error('Login error:', err);
      // Hesap kilitlendi (429)
      if (err.response?.status === 429 && err.response?.data?.remainingSeconds) {
        setLockoutSeconds(err.response.data.remainingSeconds);
        setError(err.response.data.error);
      } else {
        const errorMessage = err.response?.data?.error || err.message || 'Giriş başarısız. Lütfen tekrar deneyin.';
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setForgotPasswordLoading(true);
    setForgotPasswordMessage('');

    if (!forgotPasswordData.trim()) {
      setForgotPasswordMessage('Lütfen kullanıcı numarası veya email giriniz');
      setForgotPasswordLoading(false);
      return;
    }

    try {
      const response = await api.post('/auth/forgot-password', {
        identifier: forgotPasswordData.trim()
      });
      
      setForgotPasswordMessage('✅ Şifre sıfırlama maili gönderildi! Lütfen mailinizi kontrol edin.');
      setForgotPasswordData('');
      
      setTimeout(() => {
        setShowForgotPassword(false);
        setForgotPasswordMessage('');
      }, 3000);
    } catch (err) {
      const errorMsg = err.response?.data?.error || 'Bir hata oluştu';
      setForgotPasswordMessage('❌ ' + errorMsg);
    } finally {
      setForgotPasswordLoading(false);
    }
  };

  // Auth yüklenirken spinner: token kontrolü tamamlanana kadar form gösterme
  if (authLoading) {
    return (
      <div className="bg-[#f6f8f6] dark:bg-[#112111] h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#19b319]/30 border-t-[#19b319] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="bg-[#f6f8f6] dark:bg-[#112111] h-screen flex flex-col font-sans transition-colors duration-200 overflow-y-auto" style={{ fontSize: '16px' }}>
      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[440px] bg-white dark:bg-zinc-900 shadow-2xl rounded-2xl border border-gray-100 dark:border-white/5 overflow-hidden my-4">
          <div className="p-6 sm:p-8">
            {/* Logo & Header */}
            <div className="flex flex-col items-center mb-6">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#19b319]/10 rounded-full flex items-center justify-center mb-4 sm:mb-5">
                <svg className="w-10 h-10 sm:w-12 sm:h-12 text-[#19b319]" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/>
                </svg>
              </div>
              <h2 className="text-zinc-900 dark:text-zinc-100 text-xl sm:text-2xl font-bold text-center">
                {showForgotPassword ? 'Şifremi Unuttum' : 'Kullanıcı numaranız ile giriş yapın'}
              </h2>
              <p className="text-zinc-500 dark:text-zinc-400 text-sm text-center mt-2">
                {showForgotPassword 
                  ? 'Kullanıcı numaranızı veya kayıtlı email adresinizi girin'
                  : 'Mesajlarınıza erişmek için bilgilerinizi girin'
                }
              </p>
            </div>

            {!showForgotPassword ? (
              // Login Form
              <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                <div>
                  <label className="block mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                    Kullanıcı Numarası
                  </label>
                  <div className="relative">
                    <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <input
                      type="text"
                      name="userNumber"
                      value={formData.userNumber}
                      onChange={handleChange}
                      className="w-full h-12 sm:h-14 pl-12 pr-4 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-[#19b319] focus:ring-2 focus:ring-[#19b319]/20 transition-all placeholder:text-zinc-400 outline-none text-center text-lg sm:text-xl tracking-[0.5rem]"
                      placeholder="######"
                      maxLength={6}
                      required
                      autoComplete="username"
                    />
                  </div>
                  <small className="text-zinc-500 dark:text-zinc-400 text-xs mt-1 block text-center">
                    6 haneli kullanıcı numaranızı girin
                  </small>
                </div>

                <div>
                  <label className="block mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                    Şifre
                  </label>
                  <div className="relative">
                    <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      className="w-full h-12 sm:h-14 pl-12 pr-12 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-[#19b319] focus:ring-2 focus:ring-[#19b319]/20 transition-all placeholder:text-zinc-400 outline-none"
                      placeholder="Şifrenizi girin"
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#19b319] transition-colors"
                    >
                      {showPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-5 h-5 rounded border-gray-300 dark:border-white/10 text-[#19b319] focus:ring-[#19b319] focus:ring-offset-0 dark:bg-zinc-800 cursor-pointer"
                    />
                    <span className="ml-2 text-sm text-zinc-600 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors">
                      Beni Hatırla
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgotPassword(true)}
                    className="text-sm font-semibold text-[#19b319] hover:underline"
                  >
                    Şifremi Unuttum
                  </button>
                </div>

                {error && (
                  <div className={`${lockoutSeconds > 0 ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'} border px-4 py-3 rounded-lg text-sm`}>
                    {lockoutSeconds > 0 ? (
                      <div className="flex items-center gap-3">
                        <div className="flex-shrink-0 w-12 h-10 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                          <span className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                            {Math.floor(lockoutSeconds / 60)}:{String(lockoutSeconds % 60).padStart(2, '0')}
                          </span>
                        </div>
                        <div>
                          <p className="font-semibold">⛔ Hesap geçici olarak kilitlendi</p>
                          <p className="text-xs mt-0.5 opacity-80">{Math.floor(lockoutSeconds / 60)} dk {lockoutSeconds % 60} sn sonra tekrar deneyebilirsiniz</p>
                        </div>
                      </div>
                    ) : (
                      <><strong className="font-semibold">❌ Hata:</strong> {error}</>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || formData.userNumber.length !== 6 || lockoutSeconds > 0}
                  className="w-full h-12 sm:h-14 bg-[#19b319] text-white font-bold rounded-lg hover:bg-[#19b319]/90 active:scale-[0.98] transition-all shadow-lg shadow-[#19b319]/20 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
                >
                  {loading ? (
                    <span className="flex items-center justify-center">
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Giriş yapılıyor...
                    </span>
                  ) : (
                    'Giriş Yap'
                  )}
                </button>

                <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center mt-3 leading-relaxed">
                  Giriş yaparak kişisel verilerinizin 6698 sayılı KVKK kapsamında işleneceğini kabul etmiş olursunuz.{' '}
                  <a href="/kvkk-aydinlatma" target="_blank" className="text-[#19b319] hover:underline">Aydınlatma Metni</a>
                </p>
              </form>
            ) : (
              // Forgot Password Form
              <form onSubmit={handleForgotPassword} className="space-y-4 sm:space-y-5">
                <div className="mb-4 flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-full bg-[#19b319]/10 mx-auto">
                  <svg className="w-12 h-12 text-[#19b319]" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/>
                  </svg>
                </div>

                <div>
                  <label className="block mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                    Kullanıcı Numarası veya Email
                  </label>
                  <div className="relative">
                    <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <input
                      type="text"
                      value={forgotPasswordData}
                      onChange={(e) => setForgotPasswordData(e.target.value)}
                      className="w-full h-12 sm:h-14 pl-12 pr-4 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-[#19b319] focus:ring-2 focus:ring-[#19b319]/20 transition-all placeholder:text-zinc-400 outline-none"
                      placeholder="123456 veya email@example.com"
                      required
                    />
                  </div>
                </div>

                {forgotPasswordMessage && (
                  <div className={`px-4 py-3 rounded-lg text-sm ${
                    forgotPasswordMessage.startsWith('✅')
                      ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400'
                      : 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
                  }`}>
                    {forgotPasswordMessage}
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  <button
                    type="submit"
                    disabled={forgotPasswordLoading}
                    className="w-full h-11 sm:h-12 bg-[#19b319] text-white font-bold rounded-lg hover:bg-[#19b319]/90 active:scale-[0.98] transition-all shadow-lg shadow-[#19b319]/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {forgotPasswordLoading ? (
                      <span className="flex items-center justify-center">
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Gönderiliyor...
                      </span>
                    ) : (
                      'Şifre Sıfırlama Maili Gönder'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPassword(false);
                      setForgotPasswordMessage('');
                      setForgotPasswordData('');
                    }}
                    className="w-full h-11 sm:h-12 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold rounded-lg active:scale-[0.98] transition-all"
                  >
                    İptal
                  </button>
                </div>
              </form>
            )}

            {!showForgotPassword && (
              <div className="mt-6 pt-5 border-t border-gray-100 dark:border-white/5 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Yardıma mı ihtiyacınız var?{' '}
                  <a 
                    href="https://wa.me/905000000000?text=Merhaba,%20giriş%20sayfasında%20yardıma%20ihtiyacım%20var" 
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#19b319] font-semibold hover:underline inline-flex items-center gap-1"
                  >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                    </svg>
                    WhatsApp Destek
                  </a>
                </p>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 sm:py-6 text-center text-zinc-400 text-xs">
        <p>© 2024 <span className="font-semibold text-zinc-500 dark:text-zinc-300">Kodbox</span>. Tüm hakları saklıdır.</p>
        <div className="mt-2 flex justify-center gap-4 flex-wrap">
          <a href="/kvkk-aydinlatma" target="_blank" className="hover:text-[#19b319] transition-colors">KVKK Aydınlatma</a>
          <span>•</span>
          <a href="/gizlilik-politikasi" target="_blank" className="hover:text-[#19b319] transition-colors">Gizlilik Politikası</a>
          <span>•</span>
          <a href="/kullanim-kosullari" target="_blank" className="hover:text-[#19b319] transition-colors">Kullanım Koşulları</a>
          <span>•</span>
          <a 
            href="https://wa.me/905000000000" 
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#19b319] transition-colors inline-flex items-center gap-1"
          >
            İletişim
          </a>
        </div>
      </footer>

      {/* Bottom Gradient */}
      <div className="fixed bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#19b319] to-transparent opacity-30"></div>
    </div>
  );
};

export default Login;
