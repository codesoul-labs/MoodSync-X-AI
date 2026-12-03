import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppMode } from '../context/ModeContext';
import {
  LayoutDashboard, PenLine, History, BarChart3, Dna, Music,
  User, LogOut, X, ScanFace, Heart, Home, Sparkles, Search,
  ListMusic, Wind,
} from 'lucide-react';

const moodLinks = [
  { to: '/mood-sync', label: 'Mood Sync', icon: ScanFace },
  { to: '/mood-reset', label: 'Guided Reset', icon: Wind },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/journal', label: 'Journal', icon: PenLine },
  { to: '/history', label: 'History', icon: History },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/emotion-dna', label: 'Emotion DNA', icon: Dna },
  { to: '/playlists', label: 'Playlists', icon: Music },
  { to: '/profile', label: 'Profile', icon: User },
];

const musicLinks = [
  { to: '/music', label: 'Home', icon: Home },
  { to: '/music/search', label: 'Search', icon: Search },
  { to: '/music/library', label: 'Your Library', icon: Heart },
  { to: '/music/queue', label: 'Queue', icon: ListMusic },
  { to: '/playlists', label: 'Playlists', icon: Music },
  { to: '/profile', label: 'Profile', icon: User },
];

interface Props {
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

export default function Sidebar({ mobileOpen, onMobileOpenChange }: Props) {
  const { user, logout } = useAuth();
  const { mode } = useAppMode();
  const navigate = useNavigate();
  const links = mode === 'music' ? musicLinks : moodLinks;

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const isMusic = mode === 'music';

  const nav = (
    <div className={`flex flex-col ${isMusic ? '' : 'h-full'}`}>
      <div className={`border-b border-white/10 flex items-start justify-between gap-3 ${isMusic ? 'p-4' : 'p-5 lg:p-6'}`}>
        <div className="min-w-0">
          <h1 className={`font-bold bg-gradient-to-r from-purple-300 to-pink-300 bg-clip-text text-transparent ${isMusic ? 'text-lg' : 'text-xl'}`}>
            MoodSync X AI
          </h1>
          <p className="text-sm text-white/60 mt-1 truncate">{user?.name}</p>
          <p className="text-xs text-white/35 mt-0.5">
            {isMusic ? 'Only Music' : 'Mood Base'}
          </p>
        </div>
        <button
          type="button"
          className="lg:hidden p-2 rounded-lg hover:bg-white/10 text-white/60"
          onClick={() => onMobileOpenChange(false)}
          aria-label="Close menu"
        >
          <X size={20} />
        </button>
      </div>
      <nav className={`${isMusic ? '' : 'flex-1'} p-2.5 lg:p-3 space-y-0.5 overflow-y-auto`}>
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/music'}
            onClick={() => onMobileOpenChange(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 rounded-xl transition ${
                isMusic ? 'py-2 text-sm' : 'py-3 lg:py-2.5'
              } ${isActive ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`
            }
          >
            <Icon size={isMusic ? 17 : 18} />
            {label}
          </NavLink>
        ))}

        <NavLink
          to="/choose-mode"
          onClick={() => onMobileOpenChange(false)}
          className={`flex items-center gap-3 px-3.5 rounded-xl text-sky-300/80 hover:bg-sky-500/10 transition mt-1.5 ${
            isMusic ? 'py-2 text-sm' : 'py-3 lg:py-2.5'
          }`}
        >
          <Sparkles size={isMusic ? 17 : 18} />
          Change experience
        </NavLink>
      </nav>
      <button
        type="button"
        onClick={handleLogout}
        className={`flex items-center gap-2.5 text-white/60 hover:text-red-400 transition border-t border-white/10 ${
          isMusic ? 'px-4 py-2.5 text-sm' : 'px-6 py-4'
        }`}
      >
        <LogOut size={isMusic ? 16 : 18} /> Logout
      </button>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block w-60 shrink-0 glass m-4 mr-0 sticky top-4 self-start no-print ${
          isMusic
            ? 'h-fit max-h-[calc(100vh-2rem)]'
            : 'min-h-[calc(100vh-2rem)] h-[calc(100vh-2rem)]'
        }`}
      >
        {nav}
      </aside>
      {mobileOpen ? (
        <aside className="lg:hidden fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm" onClick={() => onMobileOpenChange(false)}>
          <div
            className="w-[min(100vw-2.5rem,18rem)] h-full glass m-0 rounded-none shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {nav}
          </div>
        </aside>
      ) : null}
    </>
  );
}
