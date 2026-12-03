import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../api/client';
import { useBackendStatus } from '../hooks/useBackendStatus';

export default function AdminLoginPage() {
  const { login, logout, token, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const backendOnline = useBackendStatus();

  if (authLoading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center relative overflow-hidden auth-mobile-shell bg-[#0c0a09]">
        <div className="auth-glow-orb is-alive w-72 h-72 bg-amber-600 -top-16 -left-10 opacity-40" />
        <div className="auth-glow-orb w-56 h-56 bg-orange-700 bottom-0 right-0 opacity-30" />
        <div className="relative z-10 text-white/70 text-sm">Loading…</div>
      </div>
    );
  }

  if (token && user) {
    if (user.isAdmin) return <Navigate to="/admin" replace />;
    return <Navigate to="/choose-mode" replace />;
  }

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError('Email and password are required');
      return;
    }
    setLoading(true);
    try {
      const nextUser = await login(trimmedEmail, password);
      if (!nextUser.isAdmin) {
        logout();
        setError('This account is not authorized for Admin.');
        return;
      }
      navigate('/admin');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Invalid credentials'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex text-white relative overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse 120% 80% at 50% -10%, rgba(217,119,6,0.45), transparent 55%), radial-gradient(ellipse 90% 60% at 100% 100%, rgba(234,88,12,0.28), transparent 50%), #0c0a09',
      }}
    >
      <div className="pointer-events-none absolute inset-0 lg:left-[42%]">
        <div className="auth-glow-orb is-alive w-[20rem] h-[20rem] bg-amber-600 -top-20 -left-12 opacity-45" />
        <div className="auth-glow-orb is-alive w-64 h-64 bg-orange-700 bottom-[-3rem] right-[-2rem] opacity-35" style={{ animationDelay: '2s' }} />
      </div>

      <aside className="hidden lg:flex lg:w-[42%] relative overflow-hidden flex-col justify-between p-12 shrink-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 55% at 30% 20%, rgba(180,83,9,0.4), transparent 55%), radial-gradient(ellipse 60% 45% at 70% 85%, rgba(146,64,14,0.25), transparent 50%), linear-gradient(165deg, #1c1410 0%, #0c0a09 100%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/25 border border-amber-400/40 flex items-center justify-center shadow-lg shadow-amber-950/50">
            <Shield size={22} className="text-amber-100" />
          </div>
          <div>
            <p className="text-sm font-semibold">MoodSync Admin</p>
            <p className="text-[11px] text-white/40 uppercase tracking-wider">Control plane</p>
          </div>
        </div>
        <div className="relative z-10 max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight leading-snug">Staff access only</h1>
          <p className="mt-3 text-sm text-white/50 leading-relaxed">
            Manage users, activity, and platform health. Separate from the member app.
          </p>
        </div>
        <p className="relative z-10 text-xs text-white/30">Authorized personnel</p>
      </aside>

      <main className="flex-1 flex flex-col justify-center relative z-10 auth-mobile-shell px-4 sm:px-8 md:px-12 py-8 lg:py-10 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-[420px] mx-auto auth-panel-rise my-auto">
          <div className="lg:hidden mb-7 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/35 to-orange-600/25 border border-amber-400/30 flex items-center justify-center shadow-xl shadow-amber-950/50 mb-4">
              <Shield size={26} className="text-amber-100" />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300/80 mb-1.5">
              Control plane
            </p>
            <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white via-amber-100 to-orange-200 bg-clip-text text-transparent">
              Admin portal
            </h1>
            <p className="text-sm text-white/50 mt-2">Staff sign-in · separate from the app</p>
          </div>

          <div className="auth-glass-panel p-5 sm:p-7 lg:p-8 border-amber-500/20">
            <div className="hidden lg:block mb-6">
              <h2 className="text-2xl font-semibold tracking-tight">Admin sign in</h2>
              <p className="text-sm text-white/45 mt-1.5">Use your administrator credentials.</p>
            </div>

            <div className="lg:hidden mb-5">
              <h2 className="text-lg font-semibold">Sign in</h2>
              <p className="text-xs text-white/45 mt-1">Administrator credentials only</p>
            </div>

            {backendOnline === false && (
              <p className="text-amber-300 text-xs mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                Server unreachable. Start the backend, then try again.
              </p>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4" noValidate>
              <div>
                <label htmlFor="admin-email" className="block text-sm text-white/70 mb-1.5">
                  Email
                </label>
                <input
                  id="admin-email"
                  className="auth-field auth-field-admin"
                  type="email"
                  inputMode="email"
                  placeholder="admin@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm text-white/70 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    className="auth-field auth-field-admin pr-12"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/45 hover:text-white/80"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error ? (
                <p className="text-red-400 text-sm" role="alert">
                  {error}
                </p>
              ) : null}

              <button type="submit" className="auth-submit auth-submit-admin mt-1" disabled={loading}>
                {loading ? 'Verifying…' : 'Sign in to Admin'}
              </button>
            </form>

            <p className="mt-6 text-sm text-white/45 text-center">
              Member account?{' '}
              <Link to="/login" className="text-violet-300 hover:text-violet-200 font-medium">
                User login
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
