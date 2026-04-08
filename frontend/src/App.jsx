import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import ProtectedRoute from './components/ProtectedRoute';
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
    // Service Worker güncellendiğinde bildir
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      setShow(true);
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    // Her 10 dakikada bir SW güncelleme kontrolü (tab açık kalsa bile)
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

// SocketProvider sarmalı — sadece korumalı route'larda aktif
function ProtectedWithSocket({ children, requireAdmin = false }) {
  return (
    <SocketProvider>
      <ProtectedRoute requireAdmin={requireAdmin}>
        {children}
      </ProtectedRoute>
    </SocketProvider>
  );
}

// Multi-panel shell sarmalı — navbar + içerik, belirli bir modüle yetki kontrolü
function ShelledModule({ moduleId, children }) {
  return (
    <ProtectedWithSocket>
      <ModuleRoute moduleId={moduleId}>
        <AppShell>{children}</AppShell>
      </ModuleRoute>
    </ProtectedWithSocket>
  );
}

// Modülsüz ama shell'li sayfa (Home, Profile)
function Shelled({ children }) {
  return (
    <ProtectedWithSocket>
      <AppShell>{children}</AppShell>
    </ProtectedWithSocket>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/test" element={<TestLogin />} />
            <Route path="/kvkk-aydinlatma" element={<KvkkAydinlatma />} />

            {/* Ana sayfa — modül seçim ekranı */}
            <Route
              path="/home"
              element={
                <Shelled>
                  <Home />
                </Shelled>
              }
            />

            {/* Modüller */}
            <Route
              path="/m/chat"
              element={
                <ShelledModule moduleId="chat">
                  <UserDashboard />
                </ShelledModule>
              }
            />
            <Route
              path="/m/queue"
              element={
                <ShelledModule moduleId="queue">
                  <QueueDashboard />
                </ShelledModule>
              }
            />
            <Route
              path="/m/orders"
              element={
                <ShelledModule moduleId="orders">
                  <OrdersDashboard />
                </ShelledModule>
              }
            />

            {/* Admin — kendi layout'u, shell yok */}
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedWithSocket requireAdmin={true}>
                  <AdminDashboard />
                </ProtectedWithSocket>
              }
            />
            <Route
              path="/admin/users/:id"
              element={
                <ProtectedWithSocket requireAdmin={true}>
                  <UserDetail />
                </ProtectedWithSocket>
              }
            />

            {/* Profil & Ayarlar */}
            <Route
              path="/user/profile"
              element={
                <Shelled>
                  <Profile />
                </Shelled>
              }
            />

            {/* Geriye uyumluluk: eski URL'leri yeni yapıya yönlendir */}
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
