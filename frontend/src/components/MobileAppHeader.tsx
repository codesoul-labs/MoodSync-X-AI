import { useLocation } from 'react-router-dom';
import { useAppMode } from '../context/ModeContext';
import { useAuth } from '../context/AuthContext';

const TITLES: Record<string, string> = {
  '/mood-sync': 'Mood Sync',
  '/music': 'Music',
  '/music/library': 'Your Library',
  '/music/movie': 'Movie',
  '/music/genre': 'Genre',
  '/playlists': 'Playlists',
  '/profile': 'You',
  '/dashboard': 'Home',
  '/journal': 'Journal',
  '/history': 'History',
  '/analytics': 'Analytics',
  '/emotion-dna': 'Emotion DNA',
  '/choose-mode': 'Choose mode',
  '/mood-reset': 'Guided Reset',
  '/music/search': 'Search',
  '/music/queue': 'Queue',
};

export default function MobileAppHeader() {
  const { pathname } = useLocation();
  const { mode } = useAppMode();
  const { user } = useAuth();
  const title = pathname.startsWith('/music/artist/')
    ? 'Artist'
    : pathname.startsWith('/music/movie/')
      ? 'Movie'
      : pathname.startsWith('/music/genre/')
        ? 'Genre'
        : pathname.startsWith('/music/collection/')
          ? 'Collection'
          : TITLES[pathname] || 'MoodSync';

  const modeLabel = mode === 'music' ? 'Only Music' : 'Mood Base';

  return (
    <header className="lg:hidden sticky top-0 z-30 mobile-app-header">
      <div className="flex items-end justify-between gap-3 min-h-[2.5rem]">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-300/80 truncate">
            MoodSync X AI
          </p>
          <h1 className="text-[1.35rem] font-bold truncate leading-tight tracking-tight">{title}</h1>
        </div>
        <div className="shrink-0 text-right pb-0.5">
          <p className="text-[11px] text-white/55 truncate max-w-[7.5rem]">
            {user?.name?.split(' ')[0] || 'You'}
          </p>
          <p className="text-[10px] text-white/35">{modeLabel}</p>
        </div>
      </div>
    </header>
  );
}
