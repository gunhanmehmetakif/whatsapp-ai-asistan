import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, ChevronLeft, ChevronRight, LogOut, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MODULE_CONFIG, MODULE_ORDER } from '../config/modules';

const COLLAPSE_KEY = 'navbar:collapsed';

/**
 * Navbar — Multi-panel modül geçiş barı
 * Desktop: Sol tarafta dikey (daraltılabilir)
 * Mobile: Alt tarafta yatay bottom bar
 */
const Navbar = () => {
  const { user, modules, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      // sessiz geç
    }
  }, [collapsed]);

  // Admin tüm modülleri görebilir
  const visibleModuleIds = isAdmin
    ? MODULE_ORDER
    : MODULE_ORDER.filter((id) => modules.includes(id));

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  // ───────── Mobile bottom bar ─────────
  const mobileBar = (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white dark:bg-zinc-900 border-t border-gray-200 dark:border-white/10 flex items-center justify-around px-2 safe-area-pb"
      aria-label="Ana navigasyon"
    >
      <NavLink
        to="/home"
        end
        className={({ isActive }) =>
          `flex flex-col items-center justify-center flex-1 h-full gap-0.5 transition-colors ${
            isActive
              ? 'text-[#19b319]'
              : 'text-zinc-500 dark:text-zinc-400 active:text-[#19b319]'
          }`
        }
      >
        <Home className="w-5 h-5" />
        <span className="text-[10px] font-medium">Ana Sayfa</span>
      </NavLink>

      {visibleModuleIds.map((id) => {
        const m = MODULE_CONFIG[id];
        if (!m) return null;
        const Icon = m.icon;
        return (
          <NavLink
            key={id}
            to={m.path}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 h-full gap-0.5 transition-colors ${
                isActive
                  ? 'text-[#19b319]'
                  : 'text-zinc-500 dark:text-zinc-400 active:text-[#19b319]'
              }`
            }
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium truncate max-w-full px-1">
              {m.label}
            </span>
          </NavLink>
        );
      })}
    </nav>
  );

  // ───────── Desktop sidebar ─────────
  const width = collapsed ? 'w-16' : 'w-56';
  const desktopBar = (
    <nav
      className={`hidden md:flex ${width} h-screen flex-shrink-0 bg-white dark:bg-zinc-900 border-r border-gray-200 dark:border-white/10 flex-col transition-[width] duration-200`}
      aria-label="Ana navigasyon"
    >
      {/* Brand + toggle */}
      <div className="h-14 flex items-center justify-between px-3 border-b border-gray-100 dark:border-white/5">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#19b319]/10 flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-[#19b319]" fill="currentColor" viewBox="0 0 24 24">
                <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z" />
              </svg>
            </div>
            <span className="font-bold text-zinc-800 dark:text-zinc-100 truncate">
              Kodbox
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          title={collapsed ? 'Genişlet' : 'Daralt'}
          aria-label={collapsed ? 'Genişlet' : 'Daralt'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Ana Sayfa */}
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-1">
        <NavLink
          to="/home"
          end
          title={collapsed ? 'Ana Sayfa' : undefined}
          className={({ isActive }) =>
            `flex items-center gap-3 h-11 px-3 rounded-lg transition-colors ${
              isActive
                ? 'bg-[#19b319]/10 text-[#19b319]'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/5'
            }`
          }
        >
          <Home className="w-5 h-5 flex-shrink-0" />
          {!collapsed && <span className="text-sm font-medium truncate">Ana Sayfa</span>}
        </NavLink>

        {/* Modüller */}
        {visibleModuleIds.length > 0 && (
          <>
            {!collapsed && (
              <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Modüller
              </div>
            )}
            {collapsed && <div className="h-px bg-gray-100 dark:bg-white/5 my-2" />}
            {visibleModuleIds.map((id) => {
              const m = MODULE_CONFIG[id];
              if (!m) return null;
              const Icon = m.icon;
              return (
                <NavLink
                  key={id}
                  to={m.path}
                  title={collapsed ? m.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 h-11 px-3 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-[#19b319]/10 text-[#19b319]'
                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/5'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 flex-shrink-0" />
                  {!collapsed && <span className="text-sm font-medium truncate">{m.label}</span>}
                </NavLink>
              );
            })}
          </>
        )}
      </div>

      {/* Footer: profil + çıkış */}
      <div className="border-t border-gray-100 dark:border-white/5 p-2 space-y-1">
        <NavLink
          to="/user/profile"
          title={collapsed ? 'Profil' : undefined}
          className={({ isActive }) =>
            `flex items-center gap-3 h-11 px-3 rounded-lg transition-colors ${
              isActive
                ? 'bg-[#19b319]/10 text-[#19b319]'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/5'
            }`
          }
        >
          <User className="w-5 h-5 flex-shrink-0" />
          {!collapsed && (
            <span className="text-sm font-medium truncate">
              {user?.fullName || user?.full_name || 'Profil'}
            </span>
          )}
        </NavLink>
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? 'Çıkış' : undefined}
          className="w-full flex items-center gap-3 h-11 px-3 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          {!collapsed && <span className="text-sm font-medium">Çıkış</span>}
        </button>
      </div>
    </nav>
  );

  return (
    <>
      {desktopBar}
      {mobileBar}
    </>
  );
};

export default Navbar;
