import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Headphones, ScanFace } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppMode, type AppMode } from '../context/ModeContext';

const PROFILES: {
  mode: AppMode;
  title: string;
  subtitle: string;
  gradient: string;
  ring: string;
  icon: typeof ScanFace;
}[] = [
  {
    mode: 'mood',
    title: 'Mood Base',
    subtitle: 'Music for how you feel',
    gradient: 'from-violet-500 via-fuchsia-500 to-purple-700',
    ring: 'group-hover:ring-violet-300/80',
    icon: ScanFace,
  },
  {
    mode: 'music',
    title: 'Only Music',
    subtitle: 'Full music library',
    gradient: 'from-sky-400 via-blue-500 to-indigo-700',
    ring: 'group-hover:ring-sky-300/80',
    icon: Headphones,
  },
];

export default function ModeChooserPage() {
  const { token, user, loading } = useAuth();
  const { setMode } = useAppMode();
  const navigate = useNavigate();
  const [picking, setPicking] = useState<AppMode | null>(null);
  const [hover, setHover] = useState<AppMode | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center p-4 bg-[#0b0b12]">
        <div className="text-sm text-white/70">Loading…</div>
      </div>
    );
  }

  if (!token || !user) return <Navigate to="/login" replace />;
  if (user.isAdmin) return <Navigate to="/admin" replace />;

  const choose = (mode: AppMode) => {
    setPicking(mode);
    setMode(mode, true);
    navigate(mode === 'music' ? '/music' : '/mood-sync', { replace: true });
  };

  const firstName = user.name?.split(/\s+/)[0] || 'there';

  return (
    <div className="min-h-screen min-h-[100dvh] relative overflow-hidden flex flex-col items-center justify-center px-4 py-10 bg-[#0b0b12]">
      {/* Soft cinematic backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(88,28,135,0.35),_transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(30,64,175,0.25),_transparent_50%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22><circle cx=%222%22 cy=%222%22 r=%221%22 fill=%22white%22/></svg>')]" />

      <div className="relative z-10 w-full max-w-3xl text-center">
        <p className="text-sm sm:text-base tracking-[0.2em] uppercase text-white/45 font-medium mb-3">
          MoodSync X AI
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight">
          Who&apos;s listening?
        </h1>
        <p className="mt-3 text-white/50 text-sm sm:text-base">
          Hi {firstName} — pick how you want to use MoodSync
        </p>

        <div className="mt-12 sm:mt-16 flex flex-col sm:flex-row items-center justify-center gap-10 sm:gap-16">
          {PROFILES.map(({ mode, title, subtitle, gradient, ring, icon: Icon }) => {
            const active = hover === mode || picking === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={!!picking}
                onClick={() => choose(mode)}
                onMouseEnter={() => setHover(mode)}
                onMouseLeave={() => setHover(null)}
                className="group flex flex-col items-center gap-4 focus:outline-none disabled:opacity-60"
              >
                <div
                  className={`relative w-36 h-36 sm:w-44 sm:h-44 rounded-2xl sm:rounded-3xl bg-gradient-to-br ${gradient} flex items-center justify-center shadow-2xl transition-all duration-300 ring-4 ring-transparent ${ring} ${
                    active ? 'scale-110 ring-white/40' : 'scale-100 group-hover:scale-110'
                  }`}
                >
                  <Icon size={56} className="text-white drop-shadow-lg sm:w-16 sm:h-16" strokeWidth={1.5} />
                  {picking === mode ? (
                    <div className="absolute inset-0 rounded-2xl sm:rounded-3xl bg-black/40 flex items-center justify-center">
                      <div className="w-8 h-8 border-2 border-white/80 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : null}
                </div>
                <div>
                  <p
                    className={`text-lg sm:text-xl font-semibold transition-colors ${
                      active ? 'text-white' : 'text-white/70 group-hover:text-white'
                    }`}
                  >
                    {title}
                  </p>
                  <p className="text-xs sm:text-sm text-white/40 mt-1 max-w-[10rem] mx-auto leading-snug">
                    {subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-14 text-xs text-white/30">
          You can switch profiles anytime from the menu
        </p>
      </div>
    </div>
  );
}
