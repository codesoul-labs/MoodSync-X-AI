import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppMode } from '../context/ModeContext';

export default function HomePage() {
  const { token, user, loading } = useAuth();
  const { hasChosenMode, homePath } = useAppMode();

  if (loading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center">
        <div className="glass p-8 text-center">Loading MoodSync...</div>
      </div>
    );
  }

  if (token && user) {
    if (user.isAdmin) return <Navigate to="/admin" replace />;
    if (!hasChosenMode) return <Navigate to="/choose-mode" replace />;
    return <Navigate to={homePath} replace />;
  }

  return <Navigate to="/login" replace />;
}

export function NotFoundRedirect() {
  return <Navigate to="/login" replace />;
}
