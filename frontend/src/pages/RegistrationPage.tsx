import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Sparkles, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, validatePassword } from '../api/client';
import { useBackendStatus } from '../hooks/useBackendStatus';
import LanguageSelector from '../components/LanguageSelector';
import GoogleSignInButton from '../components/GoogleSignInButton';
import type { Language } from '../types/music';

function isGmail(email: string) {
  return email.endsWith('@gmail.com') || email.endsWith('@googlemail.com');
}

export default function RegistrationPage() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [language, setLanguage] = useState<Language>('Hindi');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const backendOnline = useBackendStatus();

  const handleGoogle = async (credential: string) => {
    setError('');
    setLoading(true);
    try {
      await loginWithGoogle(credential, language);
      navigate('/choose-mode');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Google sign-in failed'));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail || !password) {
      setError('Name, email, and password are required');
      return;
    }

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address');
      return;
    }

    if (!isGmail(trimmedEmail)) {
      setError('Use a real Gmail address (@gmail.com)');
      return;
    }

    const pwdErr = validatePassword(password);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }

    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await register(trimmedName, trimmedEmail, password, language);
      navigate('/choose-mode');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] flex items-center justify-center relative overflow-hidden auth-mobile-shell bg-[#0a0612]">
      <div className="auth-glow-orb is-alive w-80 h-80 bg-violet-600 -top-24 -right-16" />
      <div className="auth-glow-orb w-64 h-64 bg-pink-600 bottom-0 left-0 opacity-40" style={{ animationDelay: '2s' }} />
      <div className="auth-glow-orb is-alive w-40 h-40 bg-fuchsia-500 top-1/2 left-1/4 opacity-25" style={{ animationDelay: '3.5s' }} />

      <div className="w-full max-w-lg relative z-10 auth-panel-rise px-1">
        <div className="text-center mb-5 sm:mb-6 lg:hidden">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500/40 to-pink-500/30 border border-white/20 flex items-center justify-center shadow-xl shadow-violet-900/40 mb-3">
            <UserPlus size={24} className="text-violet-100" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-300/80 mb-1">
            MoodSync X AI
          </p>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white via-violet-100 to-pink-200 bg-clip-text text-transparent">
            Join MoodSync
          </h1>
        </div>

        <div className="auth-glass-panel p-5 sm:p-8 lg:p-10">
          <div className="hidden lg:block mb-6">
            <div className="flex items-center gap-2 text-pink-300 text-sm mb-2">
              <UserPlus size={16} />
              Join MoodSync
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-1 bg-gradient-to-r from-white to-purple-200 bg-clip-text text-transparent">
              Create your account
            </h1>
          </div>

          <p className="text-white/55 text-sm mb-6 flex items-center gap-1.5">
            <Heart size={14} className="text-pink-400 shrink-0" />
            Use your Gmail · then pick your song language
          </p>

          {backendOnline === false && (
            <p className="text-amber-300 text-xs mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
              Backend offline. Start the server before registering.
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm text-white/70 block mb-1.5">Full name</label>
              <input
                className="auth-field"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>
            <div>
              <label className="text-sm text-white/70 block mb-1.5">Gmail</label>
              <input
                className="auth-field"
                type="email"
                inputMode="email"
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-white/70 block mb-1.5">Password</label>
                <input
                  className="auth-field"
                  type="password"
                  placeholder="8+ chars, A-Z, 0-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>
              <div>
                <label className="text-sm text-white/70 block mb-1.5">Confirm</label>
                <input
                  className="auth-field"
                  type="password"
                  placeholder="Repeat password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>
            </div>

            <LanguageSelector
              value={language}
              onChange={setLanguage}
              label="Preferred song language"
              hint="Pick Hindi, English, Tamil, Korean… Home music icons will show only this language."
            />

            {error && (
              <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <button type="submit" className="auth-submit flex items-center justify-center gap-2" disabled={loading}>
              <Sparkles size={16} />
              {loading ? 'Creating account…' : 'Create Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-white/30 text-xs">
            <div className="h-px flex-1 bg-white/10" />
            or
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <GoogleSignInButton onCredential={handleGoogle} disabled={loading} />
          <p className="mt-3 text-[11px] text-white/40 text-center leading-relaxed">
            Sign up with Google — uses your real Gmail. Google can email you a login alert.
          </p>

          <p className="text-center text-white/50 mt-6 text-sm">
            Already have an account?{' '}
            <Link to="/login" className="text-violet-300 hover:text-violet-200 font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
