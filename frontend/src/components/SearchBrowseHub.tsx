import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock3, Play, X } from 'lucide-react';
import { musicApi } from '../api/client';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import {
  genresInGroup,
  SEARCH_BROWSE_ALL,
  type SearchBrowseCard,
} from '../lib/browseCatalog';
import {
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  type RecentSearch,
} from '../lib/recentSearches';
import type { Song } from '../types/music';

interface Props {
  preferredLanguage: string;
  onPickRecent: (query: string, type?: string) => void;
}

function BrowseGrid({ cards }: { cards: SearchBrowseCard[] }) {
  if (!cards.length) return null;
  return (
    <div className="mobile-browse-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
      {cards.map((card) => (
        <Link
          key={card.slug}
          to={card.href}
          className="mobile-browse-card relative h-[6.5rem] sm:h-32 rounded-xl overflow-hidden group shadow-lg shadow-black/25 hover:scale-[1.02] active:scale-[0.98] transition touch-manipulation"
        >
          <div className={`absolute inset-0 bg-gradient-to-br ${card.gradient}`} />
          <div className="absolute -right-5 -bottom-8 w-28 h-28 rounded-lg bg-black/25 rotate-[25deg] group-hover:rotate-[18deg] transition shadow-xl border border-white/10" />
          <div className="relative h-full p-3 sm:p-3.5 flex flex-col justify-between">
            <p className="text-[14px] sm:text-lg font-bold text-white leading-tight drop-shadow-sm pr-5 sm:pr-6">
              {card.title}
            </p>
            {card.hint ? (
              <p className="text-[10px] sm:text-[11px] text-white/75 line-clamp-2">{card.hint}</p>
            ) : null}
          </div>
        </Link>
      ))}
    </div>
  );
}

function LanguageRail({ cards }: { cards: SearchBrowseCard[] }) {
  if (!cards.length) return null;
  return (
    <>
      {/* Phone: swipeable chips so every language is reachable without a huge wall */}
      <div className="lg:hidden mobile-lang-rail -mx-1 px-1">
        {cards.map((card) => (
          <Link
            key={card.slug}
            to={card.href}
            className={`mobile-lang-chip bg-gradient-to-br ${card.gradient} touch-manipulation active:scale-[0.98] transition`}
          >
            <p className="text-[13px] font-bold text-white leading-tight relative z-[1] max-w-[6.5rem]">
              {card.title.replace(/ songs$/i, '')}
            </p>
            {card.hint ? (
              <p className="text-[10px] text-white/75 relative z-[1] line-clamp-1">{card.hint}</p>
            ) : null}
          </Link>
        ))}
      </div>
      <div className="hidden lg:block">
        <BrowseGrid cards={cards} />
      </div>
    </>
  );
}

function toCards(group: 'vibes' | 'festivals' | 'remix' | 'movies' | 'language') {
  return genresInGroup(group).map((g) => ({
    slug: g.slug,
    title: g.title,
    hint: g.hint,
    gradient: g.gradient,
    href: `/music/genre/${g.slug}`,
  }));
}

export default function SearchBrowseHub({ preferredLanguage: _preferredLanguage, onPickRecent }: Props) {
  const { playQueue } = useMusicPlayer();
  const [recents, setRecents] = useState<RecentSearch[]>(() => getRecentSearches());
  const [startSongs, setStartSongs] = useState<Song[]>([]);

  useEffect(() => {
    let cancelled = false;
    musicApi
      .get<{ items: Song[] }>('/api/music/new', {
        params: { limit: 24, language: 'Global' },
      })
      .then(({ data }) => {
        if (!cancelled) setStartSongs(data.items || []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const featured = SEARCH_BROWSE_ALL.slice(0, 12);
  const vibes = toCards('vibes');
  const festivals = toCards('festivals');
  const remix = toCards('remix');
  const movies = toCards('movies');
  // Every language tile — nothing filtered out
  const languages = toCards('language');

  return (
    <div className="space-y-9 min-w-0">
      {recents.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-bold">Recent searches</h2>
            <button
              type="button"
              onClick={() => {
                clearRecentSearches();
                setRecents([]);
              }}
              className="text-xs font-semibold text-white/45 hover:text-white"
            >
              Clear all
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto scrollbar-thin pb-1 -mx-0.5 px-0.5">
            {recents.map((r) => (
              <div
                key={`${r.query}-${r.at}`}
                className="relative shrink-0 w-36 sm:w-40 rounded-lg bg-white/[0.06] hover:bg-white/10 transition p-3 group"
              >
                <button
                  type="button"
                  onClick={() => onPickRecent(r.query, r.type)}
                  className="w-full text-left"
                >
                  <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mb-3">
                    <Clock3 size={20} className="text-white/55" />
                  </div>
                  <p className="text-sm font-semibold truncate">{r.query}</p>
                  <p className="text-[11px] text-white/40 truncate mt-0.5 capitalize">
                    {r.type && r.type !== 'auto' ? r.type : 'Search'}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Remove"
                  onClick={() => setRecents(removeRecentSearch(r.query, r.at))}
                  className="absolute top-2 right-2 p-1 rounded-full text-white/35 hover:text-white hover:bg-white/10 opacity-0 group-hover:opacity-100 transition"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {startSongs.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold">Start listening</h2>
              <p className="text-xs text-white/40 mt-0.5">Fresh online picks</p>
            </div>
            <button
              type="button"
              onClick={() => playQueue(startSongs)}
              className="text-xs font-semibold text-white/45 hover:text-white"
            >
              Play all
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto scrollbar-thin pb-1 -mx-0.5 px-0.5">
            {startSongs.map((song, idx) => (
              <button
                key={song.id}
                type="button"
                onClick={() => playQueue(startSongs, idx)}
                className="w-[7.5rem] sm:w-36 shrink-0 text-left group"
              >
                <div className="aspect-square rounded-lg overflow-hidden bg-white/8 mb-2 relative shadow-lg shadow-black/30">
                  {song.imageUrl ? (
                    <img src={song.imageUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-violet-600 to-fuchsia-900" />
                  )}
                  <span className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-violet-500 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center shadow-lg transition">
                    <Play size={16} fill="currentColor" className="ml-0.5" />
                  </span>
                </div>
                <p className="text-sm font-semibold truncate">{song.songName}</p>
                <p className="text-[11px] text-white/40 truncate">{song.artist}</p>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold">Browse</h2>
          <p className="text-xs text-white/40 mt-0.5">Library picks · moods · languages</p>
        </div>
        <BrowseGrid cards={featured} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-bold">Moods & genres</h2>
        <BrowseGrid cards={vibes} />
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold">All languages</h2>
          <p className="text-xs text-white/40 mt-0.5">
            {languages.length} catalogs · swipe on phone · every singer & song online
          </p>
        </div>
        <LanguageRail cards={languages} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-bold">Festivals</h2>
        <BrowseGrid cards={festivals} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-bold">Remixes</h2>
        <BrowseGrid cards={remix} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-bold">Movie vibes</h2>
        <BrowseGrid cards={movies} />
      </section>
    </div>
  );
}
