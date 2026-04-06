import { Menu } from 'lucide-react';
import { useMobileNav } from '../context/MobileNavContext';

/**
 * Hamburger menü butonu — sayfa header'larına yerleştirilir.
 * Sadece mobilde görünür (md:hidden).
 */
const MobileMenuButton = ({ className = '' }) => {
  const { open } = useMobileNav();

  return (
    <button
      type="button"
      onClick={open}
      className={`md:hidden p-2 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors ${className}`}
      aria-label="Menüyü aç"
    >
      <Menu className="w-5 h-5 text-gray-600 dark:text-d-muted" />
    </button>
  );
};

export default MobileMenuButton;
