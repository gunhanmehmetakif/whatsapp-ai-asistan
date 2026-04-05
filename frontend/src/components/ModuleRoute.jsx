import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * ModuleRoute — belirli bir modüle erişim yetkisi olanları geçirir.
 * Yetkisiz → /home'a yönlendir
 * Giriş yapmamış → /'a yönlendir
 */
const ModuleRoute = ({ moduleId, children }) => {
  const { user, loading, hasModule } = useAuth();

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0b141a]">
        <div className="w-10 h-10 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  if (!hasModule(moduleId)) {
    return <Navigate to="/home" replace />;
  }

  return children;
};

export default ModuleRoute;
