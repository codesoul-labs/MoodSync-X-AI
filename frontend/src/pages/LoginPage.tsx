import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Music2, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppMode } from '../context/ModeContext';
import { getApiErrorMessage } from '../api/client';
import { useBackendStatus } from '../hooks/useBackendStatus';
import { getAppSettings } from '../lib/appSettings';
import GoogleSignInButton from '../components/GoogleSignInButton';

export default function LoginPage() {
  const { login, loginWithGoogle, logout, token, user, loading: authLoading } = useAuth();
  const { setMode } = useAppMode();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const backendOnline = useBackendStatus();

  const finishLogin = (nextUser: { isAdmin?: boolean }) => {
    if (nextUser.isAdmin) {
      logout();
      setError('Admin accounts sign in at the Admin portal.');
      return;
    }
    const prefs = getAppSettings();
    if (prefs.defaultMode === 'mood' || prefs.defaultMode === 'music') {
      setMode(prefs.defaultMode, true);
      navigate(prefs.defaultMode === 'music' ? '/music' : '/mood-sync');
    } else {
      navigate('/choose-mode');
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center relative overflow-hidden auth-mobile-shell">
        <div className="auth-glow-orb is-alive w-72 h-72 bg-violet-600 -top-16 -left-10" />
        <div className="auth-glow-orb w-56 h-56 bg-fuchsia-600 bottom-0 right-0" />
        <div className="relative z-10 text-white/70 text-sm">Loading…</div>
      </div>
    );
  }

  if (token && user) {
    if (user.isAdmin) return <Navigate to="/admin" replace />;
    return <Navigate to="/choose-mode" replace />;
  }

  const handleUserLogin = async (e: React.FormEvent) => {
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
      finishLogin(nextUser);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Invalid email or password'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async (credential: string) => {
    setError('');
    setLoading(true);
    try {
      const nextUser = await loginWithGoogle(credential);
      finishLogin(nextUser);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Google sign-in failed'));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex text-white relative overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse 120% 80% at 50% -10%, rgba(124,58,237,0.55), transparent 55%), radial-gradient(ellipse 90% 60% at 100% 100%, rgba(219,39,119,0.35), transparent 50%), radial-gradient(ellipse 70% 50% at 0% 80%, rgba(59,130,246,0.18), transparent 45%), #0a0612',
      }}
    >
      {/* Shared atmosphere — visible on mobile + desktop form side */}
      <div className="pointer-events-none absolute inset-0 lg:left-[46%]">
        <div className="auth-glow-orb is-alive w-[22rem] h-[22rem] bg-violet-600 -top-24 -left-16 opacity-55" />
        <div className="auth-glow-orb is-alive w-72 h-72 bg-fuchsia-600 bottom-[-4rem] right-[-3rem] opacity-45" style={{ animationDelay: '2s' }} />
        <div className="auth-glow-orb is-alive w-48 h-48 bg-sky-500 top-1/3 right-1/4 opacity-30" style={{ animationDelay: '4s' }} />
      </div>

      {/* Brand panel — desktop */}
      <aside className="hidden lg:flex lg:w-[46%] relative overflow-hidden flex-col justify-between p-12 xl:p-14 shrink-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 20% 30%, rgba(124,58,237,0.5), transparent 55%), radial-gradient(ellipse 70% 50% at 80% 80%, rgba(219,39,119,0.32), transparent 50%), linear-gradient(165deg, #1a0b2e 0%, #0a0612 100%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage:
              'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23ffffff\' fill-opacity=\'1\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-violet-500/35 border border-violet-300/40 flex items-center justify-center shadow-lg shadow-violet-900/40">
            <Music2 size={22} className="text-violet-100" />
          </div>
          <span className="text-lg font-semibold tracking-tight">MoodSync X AI</span>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="text-4xl xl:text-5xl font-semibold leading-tight tracking-tight">
            Your mood.
            <br />
            Your music.
          </h1>
          <p className="mt-4 text-white/55 text-base leading-relaxed">
            Sign in to continue — mood tracking, playlists, and music in your language.
          </p>
        </div>

        <p className="relative z-10 text-xs text-white/35">© MoodSync X AI</p>
      </aside>

      {/* Form */}
      <main className="flex-1 flex flex-col justify-center relative z-10 auth-mobile-shell px-4 sm:px-8 md:px-12 py-8 lg:py-10 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-[420px] mx-auto auth-panel-rise my-auto">
          {/* Mobile brand hero */}
          <div className="lg:hidden mb-7 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500/40 to-fuchsia-500/30 border border-white/20 flex items-center justify-center shadow-xl shadow-violet-900/50 mb-4">
              <Music2 size={26} className="text-violet-100" />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-violet-300/80 mb-1.5">
              MoodSync X AI
            </p>
            <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white via-violet-100 to-fuchsia-200 bg-clip-text text-transparent">
              Welcome back
            </h1>
            <p className="text-sm text-white/50 mt-2 flex items-center justify-center gap-1.5">
              <Sparkles size={14} className="text-violet-300" />
              Your mood. Your music.
            </p>
          </div>

          <div className="auth-glass-panel p-5 sm:p-7 lg:p-8">
            <div className="hidden lg:block mb-6">
              <h2 className="text-2xl font-semibold tracking-tight">Log in</h2>
              <p className="text-sm text-white/45 mt-1.5">
                Enter your email and password to continue.
              </p>
            </div>

            <div className="lg:hidden mb-5">
              <h2 className="text-lg font-semibold">Sign in</h2>
              <p className="text-xs text-white/45 mt-1">Use your MoodSync account</p>
            </div>

            {backendOnline === false && (
              <p className="text-amber-300 text-xs mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                Server unreachable. Start the backend, then try again.
              </p>
            )}

            <form onSubmit={handleUserLogin} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm text-white/70 mb-1.5">
                  Email
                </label>
                <input
                  id="login-email"
                  className="auth-field"
                  type="email"
                  inputMode="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm text-white/70 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    className="auth-field pr-12"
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
                  {error}{' '}
                  {error.toLowerCase().includes('admin') ? (
                    <Link to="/admin/login" className="text-amber-300 underline underline-offset-2">
                      Open Admin portal
                    </Link>
                  ) : null}
                </p>
              ) : null}

              <button type="submit" className="auth-submit mt-1" disabled={loading}>
                {loading ? 'Signing in…' : 'Continue'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-white/30 text-xs">
              <div className="h-px flex-1 bg-white/10" />
              or
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <GoogleSignInButton onCredential={handleGoogle} disabled={loading} />
            <p className="mt-3 text-[11px] text-white/40 text-center leading-relaxed">
              Continues with your Gmail. Google may email you a security alert for new sign-ins — same as other apps.
            </p>

            <p className="mt-6 text-sm text-white/50 text-center">
              Don&apos;t have an account?{' '}
              <Link to="/register" className="text-violet-300 hover:text-violet-200 font-medium">
                Create one
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
