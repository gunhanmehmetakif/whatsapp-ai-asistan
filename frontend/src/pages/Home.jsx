import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MODULE_CONFIG, MODULE_ORDER } from '../config/modules';
import MobileMenuButton from '../components/MobileMenuButton';

/**
 * Home — Modül seçim ekranı
 * Kullanıcıya atanmış modüller kart olarak listelenir.
 */
const Home = () => {
  const { user, modules, isAdmin } = useAuth();

  const visibleModuleIds = isAdmin
    ? MODULE_ORDER
    : MODULE_ORDER.filter((id) => modules.includes(id));

  const greeting = user?.fullName || user?.full_name || user?.userNumber || 'Kullanıcı';

  return (
    <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0b141a]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Header */}
        <div className="mb-8 sm:mb-12">
          <div className="flex items-center gap-2 mb-2 md:mb-0">
            <MobileMenuButton />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100">
            Merhaba, {greeting} 👋
          </h1>
          <p className="mt-2 text-sm sm:text-base text-zinc-500 dark:text-zinc-400">
            Başlamak için bir modül seçin.
          </p>
        </div>

        {/* Modül kartları */}
        {visibleModuleIds.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/10 p-8 text-center">
            <p className="text-zinc-600 dark:text-zinc-400">
              Henüz size atanmış bir modül yok. Lütfen yöneticinizle iletişime geçin.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {visibleModuleIds.map((id) => {
              const m = MODULE_CONFIG[id];
              if (!m) return null;
              const Icon = m.icon;
              return (
                <Link
                  key={id}
                  to={m.path}
                  className="group relative overflow-hidden bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/10 p-6 hover:border-[#19b319]/40 hover:shadow-lg transition-all"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-[#19b319]/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Icon className="w-6 h-6 text-[#19b319]" />
                    </div>
                    <ArrowRight className="w-5 h-5 text-zinc-300 dark:text-zinc-600 group-hover:text-[#19b319] group-hover:translate-x-1 transition-all" />
                  </div>
                  <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                    {m.label}
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    {m.description}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Home;
