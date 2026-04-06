import Navbar from './Navbar';
import { MobileNavProvider } from '../context/MobileNavContext';

/**
 * AppShell — Multi-panel layout wrapper.
 * Desktop: sol navbar + içerik
 * Mobile: header'lardaki hamburger butonu + drawer
 */
const AppShell = ({ children }) => {
  return (
    <MobileNavProvider>
      <div className="flex w-screen h-screen overflow-hidden bg-gray-100 dark:bg-[#0b141a]">
        <Navbar />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {children}
        </main>
      </div>
    </MobileNavProvider>
  );
};

export default AppShell;
