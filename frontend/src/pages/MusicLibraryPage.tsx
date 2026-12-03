import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Play } from 'lucide-react';
import { musicApi } from '../api/client';
import MusicSearchPanel from '../components/MusicSearchPanel';
import SearchGroupedResults, {
  type GroupedSearchResult,
} from '../components/SearchGroupedResults';
import { useAuth } from '../context/AuthContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { prefetchSongAudio } from '../lib/audioResolve';
import { pushRecentSearch } from '../lib/recentSearches';
import {
  getLibraryCache,
  isLibraryCacheFresh,
  libraryCacheKey,
  peekStaleLibraryCache,
  setLibraryCache,
} from '../lib/musicLibraryCache';
import {
  type SearchSuggestion,
  type SearchType,
  type Song,
  type SongSearchResult,
} from '../types/music';

function greetingForNow() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  coverArtist?: string;
  items: Song[];
}

interface LanguageShelf {
  language: string;
  title: string;
  subtitle?: string;
  count?: number;
  items: Song[];
}

interface MusicHomeData {
  language?: string;
  continueListening: Song[];
  madeForYou: Song[];
  trending: Song[];
  charts: Song[];
  worldSongs?: Song[];
  languageShelves?: LanguageShelf[];
  likedSongs: Song[];
  dailyMixes?: DailyMix[];
  fromFollowed?: Song[];
  followedArtists?: { name: string; language?: string }[];
  popularArtists: { name: string; language?: string }[];
  movies: { name: string; language?: string }[];
  genres?: { slug: string; title: string; hint: string; group?: string }[];
  vibes?: { slug: string; title: string; hint: string }[];
  festivals?: { slug: string; title: string; hint: string }[];
  remixes?: { slug: string; title: string; hint: string }[];
  movieVibes?: { slug: string; title: string; hint: string }[];
}

function SongRail({
  title,
  songs,
  onPlay,
  onPlayAll,
  showAllTo,
}: {
  title: string;
  songs: Song[];
  onPlay: (song: Song, list: Song[], idx: number) => void;
  onPlayAll?: () => void;
  showAllTo?: string;
}) {
  if (!songs.length) return null;
  const preview = songs.slice(0, 20);
  return (
    <section className="space-y-3 min-w-0">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          {showAllTo ? (
            <Link to={showAllTo} className="group inline-flex items-baseline gap-2">
              <h2 className="text-lg sm:text-xl font-bold group-hover:underline underline-offset-4">
                {title}
              </h2>
            </Link>
          ) : (
            <h2 className="text-lg sm:text-xl font-bold">{title}</h2>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {onPlayAll ? (
            <button
              type="button"
              onClick={onPlayAll}
              className="text-xs font-semibold text-violet-300/90 hover:text-violet-200 hover:underline"
            >
              Play all
            </button>
          ) : null}
          {showAllTo ? (
            <Link
              to={showAllTo}
              className="text-xs font-semibold uppercase tracking-wide text-white/45 hover:text-white"
            >
              Show all
            </Link>
          ) : null}
        </div>
      </div>
      <div className="flex gap-4 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
        {preview.map((song, idx) => (
          <button
            key={`${song.id}-${idx}`}
            type="button"
            onClick={() => onPlay(song, songs, idx)}
            className="w-[9.5rem] sm:w-40 shrink-0 text-left group"
          >
            <div className="aspect-square rounded-md overflow-hidden bg-white/5 shadow-lg shadow-black/30 mb-2.5 relative">
              {song.imageUrl ? (
                <img src={song.imageUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-2xl bg-white/5">♪</div>
              )}
              <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-violet-500 text-white opacity-100 translate-y-0 lg:opacity-0 lg:translate-y-2 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 flex items-center justify-center shadow-lg transition">
                <Play size={18} fill="currentColor" className="ml-0.5" />
              </span>
            </div>
            <p className="text-sm font-semibold truncate">{song.songName}</p>
            <p className="text-xs text-white/45 truncate mt-0.5">{song.artist}</p>
          </button>
        ))}
      </div>
    </section>
  );
}


const FEATURED_ARTISTS = [
  { name: 'Arijit Singh', lang: 'Hindi' },
  { name: 'Jubin Nautiyal', lang: 'Hindi' },
  { name: 'Atif Aslam', lang: 'Hindi' },
  { name: 'Armaan Malik', lang: 'Hindi' },
  { name: 'Sanjith Hegde', lang: 'Kannada' },
  { name: 'Sid Sriram', lang: 'Kannada' },
  { name: 'Shreya Ghoshal', lang: 'Hindi' },
  { name: 'Vijay Prakash', lang: 'Kannada' },
];

function MixCover({ songs, fallback }: { songs?: Song[]; fallback: string }) {
  const covers = (songs || []).map((s) => s.imageUrl).filter(Boolean).slice(0, 4) as string[];
  if (covers.length >= 4) {
    return (
      <div className="aspect-square grid grid-cols-2 grid-rows-2 overflow-hidden rounded-md">
        {covers.map((src, i) => (
          <img key={`${src}-${i}`} src={src} alt="" className="w-full h-full object-cover" />
        ))}
      </div>
    );
  }
  if (covers[0]) {
    return <img src={covers[0]} alt="" className="aspect-square w-full object-cover rounded-md" />;
  }
  return (
    <div className="aspect-square rounded-md bg-gradient-to-br from-violet-600 to-fuchsia-900 flex items-center justify-center text-3xl font-black text-white/90">
      {fallback}
    </div>
  );
}

function artistInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function artistHue(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i) * 17) % 360;
  return h;
}

export default function MusicLibraryPage() {
  const navigate = useNavigate();
  const { playQueue } = useMusicPlayer();
  const { user } = useAuth();
  const preferredLanguage = user?.preferredLanguage || 'Hindi';
  const [query, setQuery] = useState('');
  const [searchType, setSearchType] = useState<SearchType>('auto');
  const [result, setResult] = useState<SongSearchResult>({
    items: [],
    total: 0,
    page: 1,
    pages: 0,
  });
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [grouped, setGrouped] = useState<GroupedSearchResult>({
    query: '',
    artists: [],
    actors: [],
    movies: [],
    songs: [],
  });
  const [home, setHome] = useState<MusicHomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const fetchSeqRef = useRef(0);

  const fetchSongs = useCallback(
    async (pageNum = 1, append = false) => {
      const requestId = ++fetchSeqRef.current;
      const cacheKey = libraryCacheKey({
        query: query.trim(),
        language: preferredLanguage,
        searchType,
        page: pageNum,
        append: append ? 1 : 0,
      });

      const cached = !append ? getLibraryCache(cacheKey) : null;
      const stale = !append && !cached ? peekStaleLibraryCache(cacheKey) : null;

      if (cached && !append) {
        setResult(cached);
        setPage(pageNum);
        setHasMore(Boolean(cached.hasMore));
        setLoading(false);
        setLoadError('');
        if (isLibraryCacheFresh(cacheKey)) {
          return;
        }
        setRefreshing(true);
      } else if (stale && !append) {
        setResult(stale);
        setLoading(false);
        setRefreshing(true);
        setLoadError('');
      } else if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setLoadError('');
      }

      try {
        if (searchType === 'new' && !query.trim()) {
          const { data } = await musicApi.get<SongSearchResult>('/api/music/new', {
            params: { limit: 36, language: preferredLanguage },
          });
          if (requestId !== fetchSeqRef.current) return;
          const next = {
            items: data.items || [],
            total: data.total || 0,
            page: 1,
            pages: 1,
            hasMore: false,
            searchType: 'new' as const,
            title: data.title || 'New & trending',
            subtitle: data.subtitle || 'Latest releases',
          };
          setResult(next);
          setLibraryCache(cacheKey, next);
          setPage(1);
          setHasMore(false);
          return;
        }

        const params: Record<string, string | number> = {
          per_page: 50,
          page: pageNum,
          type: searchType === 'auto' && pageNum > 1 ? 'song' : searchType,
          language: 'Global',
          prefer: preferredLanguage,
        };
        if (query.trim()) params.q = query.trim();
        const { data } = await musicApi.get<SongSearchResult>('/api/songs', { params });
        if (requestId !== fetchSeqRef.current) return;

        if (append) {
          setResult((prev) => {
            const seen = new Set(prev.items.map((s) => s.saavnId || s.id));
            const merged = [...prev.items];
            for (const song of data.items || []) {
              const key = song.saavnId || song.id;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(song);
              }
            }
            return {
              ...data,
              items: merged,
              total: Math.max(data.total || 0, merged.length),
            };
          });
          setGrouped((prev) => {
            if (!prev.songs.length) return prev;
            const seen = new Set(prev.songs.map((s) => s.saavnId || s.id));
            const songs = [...prev.songs];
            for (const song of data.items || []) {
              const key = song.saavnId || song.id;
              if (!seen.has(key)) {
                seen.add(key);
                songs.push(song);
              }
            }
            return { ...prev, songs, totalSongs: Math.max(prev.totalSongs || 0, songs.length) };
          });
        } else {
          const next: SongSearchResult = {
            ...data,
            items: data.items || [],
          };
          setResult(next);
          setLibraryCache(cacheKey, next);
        }
        setPage(pageNum);
        setHasMore(Boolean(data.hasMore) || (data.items || []).length >= 50);
        if (!append && query.trim()) {
          pushRecentSearch(query.trim(), searchType);
        }

        if (!append && !(data.items || []).length) {
          setLoadError('No results found. Try another song, artist, or movie.');
        }
      } catch {
        if (requestId !== fetchSeqRef.current) return;
        setLoadError('Could not load songs right now. Please try again.');
        if (!append) {
          setResult((prev) =>
            prev.items.length ? prev : { items: [], total: 0, page: 1, pages: 0, hasMore: false },
          );
        }
      } finally {
        if (requestId === fetchSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [query, searchType, preferredLanguage]
  );

  const fetchSuggestions = useCallback(
    async (text: string) => {
      if (text.trim().length < 2) {
        setSuggestions([]);
        return;
      }
      try {
        const params: Record<string, string> = {
          q: text.trim(),
          language: preferredLanguage,
        };
        const { data } = await musicApi.get<{ items: SearchSuggestion[] }>('/api/music/suggest', {
          params,
        });
        setSuggestions(Array.isArray(data) ? data : data.items || []);
      } catch {
        setSuggestions([]);
      }
    },
    [preferredLanguage]
  );

  const fetchGrouped = useCallback(async () => {
    const q = query.trim();
    if (!q && searchType !== 'new') {
      setGrouped({ query: '', artists: [], actors: [], movies: [], songs: [] });
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      if (searchType === 'new' && !q) {
        const { data } = await musicApi.get<SongSearchResult>('/api/music/new', {
          params: { limit: 40, language: preferredLanguage },
        });
        setGrouped({
          query: 'New',
          artists: [],
          actors: [],
          movies: [],
          songs: data.items || [],
          totalSongs: data.total,
          title: data.title,
        });
        setResult({
          items: data.items || [],
          total: data.total || 0,
          page: 1,
          pages: 1,
          title: data.title,
        });
        return;
      }
      const { data } = await musicApi.get<GroupedSearchResult & { hasMore?: boolean }>(
        '/api/music/search-grouped',
        {
          params: { q, per_page: 50, language: 'Global', prefer: preferredLanguage },
        },
      );
      if (searchType === 'auto' || searchType === 'new') {
        const songs = data.songs || [];
        setGrouped({
          query: data.query || q,
          artists: data.artists || [],
          actors: data.actors || [],
          movies: data.movies || [],
          songs,
          totalSongs: data.totalSongs,
          title: data.title,
          subtitle: data.subtitle,
        });
        setHasMore(Boolean(data.hasMore) || songs.length >= 50);
        setPage(1);
        setResult({
          items: songs,
          total: data.totalSongs || 0,
          page: 1,
          pages: 1,
          title: data.title,
          subtitle: data.subtitle,
        });
      } else {
        const songsRes = await musicApi.get<SongSearchResult>('/api/songs', {
          params: {
            q,
            type: searchType,
            per_page: 50,
            page: 1,
            language: 'Global',
            prefer: preferredLanguage,
          },
        });
        const songs = songsRes.data.items || [];
        setGrouped({
          query: q,
          artists: searchType === 'singer' ? data.artists || [] : [],
          actors: searchType === 'hero' ? data.actors || [] : [],
          movies: searchType === 'movie' ? data.movies || [] : [],
          songs,
          totalSongs: songsRes.data.total,
          title: songsRes.data.title || data.title,
          subtitle: songsRes.data.subtitle || data.subtitle,
        });
        setHasMore(Boolean(songsRes.data.hasMore) || songs.length >= 50);
        setPage(1);
        setResult({
          items: songs,
          total: songsRes.data.total || 0,
          page: 1,
          pages: 1,
          hasMore: Boolean(songsRes.data.hasMore),
          title: songsRes.data.title,
          subtitle: songsRes.data.subtitle,
        });
      }
    } catch {
      setGrouped({ query: q, artists: [], actors: [], movies: [], songs: [] });
      setLoadError('Search failed');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [query, searchType, preferredLanguage]);

  useEffect(() => {
    result.items.slice(0, 4).forEach((song) => prefetchSongAudio(song));
  }, [result.items]);

  useEffect(() => {
    setPage(1);
    const delay = query ? 400 : 0;
    const timer = setTimeout(() => {
      if (query.trim() || searchType === 'new') {
        void fetchGrouped();
      } else {
        void fetchSongs(1, false);
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [fetchSongs, fetchGrouped, query, searchType]);

  useEffect(() => {
    const timer = setTimeout(() => fetchSuggestions(query), 250);
    return () => clearTimeout(timer);
  }, [query, fetchSuggestions]);

  const applySuggestion = (s: SearchSuggestion) => {
    const label = s.label || s.query || '';
    if (s.type === 'singer') {
      navigate(`/music/artist/${encodeURIComponent(s.query || label)}`);
      return;
    }
    if (s.type === 'hero') {
      navigate(`/music/actor/${encodeURIComponent(s.query || label)}`);
      return;
    }
    if (s.type === 'movie') {
      navigate(`/music/movie/${encodeURIComponent(s.query || label)}`);
      return;
    }
    setSearchType('song');
    setQuery(s.query || label);
  };

  const runSearch = () => fetchSongs(1, false);

  const loadMore = () => {
    if (!hasMore || loadingMore) return;
    fetchSongs(page + 1, true);
  };

  const browseArtist = (name: string) => {
    navigate(`/music/artist/${encodeURIComponent(name)}`);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await musicApi.get<MusicHomeData>('/api/music/home', {
          params: { language: preferredLanguage },
        });
        if (cancelled) return;
        setHome(data);
      } catch {
        if (!cancelled) setHome(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [preferredLanguage]);

  const clearSearch = () => {
    setQuery('');
    setSearchType('auto');
    setPage(1);
    setGrouped({ query: '', artists: [], actors: [], movies: [], songs: [] });
  };

  const showBrowseHome = !query && searchType === 'auto';
  const firstName = (user?.name || 'there').split(/\s+/)[0];
  const greeting = useMemo(() => greetingForNow(), []);

  const popularArtists = home?.popularArtists?.length
    ? home.popularArtists.map((a) => a.name)
    : FEATURED_ARTISTS.filter((a) => a.lang === preferredLanguage).map((a) => a.name);

  const quickAccess = useMemo(() => {
    const items: {
      key: string;
      title: string;
      imageUrl?: string;
      gradient: string;
      onOpen: () => void;
    }[] = [];

    if (home?.likedSongs?.length) {
      items.push({
        key: 'liked',
        title: 'Liked Songs',
        imageUrl: home.likedSongs[0]?.imageUrl,
        gradient: 'from-indigo-600 to-violet-950',
        onOpen: () => playQueue(home.likedSongs!),
      });
    }
    if (home?.continueListening?.length) {
      items.push({
        key: 'continue',
        title: home.continueListening[0].songName,
        imageUrl: home.continueListening[0].imageUrl,
        gradient: 'from-violet-700 to-fuchsia-950',
        onOpen: () => playQueue(home.continueListening!),
      });
    }
    for (const mix of (home?.dailyMixes || []).slice(0, 2)) {
      items.push({
        key: mix.id,
        title: mix.title,
        imageUrl: mix.items?.[0]?.imageUrl,
        gradient: 'from-purple-600 to-indigo-950',
        onOpen: () => {
          if (mix.items?.length) playQueue(mix.items);
          else navigate(`/music/collection/${encodeURIComponent(mix.id)}`);
        },
      });
    }
    if (home?.trending?.length && items.length < 6) {
      items.push({
        key: 'trending',
        title: 'New releases',
        imageUrl: home.trending[0]?.imageUrl,
        gradient: 'from-fuchsia-600 to-rose-950',
        onOpen: () => playQueue(home.trending!),
      });
    }
    if (home?.charts?.length && items.length < 6) {
      items.push({
        key: 'charts',
        title: 'Top charts',
        imageUrl: home.charts[0]?.imageUrl,
        gradient: 'from-rose-600 to-orange-950',
        onOpen: () => playQueue(home.charts!),
      });
    }
    items.push({
      key: 'library',
      title: 'Your Library',
      gradient: 'from-slate-600 to-neutral-950',
      onOpen: () => navigate('/music/library'),
    });
    return items.slice(0, 6);
  }, [home, navigate, playQueue]);

  return (
    <div className="flex flex-col gap-5 lg:gap-7 w-full min-w-0 music-library-mobile max-lg:gap-4">
      <MusicSearchPanel
        variant="home"
        query={query}
        searchType={searchType}
        suggestions={suggestions}
        loading={loading}
        onQueryChange={setQuery}
        onSearchTypeChange={setSearchType}
        onSearch={runSearch}
        onApplySuggestion={applySuggestion}
        onClear={clearSearch}
        mobileSticky
      />

      {!showBrowseHome ? (
        <div className="music-library-results min-w-0">
          <SearchGroupedResults
            data={
              grouped.songs.length || grouped.artists.length || grouped.movies.length
                ? grouped
                : {
                    query,
                    artists: [],
                    actors: [],
                    movies: [],
                    songs: result.items,
                    totalSongs: result.total,
                    title: result.title,
                    subtitle: result.subtitle,
                  }
            }
            loading={loading && !grouped.songs.length && !result.items.length}
            focus={
              searchType === 'auto' || searchType === 'new'
                ? searchType === 'new'
                  ? 'song'
                  : 'all'
                : searchType === 'song'
                  ? 'song'
                  : searchType === 'singer'
                    ? 'singer'
                    : searchType === 'hero'
                      ? 'hero'
                      : searchType === 'movie'
                        ? 'movie'
                        : 'all'
            }
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
          />
          {loadError ? (
            <p className="text-sm text-white/50 mt-3">
              {loadError}{' '}
              <button type="button" className="text-violet-300 underline" onClick={runSearch}>
                Retry
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      {showBrowseHome ? (
        <div className="space-y-7 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {greeting}, {firstName}
              </h1>
              <p className="text-sm text-white/40 mt-1">
                {home?.language || preferredLanguage} · MoodSync Music
              </p>
            </div>
            <Link
              to="/music/search"
              className="text-sm font-semibold text-violet-300 hover:text-violet-200"
            >
              Search everything →
            </Link>
          </div>

          {/* Spotify-style quick access */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
            {quickAccess.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.onOpen}
                className="group flex items-center gap-3 rounded-md bg-white/8 hover:bg-white/14 transition overflow-hidden h-14 sm:h-16 text-left"
              >
                <div
                  className={`w-14 sm:w-16 h-full shrink-0 bg-gradient-to-br ${item.gradient} overflow-hidden`}
                >
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                  ) : item.key === 'liked' || item.key === 'library' ? (
                    <div className="w-full h-full flex items-center justify-center">
                      <Heart size={20} className="text-white fill-white" />
                    </div>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/80 text-lg font-bold">
                      ♪
                    </div>
                  )}
                </div>
                <span className="text-sm font-semibold truncate pr-3 flex-1">{item.title}</span>
                <span className="hidden sm:flex mr-3 w-9 h-9 rounded-full bg-violet-500 text-white opacity-0 group-hover:opacity-100 items-center justify-center shadow-lg shrink-0 transition">
                  <Play size={16} fill="currentColor" className="ml-0.5" />
                </span>
              </button>
            ))}
          </div>

          <SongRail
            title="Jump back in"
            songs={home?.continueListening || []}
            onPlay={(_s, list, idx) => playQueue(list, idx)}
            onPlayAll={() => home?.continueListening?.length && playQueue(home.continueListening)}
            showAllTo="/music/collection/continue"
          />

          {/* Daily Mixes as playlist cards — not full song dumps */}
          {(home?.dailyMixes?.length || 0) > 0 ? (
            <section className="space-y-3 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold">Made for you</h2>
              <div className="flex gap-4 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
                {home!.dailyMixes!.map((mix) => (
                  <button
                    key={mix.id}
                    type="button"
                    onClick={() => {
                      if (mix.items?.length) playQueue(mix.items);
                      else navigate(`/music/collection/${encodeURIComponent(mix.id)}`);
                    }}
                    className="w-[9.5rem] sm:w-40 shrink-0 text-left group"
                  >
                    <div className="relative mb-2.5 shadow-lg shadow-black/30 rounded-md overflow-hidden">
                      <MixCover songs={mix.items} fallback={String(mix.title.replace(/\D/g, '') || 'M')} />
                      <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-violet-500 text-white opacity-100 translate-y-0 lg:opacity-0 lg:translate-y-2 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 flex items-center justify-center shadow-lg transition">
                        <Play size={18} fill="currentColor" className="ml-0.5" />
                      </span>
                    </div>
                    <p className="text-sm font-semibold truncate">{mix.title}</p>
                    <p className="text-xs text-white/45 truncate mt-0.5">{mix.subtitle}</p>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <SongRail
            title="Recommended for today"
            songs={home?.madeForYou || []}
            onPlay={(_s, list, idx) => playQueue(list, idx)}
            onPlayAll={() => home?.madeForYou?.length && playQueue(home.madeForYou)}
            showAllTo="/music/collection/made-for-you"
          />

          <SongRail
            title="New releases"
            songs={home?.trending?.length ? home.trending : result.items}
            onPlay={(_s, list, idx) => playQueue(list, idx)}
            onPlayAll={() => {
              const list = home?.trending?.length ? home.trending : result.items;
              if (list.length) playQueue(list);
            }}
            showAllTo="/music/collection/trending"
          />

          <SongRail
            title="All languages · online"
            songs={home?.worldSongs || []}
            onPlay={(_s, list, idx) => playQueue(list, idx)}
            onPlayAll={() => home?.worldSongs?.length && playQueue(home.worldSongs)}
            showAllTo="/music/genre/all-languages"
          />

          {(home?.languageShelves || []).slice(0, 6).map((shelf) => (
            <SongRail
              key={shelf.language}
              title={shelf.title}
              songs={shelf.items}
              onPlay={(_s, list, idx) => playQueue(list, idx)}
              onPlayAll={() => shelf.items.length && playQueue(shelf.items)}
              showAllTo={`/music/genre/${encodeURIComponent(shelf.language.toLowerCase())}`}
            />
          ))}

          {popularArtists.length ? (
            <section className="space-y-3 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold">Popular artists</h2>
              <div className="flex gap-5 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
                {popularArtists.map((name) => {
                  const hue = artistHue(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => browseArtist(name)}
                      className="w-[6.5rem] sm:w-28 shrink-0 text-center group"
                    >
                      <div
                        className="aspect-square rounded-full mb-2.5 shadow-lg shadow-black/40 ring-2 ring-white/10 group-hover:ring-violet-300/40 group-hover:scale-[1.03] transition overflow-hidden flex items-center justify-center text-xl font-bold text-white relative"
                        style={{
                          background: `linear-gradient(145deg, hsl(${hue} 52% 40%), hsl(${(hue + 55) % 360} 58% 20%))`,
                        }}
                      >
                        {artistInitials(name)}
                        <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                          <Play size={22} fill="white" className="text-white ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-semibold truncate">{name}</p>
                      <p className="text-[11px] text-white/40 mt-0.5">Artist</p>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          <SongRail
            title="Charts"
            songs={home?.charts || []}
            onPlay={(_s, list, idx) => playQueue(list, idx)}
            onPlayAll={() => home?.charts?.length && playQueue(home.charts)}
            showAllTo="/music/collection/charts"
          />

          {(home?.vibes?.length || home?.genres?.length || home?.movieVibes?.length) ? (
            <section className="space-y-3 min-w-0">
              <div className="flex items-end justify-between gap-3">
                <h2 className="text-lg sm:text-xl font-bold">Browse all</h2>
                <Link
                  to="/music/search"
                  className="text-xs font-semibold uppercase tracking-wide text-white/45 hover:text-white"
                >
                  Search
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {[
                  ...(home?.vibes || []).slice(0, 6),
                  ...(home?.movieVibes || []).slice(0, 4),
                  ...(home?.genres || []).slice(0, 6),
                ]
                  .filter((g, i, arr) => arr.findIndex((x) => x.slug === g.slug) === i)
                  .slice(0, 12)
                  .map((g, idx) => {
                    const hues = [
                      'from-violet-600 to-fuchsia-900',
                      'from-indigo-600 to-violet-950',
                      'from-purple-600 to-rose-900',
                      'from-fuchsia-600 to-violet-950',
                      'from-violet-700 to-indigo-950',
                      'from-rose-600 to-purple-950',
                    ];
                    return (
                      <Link
                        key={g.slug}
                        to={`/music/genre/${encodeURIComponent(g.slug)}`}
                        className={`relative h-24 sm:h-28 rounded-xl overflow-hidden bg-gradient-to-br ${hues[idx % hues.length]} p-3.5 hover:scale-[1.02] transition shadow-lg shadow-black/25`}
                      >
                        <p className="text-base sm:text-lg font-bold leading-tight pr-6">{g.title}</p>
                        <p className="text-[11px] text-white/65 mt-1 truncate">{g.hint}</p>
                      </Link>
                    );
                  })}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
