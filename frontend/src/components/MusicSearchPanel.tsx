import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Clock3,
  Film,
  Loader2,
  Mic2,
  Music2,
  Search,
  Sparkles,
  Star,
  User,
  X,
} from 'lucide-react';
import { clearRecentSearches, getRecentSearches, type RecentSearch } from '../lib/recentSearches';
import type { SearchSuggestion, SearchType } from '../types/music';

const SEARCH_TYPES: { id: SearchType; label: string; icon: typeof Music2 }[] = [
  { id: 'auto', label: 'All', icon: Sparkles },
  { id: 'song', label: 'Songs', icon: Music2 },
  { id: 'singer', label: 'Artists', icon: Mic2 },
  { id: 'movie', label: 'Albums', icon: Film },
  { id: 'hero', label: 'Profiles', icon: User },
  { id: 'new', label: 'New releases', icon: Star },
];

const SEARCH_EXAMPLES = [
  'Arijit Singh',
  'Taylor Swift',
  'BTS',
  'Anirudh',
  'Bad Bunny',
  'Pathaan',
  'Sid Sriram',
  'Drake',
  'A.R. Rahman',
  'Blackpink',
  'Shreya Ghoshal',
  'Diljit Dosanjh',
  'Ed Sheeran',
  'Ilaiyaraaja',
];

interface Props {
  query: string;
  searchType: SearchType;
  suggestions: SearchSuggestion[];
  loading: boolean;
  onQueryChange: (q: string) => void;
  onSearchTypeChange: (type: SearchType) => void;
  onSearch: () => void;
  onApplySuggestion: (s: SearchSuggestion) => void;
  onClear: () => void;
  mobileSticky?: boolean;
  variant?: 'home' | 'page';
  language?: string;
  onLanguageChange?: (lang: string) => void;
}

function suggestIcon(type: string) {
  if (type === 'movie') return <Film size={15} className="text-rose-300" />;
  if (type === 'singer') return <Mic2 size={15} className="text-sky-300" />;
  if (type === 'hero') return <User size={15} className="text-amber-300" />;
  return <Music2 size={15} className="text-violet-300" />;
}

function groupSuggestions(items: SearchSuggestion[]) {
  const order: SearchSuggestion['type'][] = ['song', 'movie', 'singer', 'hero'];
  const labels = { song: 'Songs', movie: 'Movies', singer: 'Artists', hero: 'Actors' };
  const groups: { key: SearchSuggestion['type']; label: string; items: SearchSuggestion[] }[] = [];
  for (const key of order) {
    const list = items.filter((s) => s.type === key);
    if (list.length) groups.push({ key, label: labels[key], items: list });
  }
  return groups;
}

export default function MusicSearchPanel({
  query,
  searchType,
  suggestions,
  loading,
  onQueryChange,
  onSearchTypeChange,
  onSearch,
  onApplySuggestion,
  onClear,
  mobileSticky = false,
  variant = 'home',
}: Props) {
  const [focused, setFocused] = useState(false);
  const [exampleIdx, setExampleIdx] = useState(0);
  const [recents, setRecents] = useState<RecentSearch[]>([]);
  const [activeIdx, setActiveIdx] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setInterval(() => setExampleIdx((i) => (i + 1) % SEARCH_EXAMPLES.length), 3200);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (focused) setRecents(getRecentSearches());
  }, [focused, query]);

  useEffect(() => {
    setActiveIdx(-1);
  }, [query, suggestions, focused]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setFocused(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const groups = groupSuggestions(suggestions);
  const flatSuggestions = useMemo(
    () => groups.flatMap((g) => g.items.map((item) => ({ group: g.label, item }))),
    [groups],
  );
  const showSuggestions = focused && query.trim().length >= 2 && suggestions.length > 0;
  const showRecents = focused && !query.trim() && recents.length > 0;
  const isPage = variant === 'page';
  const dropdownOpen = showRecents || showSuggestions;

  const applyFlat = (idx: number) => {
    const row = flatSuggestions[idx];
    if (!row) return;
    onApplySuggestion(row.item);
    setFocused(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen) {
      if (e.key === 'Escape') {
        setFocused(false);
        inputRef.current?.blur();
      }
      return;
    }

    const max = showSuggestions ? flatSuggestions.length : recents.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % Math.max(max, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? max - 1 : i - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      if (showSuggestions) applyFlat(activeIdx);
      else if (showRecents && recents[activeIdx]) {
        const r = recents[activeIdx];
        if (r.type) onSearchTypeChange(r.type as SearchType);
        onQueryChange(r.query);
        setFocused(false);
        onSearch();
      }
    } else if (e.key === 'Escape') {
      setFocused(false);
      setActiveIdx(-1);
    }
  };

  return (
    <div
      className={`min-w-0 ${
        mobileSticky
          ? 'max-lg:sticky max-lg:top-[calc(var(--mobile-header-h)+var(--mobile-safe-top))] max-lg:z-20 max-lg:-mx-4 max-lg:px-4 max-lg:py-2 max-lg:bg-[#0f0c29]/92 max-lg:backdrop-blur-xl'
          : ''
      }`}
    >
      {isPage ? (
        <div className="mb-4 sm:mb-6 relative overflow-hidden rounded-2xl border border-violet-400/15 bg-gradient-to-br from-violet-950/80 via-[#16122a] to-[#0b0b12] p-4 sm:p-7 shadow-xl shadow-violet-950/40 max-lg:hidden">
          <div className="pointer-events-none absolute -right-10 -top-16 w-56 h-56 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -left-8 bottom-0 w-40 h-40 rounded-full bg-fuchsia-500/10 blur-3xl" />
          <p className="relative text-xs font-semibold uppercase tracking-[0.18em] text-violet-300/80">
            MoodSync Search
          </p>
          <h1 className="relative text-3xl sm:text-5xl font-black tracking-tight mt-1.5">Search</h1>
          <p className="relative text-sm text-white/50 mt-2 max-w-xl">
            Songs, artists, albums, and movie soundtracks — worldwide, live online.
          </p>
        </div>
      ) : null}

      <div ref={ref} className="relative">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeIdx >= 0 && showSuggestions) {
              applyFlat(activeIdx);
              return;
            }
            onSearch();
            setFocused(false);
          }}
        >
          <div
            className={`relative flex items-center rounded-full transition-all duration-200 ${
              focused
                ? 'bg-white ring-2 ring-violet-400/60 shadow-[0_0_0_4px_rgba(139,92,246,0.18)] shadow-violet-900/30'
                : 'bg-white/95 hover:bg-white shadow-lg shadow-black/25'
            }`}
          >
            <Search
              size={19}
              className={`absolute left-4 pointer-events-none ${
                focused ? 'text-violet-600' : 'text-neutral-500'
              }`}
            />
            <input
              ref={inputRef}
              className="w-full pl-12 pr-12 py-3.5 sm:py-4 rounded-full bg-transparent text-neutral-900 placeholder:text-neutral-500 outline-none text-[15px] sm:text-base font-medium"
              placeholder={`Search MoodSync  ·  ${SEARCH_EXAMPLES[exampleIdx]}`}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onFocus={() => setFocused(true)}
              onKeyDown={onKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
            {loading ? (
              <Loader2 size={18} className="absolute right-4 text-violet-500 animate-spin" />
            ) : query ? (
              <button
                type="button"
                onClick={onClear}
                className="absolute right-3 p-1.5 rounded-full hover:bg-violet-100 text-neutral-600"
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </form>

        {dropdownOpen ? (
          <div className="absolute left-0 right-0 top-full mt-2 rounded-2xl overflow-hidden z-50 max-h-[min(72vh,26rem)] overflow-y-auto border border-violet-400/25 bg-[#1a1530]/98 backdrop-blur-2xl shadow-2xl shadow-violet-950/60">
            {showRecents ? (
              <>
                <div className="px-4 py-2.5 flex items-center justify-between sticky top-0 bg-[#1a1530]/95 border-b border-white/8">
                  <p className="text-xs font-semibold text-violet-200/75 flex items-center gap-1.5">
                    <Clock3 size={13} /> Recent searches
                  </p>
                  <button
                    type="button"
                    className="text-xs text-white/40 hover:text-violet-200"
                    onClick={() => {
                      clearRecentSearches();
                      setRecents([]);
                    }}
                  >
                    Clear
                  </button>
                </div>
                {recents.map((r, idx) => (
                  <button
                    key={`${r.query}-${r.at}`}
                    type="button"
                    onClick={() => {
                      if (r.type) onSearchTypeChange(r.type as SearchType);
                      onQueryChange(r.query);
                      setFocused(false);
                      onSearch();
                    }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition ${
                      activeIdx === idx ? 'bg-violet-500/20' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="w-9 h-9 rounded-full bg-violet-500/15 flex items-center justify-center shrink-0">
                      <Clock3 size={15} className="text-violet-300" />
                    </span>
                    <span className="truncate text-sm font-medium">{r.query}</span>
                  </button>
                ))}
              </>
            ) : null}

            {showSuggestions
              ? (() => {
                  let cursor = 0;
                  return groups.map((group) => (
                    <div key={group.key}>
                      <p className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-violet-200/55 sticky top-0 bg-[#1a1530]/95 border-b border-white/5">
                        {group.label}
                      </p>
                      {group.items.map((s, i) => {
                        const idx = cursor;
                        cursor += 1;
                        const selected = activeIdx === idx;
                        return (
                          <button
                            key={`${group.key}-${s.query}-${i}`}
                            type="button"
                            onClick={() => {
                              onApplySuggestion(s);
                              setFocused(false);
                            }}
                            onMouseEnter={() => setActiveIdx(idx)}
                            className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition ${
                              selected ? 'bg-violet-500/20' : 'hover:bg-white/[0.06]'
                            }`}
                          >
                            {s.imageUrl ? (
                              <img
                                src={s.imageUrl}
                                alt=""
                                className={`w-11 h-11 object-cover shrink-0 ring-1 ring-white/10 ${
                                  s.type === 'singer' || s.type === 'hero'
                                    ? 'rounded-full'
                                    : 'rounded-md'
                                }`}
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-md bg-violet-500/15 flex items-center justify-center shrink-0">
                                {suggestIcon(s.type)}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="font-medium truncate text-sm">{s.label}</p>
                              <p className="text-xs text-white/45 truncate">{s.subtitle}</p>
                            </div>
                            <span className="text-[10px] uppercase tracking-wide text-violet-300/60 shrink-0">
                              {group.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ));
                })()
              : null}
          </div>
        ) : null}
      </div>

      {isPage || query.trim() ? (
        <div className="mt-4 flex items-center gap-2 overflow-x-auto scrollbar-thin pb-0.5 -mx-0.5 px-0.5">
          {SEARCH_TYPES.map(({ id, label, icon: Icon }) => {
            const active = searchType === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSearchTypeChange(id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold transition border ${
                  active
                    ? 'bg-violet-500 text-white border-violet-300/60 shadow-lg shadow-violet-900/40'
                    : 'bg-white/[0.04] text-white/70 border-white/10 hover:border-violet-300/35 hover:text-white hover:bg-violet-500/10'
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
