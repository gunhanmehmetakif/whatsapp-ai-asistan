import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import ModuleRoute from './components/ModuleRoute';
import AppShell from './components/AppShell';
import VersionBadge from './components/VersionBadge';
import Login from './pages/Login';
import './App.css';
import { useState, useEffect, lazy, Suspense } from 'react';

// Lazy-loaded sayfalar (login bundle'ından ayrılır)
const TestLogin = lazy(() => import('./pages/TestLogin'));
const KvkkAydinlatma = lazy(() => import('./pages/KvkkAydinlatma'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const UserDetail = lazy(() => import('./pages/admin/UserDetail'));
const UserDashboard = lazy(() => import('./pages/user/UserDashboard'));
const Profile = lazy(() => import('./pages/user/Profile'));
const Home = lazy(() => import('./pages/Home'));
const QueueDashboard = lazy(() => import('./pages/queue/QueueDashboard'));
const OrdersDashboard = lazy(() => import('./pages/orders/OrdersDashboard'));

// Sayfa yüklenirken gösterilecek fallback
const PageLoader = () => (
  <div className="h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0b141a]">
    <div className="w-10 h-10 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
  </div>
);

function UpdateToast() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      setShow(true);
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    const interval = setInterval(() => {
      navigator.serviceWorker?.getRegistration().then(reg => reg?.update());
    }, 10 * 60 * 1000);

    return () => {
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      clearInterval(interval);
    };
  }, []);

  if (!show) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] animate-slide-up">
      <div className="flex items-center gap-3 bg-gray-900 dark:bg-gray-800 text-white px-5 py-3 rounded-xl shadow-2xl">
        <span className="text-sm">Yeni güncelleme yüklendi</span>
        <button
          onClick={() => window.location.reload()}
          className="px-3 py-1 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          Yenile
        </button>
      </div>
    </div>
  );
}

// ─── Layout Route: Auth + Socket ─────────────────────────────────────────────
// Giriş yapmış tüm sayfalar bu layout'un altında. SocketProvider TEK SEFER
// oluşur, sayfa geçişlerinde ASLA unmount olmaz → state + listener korunur.
function AuthLayout() {
  const { user, loading } = useAuth();

  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/" replace />;

  return (
    <SocketProvider>
      <Outlet />
    </SocketProvider>
  );
}

// ─── Layout Route: Admin ─────────────────────────────────────────────────────
function AdminLayout() {
  const { user } = useAuth();
  if (user?.role !== 'admin') return <Navigate to="/home" replace />;
  return <Outlet />;
}

// ─── Layout Route: Shell (Navbar + AppShell) ─────────────────────────────────
function ShellLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* ─── Public ──────────────────────────────────────────── */}
            <Route path="/" element={<Login />} />
            <Route path="/test" element={<TestLogin />} />
            <Route path="/kvkk-aydinlatma" element={<KvkkAydinlatma />} />

            {/* ─── Auth Required (TEK SocketProvider) ──────────────── */}
            <Route element={<AuthLayout />}>

              {/* Shell'li sayfalar (Navbar + AppShell) */}
              <Route element={<ShellLayout />}>
                <Route path="/home" element={<Home />} />
                <Route path="/user/profile" element={<Profile />} />

                {/* Modül route'ları */}
                <Route path="/m/chat" element={<ModuleRoute moduleId="chat"><UserDashboard /></ModuleRoute>} />
                <Route path="/m/queue" element={<ModuleRoute moduleId="queue"><QueueDashboard /></ModuleRoute>} />
                <Route path="/m/orders" element={<ModuleRoute moduleId="orders"><OrdersDashboard /></ModuleRoute>} />
              </Route>

              {/* Admin sayfaları (kendi layout'u, shell yok) */}
              <Route element={<AdminLayout />}>
                <Route path="/admin/dashboard" element={<AdminDashboard />} />
                <Route path="/admin/users/:id" element={<UserDetail />} />
              </Route>
            </Route>

            {/* ─── Geriye uyumluluk ────────────────────────────────── */}
            <Route path="/user/dashboard" element={<Navigate to="/m/chat" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <UpdateToast />
        <VersionBadge />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
