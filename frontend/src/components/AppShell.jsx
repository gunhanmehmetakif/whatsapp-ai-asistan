import Navbar from './Navbar';

/**
 * AppShell — Multi-panel layout wrapper.
 * Desktop: sol navbar + içerik
 * Mobile: sol üst hamburger menü + drawer
 */
const AppShell = ({ children }) => {
  return (
    <div className="flex w-screen h-screen overflow-hidden bg-gray-100 dark:bg-[#0b141a]">
      <Navbar />
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
        {children}
      </main>
    </div>
  );
};

export default AppShell;
