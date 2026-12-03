import { NavLink } from 'react-router-dom';
import { Heart, Home, ListMusic, MoreHorizontal, ScanFace, Search, User } from 'lucide-react';
import { useAppMode } from '../context/ModeContext';

interface Props {
  onMore: () => void;
}

const moodTabs = [
  { to: '/mood-sync', label: 'Mood', icon: ScanFace },
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/playlists', label: 'Lists', icon: ListMusic },
  { to: '/profile', label: 'You', icon: User },
] as const;

const musicTabs = [
  { to: '/music', label: 'Home', icon: Home },
  { to: '/music/search', label: 'Search', icon: Search },
  { to: '/music/library', label: 'Library', icon: Heart },
  { to: '/profile', label: 'You', icon: User },
] as const;

export default function MobileBottomNav({ onMore }: Props) {
  const { mode } = useAppMode();
  const tabs = mode === 'music' ? musicTabs : moodTabs;

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-[48] mobile-bottom-nav no-print"
      aria-label="Main navigation"
    >
      <div className="mobile-bottom-nav-inner">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/music'}
            className={({ isActive }) =>
              `mobile-nav-tab ${isActive ? 'mobile-nav-tab-active' : ''}`
            }
          >
            <Icon size={22} strokeWidth={2} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button type="button" onClick={onMore} className="mobile-nav-tab" aria-label="More pages">
          <MoreHorizontal size={22} strokeWidth={2} />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
