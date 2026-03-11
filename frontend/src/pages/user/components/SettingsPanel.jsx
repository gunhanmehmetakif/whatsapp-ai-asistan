import { ArrowLeft, Monitor, Key, Lock, MessageSquare, Bell, Video, User, LogOut, Smartphone, Database } from 'lucide-react';

const SettingCategory = ({ icon: Icon, title, subtitle, isSelected, onClick }) => {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-4 px-4 py-3 mx-2 my-0.5 rounded-xl transition-all duration-200 ${
        isSelected ? 'bg-gray-300/70 dark:bg-white/[0.15]' : 'hover:bg-gray-200/80 dark:hover:bg-white/10'
      }`}
    >
      <div className={`p-2 rounded-full ${isSelected ? 'bg-emerald-100 dark:bg-emerald-900/30' : 'bg-gray-100 dark:bg-d-search'}`}>
        <Icon className={`w-5 h-5 ${isSelected ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-600 dark:text-d-muted'}`} />
      </div>
      <div className="flex-1 text-left">
        <h3 className="font-medium text-gray-900 dark:text-d-text">{title}</h3>
        <p className="text-xs text-gray-500 dark:text-d-muted mt-0.5">{subtitle}</p>
      </div>
    </button>
  );
};

const SettingsPanel = ({ setViewMode, selectedCategory, setSelectedCategory, user, onLogout }) => {
  const categories = [
    {
      id: 'general',
      icon: Monitor,
      title: 'Genel',
      subtitle: 'Başlat ve kapat, dil',
    },
    {
      id: 'account',
      icon: User,
      title: 'Hesap',
      subtitle: 'Profil bilgileri, email',
    },
    {
      id: 'privacy',
      icon: Lock,
      title: 'Gizlilik',
      subtitle: 'Engellenenler',
    },
    {
      id: 'chats',
      icon: MessageSquare,
      title: 'Sohbetler',
      subtitle: 'Tema, duvar kağıdı, arşiv',
    },
    {
      id: 'notifications',
      icon: Bell,
      title: 'Bildirimler',
      subtitle: 'Mesaj bildirimleri',
    },
    {
      id: 'security',
      icon: Key,
      title: 'Güvenlik',
      subtitle: 'Şifre değiştir',
    },
    {
      id: 'sessions',
      icon: Smartphone,
      title: 'Aktif Oturumlar',
      subtitle: 'Bağlı cihazları yönet',
    },
    {
      id: 'data-management',
      icon: Database,
      title: 'Veri Yönetimi',
      subtitle: 'Verilerimi indir, işlem geçmişi',
    },
  ];

  return (
    <section className="flex flex-col h-full">
      {/* Header */}
      <header className="h-[60px] px-4 flex items-center gap-4 bg-gray-50 dark:bg-d-header shrink-0">
        <button
          onClick={() => setViewMode('chats')}
          className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-d-muted" />
        </button>
        <h1 className="text-xl font-bold text-gray-900 dark:text-d-text">Ayarlar</h1>
      </header>

      {/* Profile Section */}
      <div className="px-6 py-6 border-b border-gray-200 dark:border-d-border">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-2xl">
            {user?.fullName?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <div>
            <h2 className="font-semibold text-lg text-gray-900 dark:text-d-text">{user?.fullName || 'Kullanıcı'}</h2>
            <p className="text-sm text-gray-500 dark:text-d-muted">@{user?.userNumber || 'user'}</p>
          </div>
        </div>
      </div>

      {/* Categories List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar pb-16 md:pb-0">
        {categories.map((category) => (
          <SettingCategory
            key={category.id}
            icon={category.icon}
            title={category.title}
            subtitle={category.subtitle}
            isSelected={selectedCategory === category.id}
            onClick={() => setSelectedCategory(category.id)}
          />
        ))}
        
        {/* Divider */}
        <div className="border-t border-gray-200 dark:border-d-border my-2"></div>
        
        {/* Logout Button */}
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-4 px-6 py-4 transition-all hover:bg-red-50 dark:hover:bg-red-900/20"
        >
          <div className="p-2 rounded-full bg-red-100 dark:bg-red-900/30">
            <LogOut className="w-5 h-5 text-red-600 dark:text-red-400" />
          </div>
          <div className="flex-1 text-left">
            <h3 className="font-medium text-red-600 dark:text-red-400">Çıkış Yap</h3>
            <p className="text-xs text-red-400 dark:text-red-500 mt-0.5">Oturumu sonlandır</p>
          </div>
        </button>

        {/* Version */}
        <div className="px-6 py-3 text-center">
          <span className="text-[11px] text-gray-400 dark:text-gray-600">Kodbox Sohbet v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '?'}</span>
        </div>
      </div>
    </section>
  );
};

export default SettingsPanel;
