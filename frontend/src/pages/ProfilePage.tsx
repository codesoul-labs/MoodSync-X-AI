import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ChevronRight,
  Flame,
  Heart,
  ListMusic,
  LogOut,
  Music2,
  RefreshCw,
  Save,
  Search,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import api, { getApiErrorMessage, MOOD_EMOJI, validatePassword, type Mood } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useAppMode } from '../context/ModeContext';
import {
  getAppSettings,
  saveAppSettings,
  type AppSettings,
  type AudioQuality,
} from '../lib/appSettings';
import { normalizeProfileBundle, type ProfileBundle } from '../lib/profileApi';
import LanguageSelector from '../components/LanguageSelector';
import { type Language } from '../types/music';

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || '?'
  );
}

function formatMemberSince(iso?: string | null) {
  if (!iso) return 'Recently joined';
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatMoodLabel(mood: string) {
  return mood.charAt(0) + mood.slice(1).toLowerCase();
}

function ProfileSkeleton() {
  return (
    <div className="w-full min-w-0 space-y-5 lg:-mx-2 lg:px-2 animate-pulse">
      <div className="h-52 sm:h-64 rounded-2xl bg-white/5" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl bg-white/5" />
        ))}
      </div>
      <div className="h-72 rounded-xl bg-white/5" />
    </div>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm text-white/55 block mb-2">
        {label}
      </label>
      {children}
    </div>
  );
}

const inputClass =
  'w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/12 text-white placeholder:text-white/35 text-sm outline-none focus:border-violet-400/50 focus:bg-white/[0.08] transition';

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const { mode } = useAppMode();
  const navigate = useNavigate();
  const isMusic = mode === 'music';

  const [bundle, setBundle] = useState<ProfileBundle | null>(null);
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<Language>('English');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [settings, setSettings] = useState<AppSettings>(() => getAppSettings());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/profile');
      const normalized = normalizeProfileBundle(data);
      if (!normalized) {
        setError('Unexpected profile response from server');
        setBundle(null);
        return;
      }
      setBundle(normalized);
      setName(normalized.user.name);
      setLanguage((normalized.user.preferredLanguage as Language) || 'English');
    } catch (err) {
      setBundle(null);
      setError(getApiErrorMessage(err, 'Could not load profile'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!bundle) return false;
    const nameChanged = name.trim() !== bundle.user.name;
    const langChanged = language !== (bundle.user.preferredLanguage || 'English');
    const passwordChanged = password.length > 0;
    return nameChanged || langChanged || passwordChanged;
  }, [bundle, name, language, password]);

  const save = async () => {
    setMessage('');
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Name cannot be empty');
      return;
    }

    if (password) {
      const pwdErr = validatePassword(password);
      if (pwdErr) {
        setError(pwdErr);
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, string> = {
        name: trimmedName,
        preferredLanguage: language,
      };
      if (password) payload.password = password;

      const { data } = await api.patch('/api/profile', payload);
      const updated = normalizeProfileBundle(data);
      if (!updated) {
        throw new Error('Unexpected response after save');
      }

      setBundle(updated);
      setUser(updated.user);
      setPassword('');
      setConfirmPassword('');
      setMessage(
        isMusic
          ? `Profile saved. Home song icons will show ${language} music.`
          : `Profile saved. Mood playlists will use ${language}.`,
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update profile'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (loading) return <ProfileSkeleton />;

  if (error && !bundle) {
    return (
      <div className="w-full min-w-0 lg:-mx-2 lg:px-2 py-16 text-center space-y-4">
        <div className="mx-auto w-16 h-16 rounded-full bg-red-500/10 border border-red-400/20 flex items-center justify-center">
          <User size={28} className="text-red-300/70" />
        </div>
        <div>
          <p className="text-lg font-semibold text-red-100">Profile unavailable</p>
          <p className="text-sm text-red-200/60 mt-1">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold"
        >
          <RefreshCw size={14} /> Try again
        </button>
      </div>
    );
  }

  if (!bundle) return null;

  const { stats, currentMood } = bundle;
  const email = bundle.user.email || user?.email || '';

  const quickLinks = isMusic
    ? [
        { to: '/music/library', label: 'Your Library', icon: Heart, meta: 'Liked & recent' },
        { to: '/playlists', label: 'Playlists', icon: ListMusic, meta: `${stats.playlistCount} playlists` },
        { to: '/music/search', label: 'Search', icon: Search, meta: 'Find music' },
        { to: '/music/queue', label: 'Queue', icon: Music2, meta: 'Now playing' },
      ]
    : [
        { to: '/mood-sync', label: 'Mood Sync', icon: Sparkles, meta: 'Scan how you feel' },
        { to: '/playlists', label: 'Playlists', icon: ListMusic, meta: `${stats.playlistCount} playlists` },
        { to: '/analytics', label: 'Analytics', icon: Flame, meta: 'Mood trends' },
        { to: '/history', label: 'Mood history', icon: BookOpen, meta: `${stats.totalMoodChecks} check-ins` },
      ];

  const statCards = isMusic
    ? [
        { label: 'Playlists', value: stats.playlistCount, icon: ListMusic, tone: 'violet' },
        { label: 'Journals', value: stats.journalCount, icon: BookOpen, tone: 'sky' },
        { label: 'Days with us', value: stats.memberDays || '—', icon: Calendar, tone: 'violet' },
        { label: 'Check-ins', value: stats.totalMoodChecks, icon: Sparkles, tone: 'amber' },
      ]
    : [
        { label: 'Check-ins', value: stats.totalMoodChecks, icon: Sparkles, tone: 'violet' },
        { label: 'Streak', value: `${stats.streakDays}d`, icon: Flame, tone: 'orange' },
        { label: 'Journals', value: stats.journalCount, icon: BookOpen, tone: 'sky' },
        { label: 'Playlists', value: stats.playlistCount, icon: ListMusic, tone: 'violet' },
      ];

  return (
    <div className="w-full min-w-0 space-y-6 lg:-mx-2 lg:px-2 pb-4">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-800/80 via-purple-950/90 to-[#0b0b12]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(167,139,250,0.22),_transparent_55%)]" />
        <div className="relative px-4 sm:px-6 lg:px-8 pt-6 pb-7 sm:pb-9">
          <div className="flex items-start justify-between gap-3 mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/55">Profile</p>
            <button
              type="button"
              onClick={() => void load()}
              className="w-9 h-9 rounded-full border border-white/15 bg-white/5 text-white/60 hover:text-white hover:bg-white/10 flex items-center justify-center"
              aria-label="Refresh profile"
            >
              <RefreshCw size={15} />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-7 text-center sm:text-left">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-purple-400 to-fuchsia-700 shadow-2xl shadow-black/50 flex items-center justify-center text-3xl sm:text-4xl font-black text-white shrink-0 ring-4 ring-white/10">
              {initials(bundle.user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-violet-300/90 mb-1">
                {isMusic ? `Only Music · ${language}` : `Mood Base · ${language}`}
              </p>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight break-words leading-[1.05]">
                {bundle.user.name}
              </h1>
              <p className="text-sm sm:text-base text-white/55 mt-2 break-all">{email}</p>
              <p className="text-xs text-white/40 mt-1">
                Member since {formatMemberSince(bundle.user.createdAt)}
                {stats.memberDays > 0 ? ` · ${stats.memberDays} days` : ''}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {statCards.map(({ label, value, icon: Icon, tone }) => (
          <div
            key={label}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3.5 min-w-0"
          >
            <p className="text-xs text-white/45 flex items-center gap-1.5">
              <Icon
                size={12}
                className={
                  tone === 'orange'
                    ? 'text-orange-300'
                    : tone === 'violet'
                      ? 'text-violet-300'
                      : tone === 'amber'
                        ? 'text-amber-300'
                        : tone === 'sky'
                          ? 'text-sky-300'
                          : 'text-violet-300'
                }
              />
              {label}
            </p>
            <p className="text-2xl font-bold mt-1 tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      {currentMood && !isMusic ? (
        <Link
          to="/history"
          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] px-4 py-3.5 transition"
        >
          <div className="min-w-0">
            <p className="text-xs text-white/45 mb-0.5">Latest mood</p>
            <p className="font-semibold flex items-center gap-2">
              <span className="text-xl">{MOOD_EMOJI[currentMood.mood as Mood]}</span>
              {formatMoodLabel(currentMood.mood)}
            </p>
          </div>
          <span className="text-sm text-white/45 inline-flex items-center gap-1 shrink-0">
            History <ChevronRight size={14} />
          </span>
        </Link>
      ) : null}

      {/* Quick links */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-white/45 px-1">Quick links</h2>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden divide-y divide-white/8">
          {quickLinks.map(({ to, label, icon: Icon, meta }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 px-4 py-3.5 hover:bg-white/[0.05] transition"
            >
              <span className="w-10 h-10 rounded-lg bg-white/8 flex items-center justify-center shrink-0">
                <Icon size={18} className="text-white/70" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-sm">{label}</p>
                <p className="text-xs text-white/40 truncate">{meta}</p>
              </div>
              <ChevronRight size={16} className="text-white/30 shrink-0" />
            </Link>
          ))}
        </div>
      </section>

      {/* Experience mode */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Experience</h2>
          <p className="text-sm text-white/45 mt-0.5">
            Currently in <span className="text-white/80">{isMusic ? 'Only Music' : 'Mood Base'}</span>
          </p>
        </div>
        <Link
          to="/choose-mode"
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-medium shrink-0"
        >
          <Sparkles size={14} /> Switch mode
        </Link>
      </section>

      {/* Account settings */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold">Account</h2>
          <p className="text-sm text-white/45 mt-1">
            Display name, preferred song language, and password
          </p>
        </div>

        <Field id="profile-name" label="Display name">
          <input
            id="profile-name"
            className={inputClass}
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </Field>

        <LanguageSelector
          value={language}
          onChange={setLanguage}
          label={isMusic ? 'Home song language' : 'Mood playlist language'}
          hint={
            isMusic
              ? 'Home shows this language. Search finds songs in any language.'
              : 'Mood playlists play songs in this language only. Search still finds any language.'
          }
        />

        <div className="grid sm:grid-cols-2 gap-4">
          <Field id="profile-password" label="New password">
            <input
              id="profile-password"
              className={inputClass}
              type="password"
              placeholder="Leave blank to keep current"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field id="profile-confirm" label="Confirm password">
            <input
              id="profile-confirm"
              className={inputClass}
              type="password"
              placeholder="Repeat new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
        </div>

        <p className="text-xs text-white/40 flex items-start gap-2">
          <Shield size={14} className="shrink-0 mt-0.5" />
          Password must be at least 8 characters with one uppercase letter and one number.
        </p>

        {error ? (
          <p className="text-sm text-red-300 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="text-sm text-violet-300 bg-violet-500/10 border border-violet-500/20 rounded-xl px-3 py-2">
            {message}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !dirty}
          className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-violet-500 text-white text-sm font-semibold hover:bg-violet-400 disabled:opacity-40 transition w-full sm:w-auto"
        >
          <Save size={16} />
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </section>

      {/* App preferences */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold">Preferences</h2>
          <p className="text-sm text-white/45 mt-1">Reminders, defaults, and audio</p>
        </div>

        <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
          <span className="text-white/70">Daily check-in reminder</span>
          <input
            type="checkbox"
            checked={settings.checkInReminders}
            onChange={(e) => setSettings(saveAppSettings({ checkInReminders: e.target.checked }))}
            className="accent-violet-400 w-4 h-4"
          />
        </label>

        <Field label="Default experience after login">
          <select
            className={inputClass}
            value={settings.defaultMode}
            onChange={(e) =>
              setSettings(saveAppSettings({ defaultMode: e.target.value as AppSettings['defaultMode'] }))
            }
          >
            <option value="ask">Always ask (chooser)</option>
            <option value="mood">Mood Base</option>
            <option value="music">Only Music</option>
          </select>
        </Field>

        <Field label="Audio preference">
          <select
            className={inputClass}
            value={settings.audioQuality}
            onChange={(e) =>
              setSettings(saveAppSettings({ audioQuality: e.target.value as AudioQuality }))
            }
          >
            <option value="auto">Auto</option>
            <option value="high">Prefer high quality</option>
            <option value="data-saver">Data saver</option>
          </select>
        </Field>

        <div className="rounded-xl border border-white/8 bg-black/20 px-4 py-3.5 text-xs text-white/45 space-y-1">
          <p className="text-sm text-white/70 font-medium mb-1.5">Player shortcuts</p>
          <p>Space — play / pause</p>
          <p>← → — previous / next</p>
          <p>L — like · S — shuffle · R — repeat</p>
          <p>Sleep timer & volume live on the Queue page</p>
        </div>
      </section>

      {/* Sign out */}
      <section className="rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-red-100">Sign out</p>
          <p className="text-sm text-red-200/55 mt-0.5">End your session on this device</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 text-sm font-medium shrink-0"
        >
          <LogOut size={14} /> Log out
        </button>
      </section>
    </div>
  );
}
