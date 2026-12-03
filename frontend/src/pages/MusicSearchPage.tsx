import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { musicApi, getApiErrorMessage } from '../api/client';
import MusicSearchPanel from '../components/MusicSearchPanel';
import SearchBrowseHub from '../components/SearchBrowseHub';
import SearchGroupedResults, {
  type GroupedSearchResult,
} from '../components/SearchGroupedResults';
import { useAuth } from '../context/AuthContext';
import { pushRecentSearch } from '../lib/recentSearches';
import type { SearchSuggestion, SearchType, SongSearchResult } from '../types/music';

const EMPTY_GROUPED: GroupedSearchResult = {
  query: '',
  artists: [],
  actors: [],
  movies: [],
  songs: [],
};

const PAGE_SIZE = 50;

const VALID_TYPES = new Set<SearchType>(['auto', 'song', 'singer', 'movie', 'hero', 'new']);

export default function MusicSearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const preferredLanguage = user?.preferredLanguage || 'Hindi';
  const searchLanguage = 'Global';
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [searchType, setSearchType] = useState<SearchType>(() => {
    const t = searchParams.get('type') as SearchType | null;
    return t && VALID_TYPES.has(t) ? t : 'auto';
  });
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [grouped, setGrouped] = useState<GroupedSearchResult>(EMPTY_GROUPED);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSuggestions = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    try {
      const { data } = await musicApi.get<{ items: SearchSuggestion[] }>('/api/music/suggest', {
        params: { q: q.trim(), language: searchLanguage },
      });
      setSuggestions(data.items || []);
    } catch {
      setSuggestions([]);
    }
  }, []);

  const runSearch = useCallback(async () => {
    const q = query.trim();
    if (!q && searchType !== 'new') {
      setGrouped(EMPTY_GROUPED);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    setPage(1);
    setHasMore(false);
    if (q) pushRecentSearch(q, searchType);

    try {
      if (searchType === 'new') {
        const { data } = await musicApi.get<SongSearchResult>('/api/music/catalog/page', {
          params: { language: 'Global', page: 1, per_page: PAGE_SIZE },
        });
        const songs = data.items || [];
        setGrouped({
          query: q || 'New',
          artists: [],
          actors: [],
          movies: [],
          songs,
          totalSongs: data.total,
          title: data.title || 'New releases worldwide',
          subtitle: data.subtitle || 'Keep loading for more songs',
        });
        setHasMore(data.hasMore !== false && songs.length > 0);
      } else if (searchType === 'auto') {
        const { data } = await musicApi.get<GroupedSearchResult & { hasMore?: boolean }>(
          '/api/music/search-grouped',
          {
            params: {
              q,
              per_page: PAGE_SIZE,
              language: searchLanguage,
              prefer: preferredLanguage,
            },
          },
        );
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
        setHasMore(Boolean(data.hasMore) || songs.length >= PAGE_SIZE);
        if (!songs.length && !(data.artists || []).length && !(data.movies || []).length) {
          setError('No results found. Try another song, artist, or movie name.');
        }
      } else {
        const [groupedRes, songsRes] = await Promise.all([
          musicApi.get<GroupedSearchResult>('/api/music/search-grouped', {
            params: {
              q,
              per_page: PAGE_SIZE,
              language: searchLanguage,
              prefer: preferredLanguage,
            },
          }),
          musicApi.get<SongSearchResult>('/api/songs', {
            params: {
              q,
              type: searchType,
              per_page: PAGE_SIZE,
              page: 1,
              language: searchLanguage,
              prefer: preferredLanguage,
            },
          }),
        ]);
        const g = groupedRes.data;
        const songs = songsRes.data.items || [];
        setGrouped({
          query: q,
          artists: searchType === 'singer' ? g.artists || [] : [],
          actors: searchType === 'hero' ? g.actors || [] : [],
          movies: searchType === 'movie' ? g.movies || [] : [],
          songs,
          totalSongs: songsRes.data.total,
          title: songsRes.data.title || g.title,
          subtitle: songsRes.data.subtitle || g.subtitle,
        });
        setHasMore(Boolean(songsRes.data.hasMore) || songs.length >= PAGE_SIZE);
        if (!songs.length && !(g.artists || []).length && !(g.movies || []).length) {
          setError('No results found for this filter.');
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Search failed — check your connection and retry.'));
      setGrouped(EMPTY_GROUPED);
    } finally {
      setLoading(false);
    }
  }, [query, searchType, preferredLanguage]);

  const loadMore = useCallback(async () => {
    const q = query.trim();
    if (!q && searchType !== 'new') return;
    const next = page + 1;
    setLoadingMore(true);
    try {
      const useCatalog = searchType === 'new' || !q;
      const { data } = useCatalog
        ? await musicApi.get<SongSearchResult>('/api/music/catalog/page', {
            params: { language: 'Global', page: next, per_page: PAGE_SIZE },
          })
        : await musicApi.get<SongSearchResult>('/api/songs', {
            params: {
              q,
              type: searchType === 'auto' ? 'song' : searchType,
              per_page: PAGE_SIZE,
              page: next,
              language: searchLanguage,
              prefer: preferredLanguage,
            },
          });
      const more = data.items || [];
      setGrouped((prev) => {
        const seen = new Set(prev.songs.map((s) => s.saavnId || s.id));
        const merged = [...prev.songs];
        for (const song of more) {
          const key = song.saavnId || song.id;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(song);
          }
        }
        return {
          ...prev,
          songs: merged,
          totalSongs: Math.max(prev.totalSongs || 0, merged.length, data.total || 0),
          subtitle: data.subtitle || prev.subtitle,
        };
      });
      setPage(next);
      setHasMore(more.length > 0 && data.hasMore !== false);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [query, searchType, page, preferredLanguage, searchLanguage]);

  useEffect(() => {
    if (suggestRef.current) clearTimeout(suggestRef.current);
    suggestRef.current = setTimeout(() => void fetchSuggestions(query), 250);
    return () => {
      if (suggestRef.current) clearTimeout(suggestRef.current);
    };
  }, [query, fetchSuggestions]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim() && searchType !== 'new') {
      setGrouped(EMPTY_GROUPED);
      setError('');
      setSearchParams({}, { replace: true });
      return;
    }
    debounceRef.current = setTimeout(() => void runSearch(), 380);
    const next = new URLSearchParams();
    if (query.trim()) next.set('q', query.trim());
    if (searchType !== 'auto') next.set('type', searchType);
    setSearchParams(next, { replace: true });
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, searchType, runSearch, setSearchParams]);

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
    setQuery(label);
    setSearchType('song');
  };

  const focus =
    searchType === 'auto' || searchType === 'new'
      ? 'all'
      : searchType === 'song'
        ? 'song'
        : searchType === 'singer'
          ? 'singer'
          : searchType === 'hero'
            ? 'hero'
            : searchType === 'movie'
              ? 'movie'
              : 'all';

  const hasQuery = Boolean(query.trim()) || searchType === 'new';

  return (
    <div className="w-full min-w-0 space-y-6 lg:-mx-2 lg:px-2 pb-4">
      <MusicSearchPanel
        variant="page"
        query={query}
        searchType={searchType}
        suggestions={suggestions}
        loading={loading}
        onQueryChange={setQuery}
        onSearchTypeChange={setSearchType}
        onSearch={() => void runSearch()}
        onApplySuggestion={applySuggestion}
        onClear={() => {
          setQuery('');
          setGrouped(EMPTY_GROUPED);
          setError('');
          setSearchType('auto');
          setHasMore(false);
          setPage(1);
        }}
      />

      {error ? <p className="text-sm text-rose-300">{error}</p> : null}

      {!hasQuery && !loading ? (
        <SearchBrowseHub
          preferredLanguage={preferredLanguage}
          onPickRecent={(q, type) => {
            if (type) setSearchType(type as SearchType);
            setQuery(q);
          }}
        />
      ) : null}

      {hasQuery ? (
        <SearchGroupedResults
          data={grouped}
          loading={loading}
          focus={searchType === 'new' ? 'song' : focus}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={() => void loadMore()}
        />
      ) : null}
    </div>
  );
}
