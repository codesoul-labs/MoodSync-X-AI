import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock3,
  Heart,
  LayoutGrid,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import api, { musicApi } from '../api/client';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import {
  cacheLikedSongs,
  cacheRecentSongs,
  getOfflineLikedSongs,
  getOfflineRecentSongs,
} from '../lib/offlineLibrary';
import { listDownloadedSongs } from '../lib/offlineDownloads';
import type { Song } from '../types/music';

type Filter = 'all' | 'playlists' | 'artists' | 'liked' | 'recent' | 'offline';

interface PlaylistSummary {
  id: string;
  playlistName: string;
  songCount: number;
}

interface FollowedArtist {
  name: string;
  language?: string;
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'artists', label: 'Artists' },
  { id: 'liked', label: 'Liked' },
  { id: 'recent', label: 'Recent' },
  { id: 'offline', label: 'Offline' },
];

const TILE_COLORS = [
  'from-violet-600 to-indigo-900',
  'from-violet-600 to-fuchsia-900',
  'from-rose-600 to-orange-900',
  'from-sky-600 to-blue-900',
  'from-amber-500 to-rose-800',
  'from-fuchsia-600 to-purple-900',
];

function tileColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h + seed.charCodeAt(i) * (i + 1)) % TILE_COLORS.length;
  return TILE_COLORS[h];
}

function CoverMosaic({ songs, fallback }: { songs: Song[]; fallback: string }) {
  const covers = songs.map((s) => s.imageUrl).filter(Boolean).slice(0, 4) as string[];
  if (covers.length >= 4) {
    return (
      <div className="w-full h-full grid grid-cols-2 grid-rows-2">
        {covers.map((src, i) => (
          <img key={`${src}-${i}`} src={src} alt="" className="w-full h-full object-cover" />
        ))}
      </div>
    );
  }
  if (covers[0]) {
    return <img src={covers[0]} alt="" className="w-full h-full object-cover" />;
  }
  return (
    <div className={`w-full h-full bg-gradient-to-br ${tileColor(fallback)} flex items-center justify-center`}>
      <span className="text-3xl font-black text-white/90">{fallback.slice(0, 1).toUpperCase()}</span>
    </div>
  );
}

function TrackTable({
  items,
  loading,
  emptyTitle,
  emptyHint,
  emptyCta,
}: {
  items: Song[];
  loading?: boolean;
  emptyTitle: string;
  emptyHint: string;
  emptyCta?: { to: string; label: string };
}) {
  const { playQueue, current, playing } = useMusicPlayer();

  if (loading) {
    return (
      <div className="space-y-1">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-14 rounded-md bg-white/5 animate-pulse" />
        ))}
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="py-16 text-center space-y-3">
        <div className="mx-auto w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/30">
          <Heart size={28} />
        </div>
        <p className="text-lg font-semibold text-white/80">{emptyTitle}</p>
        <p className="text-sm text-white/45 max-w-sm mx-auto">{emptyHint}</p>
        {emptyCta ? (
          <Link
            to={emptyCta.to}
            className="inline-flex mt-2 px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold hover:scale-105 transition"
          >
            {emptyCta.label}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center gap-3 mb-4">
        <button
          type="button"
          onClick={() => playQueue(items)}
          className="w-12 h-12 rounded-full bg-violet-500 text-white flex items-center justify-center hover:scale-105 transition shadow-lg shadow-violet-900/25"
          aria-label="Play all"
        >
          <Play size={22} fill="currentColor" className="ml-0.5" />
        </button>
        <button
          type="button"
          onClick={() => playQueue([...items].sort(() => Math.random() - 0.5))}
          className="w-10 h-10 rounded-full border border-white/20 text-white/70 hover:text-white hover:border-white/40 flex items-center justify-center"
          aria-label="Shuffle"
        >
          <Shuffle size={18} />
        </button>
        <p className="text-sm text-white/40 ml-1">{items.length} songs</p>
      </div>

      <div className="hidden sm:grid grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)] gap-3 px-3 py-2 text-xs uppercase tracking-wider text-white/35 border-b border-white/10 mb-1">
        <span className="text-center">#</span>
        <span>Title</span>
        <span>Artist</span>
        <span className="hidden md:block">Album</span>
      </div>

      <div className="space-y-0.5">
        {items.map((song, idx) => {
          const isActive =
            current?.id === song.id || (!!current?.saavnId && current.saavnId === song.saavnId);
          return (
            <button
              key={`${song.id}-${idx}`}
              type="button"
              onClick={() => playQueue(items, idx)}
              className={`w-full grid grid-cols-[2.5rem_minmax(0,1fr)] sm:grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)] gap-3 items-center px-2 sm:px-3 py-2 rounded-md text-left transition group ${
                isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
              }`}
            >
              <span className="text-sm text-white/40 text-center tabular-nums relative h-5">
                <span className={`group-hover:hidden ${isActive && playing ? 'hidden' : ''}`}>{idx + 1}</span>
                <span
                  className={`absolute inset-0 items-center justify-center ${
                    isActive && playing ? 'flex' : 'hidden group-hover:flex'
                  } text-white`}
                >
                  {isActive && playing ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </span>
              </span>
              <div className="flex items-center gap-3 min-w-0">
                {song.imageUrl ? (
                  <img src={song.imageUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded bg-white/10 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className={`text-sm font-medium truncate ${isActive ? 'text-violet-300' : ''}`}>
                    {song.songName}
                  </p>
                  <p className="text-xs text-white/45 truncate sm:hidden">{song.artist}</p>
                </div>
              </div>
              <p className="hidden sm:block text-sm text-white/50 truncate">{song.artist}</p>
              <p className="hidden md:block text-sm text-white/40 truncate">{song.movie || song.album || '—'}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function MusicYourLibraryPage() {
  const { playQueue } = useMusicPlayer();
  const [liked, setLiked] = useState<Song[]>(() => getOfflineLikedSongs());
  const [recent, setRecent] = useState<Song[]>(() => getOfflineRecentSongs());
  const [offlineSongs, setOfflineSongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [artists, setArtists] = useState<FollowedArtist[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineNote, setOfflineNote] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const refreshDownloads = useCallback(async () => {
    try {
      const downloads = await listDownloadedSongs();
      setOfflineSongs(downloads);
    } catch {
      setOfflineSongs([]);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setOfflineNote('');
    try {
      const [likesRes, recentRes, playlistsRes, followingRes] = await Promise.all([
        musicApi.get<{ items: Song[] }>('/api/music/likes', { params: { limit: 200 } }),
        musicApi.get<{ items: Song[] }>('/api/music/recent', { params: { limit: 80 } }),
        api.get<PlaylistSummary[]>('/api/playlists').catch(() => ({ data: [] as PlaylistSummary[] })),
        musicApi
          .get<{ items: FollowedArtist[] }>('/api/music/following')
          .catch(() => ({ data: { items: [] } })),
      ]);
      const likedItems = likesRes.data.items || [];
      const recentItems = recentRes.data.items || [];
      setLiked(likedItems);
      setRecent(recentItems);
      setPlaylists(Array.isArray(playlistsRes.data) ? playlistsRes.data : []);
      setArtists(followingRes.data.items || []);
      cacheLikedSongs(likedItems);
      cacheRecentSongs(recentItems);
      await refreshDownloads();
    } catch {
      const offlineLiked = getOfflineLikedSongs();
      const offlineRecent = getOfflineRecentSongs();
      setLiked(offlineLiked);
      setRecent(offlineRecent);
      await refreshDownloads();
      const downloads = await listDownloadedSongs().catch(() => [] as Song[]);
      if (offlineLiked.length || offlineRecent.length || downloads.length) {
        setOfflineNote(
          `Offline mode · ${downloads.length} downloaded song${downloads.length === 1 ? '' : 's'}`,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [refreshDownloads]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onChange = () => void refreshDownloads();
    window.addEventListener('moodsync:downloads-changed', onChange);
    return () => window.removeEventListener('moodsync:downloads-changed', onChange);
  }, [refreshDownloads]);

  const needle = q.trim().toLowerCase();

  const filteredLiked = useMemo(
    () =>
      !needle
        ? liked
        : liked.filter(
            (s) =>
              s.songName?.toLowerCase().includes(needle) ||
              s.artist?.toLowerCase().includes(needle) ||
              s.movie?.toLowerCase().includes(needle),
          ),
    [liked, needle],
  );

  const filteredRecent = useMemo(
    () =>
      !needle
        ? recent
        : recent.filter(
            (s) =>
              s.songName?.toLowerCase().includes(needle) ||
              s.artist?.toLowerCase().includes(needle) ||
              s.movie?.toLowerCase().includes(needle),
          ),
    [recent, needle],
  );

  const filteredPlaylists = useMemo(
    () =>
      !needle
        ? playlists
        : playlists.filter((p) => p.playlistName.toLowerCase().includes(needle)),
    [playlists, needle],
  );

  const filteredArtists = useMemo(
    () => (!needle ? artists : artists.filter((a) => a.name.toLowerCase().includes(needle))),
    [artists, needle],
  );

  const filteredOffline = useMemo(
    () =>
      !needle
        ? offlineSongs
        : offlineSongs.filter(
            (s) =>
              s.songName?.toLowerCase().includes(needle) ||
              s.artist?.toLowerCase().includes(needle) ||
              s.language?.toLowerCase().includes(needle) ||
              s.movie?.toLowerCase().includes(needle),
          ),
    [offlineSongs, needle],
  );

  const showTracks = filter === 'liked' || filter === 'recent' || filter === 'offline';
  const trackItems =
    filter === 'liked' ? filteredLiked : filter === 'offline' ? filteredOffline : filteredRecent;

  return (
    <div className="w-full min-w-0 space-y-5 lg:-mx-2 lg:px-2">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2">
            <LayoutGrid size={22} className="text-white/50 shrink-0" />
            Your Library
          </h1>
          {offlineNote ? <p className="text-xs text-amber-200/80 mt-1">{offlineNote}</p> : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((o) => !o)}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
              searchOpen || q ? 'bg-white text-neutral-900' : 'bg-white/8 text-white/70 hover:bg-white/12'
            }`}
            aria-label="Search library"
          >
            {searchOpen || q ? <X size={18} /> : <Search size={18} />}
          </button>
          <Link
            to="/playlists"
            className="hidden sm:inline-flex h-10 px-4 rounded-full bg-white/8 hover:bg-white/12 text-sm font-medium items-center gap-2 border border-white/10"
          >
            <ListMusic size={15} /> New playlist
          </Link>
        </div>
      </header>

      {(searchOpen || q) && (
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search in Your Library"
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white text-neutral-900 placeholder:text-neutral-500 text-sm font-medium outline-none ring-2 ring-transparent focus:ring-violet-400/40"
          />
        </div>
      )}

      {/* Filter chips — Spotify style */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin pb-0.5">
        {FILTERS.map(({ id, label }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm font-medium transition border ${
                active
                  ? 'bg-white text-neutral-900 border-white'
                  : 'bg-white/[0.06] text-white/70 border-white/10 hover:border-white/25 hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Detail track views */}
      {showTracks ? (
        <section>
          <div className="flex items-end justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xl font-bold">
                {filter === 'liked'
                  ? 'Liked Songs'
                  : filter === 'offline'
                    ? 'Offline songs'
                    : 'Recently played'}
              </h2>
              <p className="text-xs text-white/40 mt-0.5">
                {filter === 'liked'
                  ? 'Songs you saved with a heart'
                  : filter === 'offline'
                    ? `${filteredOffline.length} downloaded · play without internet`
                    : 'Pick up where you left off'}
              </p>
            </div>
            {filter === 'liked' && liked.length > 0 ? (
              <Link to="/music/collection/liked" className="text-sm text-white/50 hover:text-white">
                Open collection
              </Link>
            ) : null}
          </div>
          <TrackTable
            items={trackItems}
            loading={loading}
            emptyTitle={
              filter === 'liked'
                ? 'Songs you like will appear here'
                : filter === 'offline'
                  ? 'No downloads yet'
                  : 'Nothing played yet'
            }
            emptyHint={
              filter === 'liked'
                ? 'Save tracks by tapping the heart on any song.'
                : filter === 'offline'
                  ? 'Play any real song, tap Download on the player, then it shows up here for offline.'
                  : 'Start listening and your history shows up here.'
            }
            emptyCta={{ to: '/music', label: 'Browse music' }}
          />
        </section>
      ) : null}

      {/* Artists grid */}
      {filter === 'artists' ? (
        <section className="space-y-4">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-square rounded-full bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : filteredArtists.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <Mic2 size={32} className="mx-auto text-white/25" />
              <p className="text-white/55 text-sm">Follow artists from their pages to see them here.</p>
              <Link to="/music" className="inline-flex px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold">
                Find artists
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
              {filteredArtists.map((a) => (
                <Link
                  key={a.name}
                  to={`/music/artist/${encodeURIComponent(a.name)}`}
                  className="group text-center space-y-3"
                >
                  <div
                    className={`mx-auto w-full max-w-[9.5rem] aspect-square rounded-full bg-gradient-to-br ${tileColor(
                      a.name,
                    )} shadow-lg shadow-black/30 flex items-center justify-center text-3xl font-black group-hover:scale-[1.03] transition`}
                  >
                    {a.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-semibold truncate text-sm">{a.name}</p>
                    <p className="text-xs text-white/40">Artist</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Playlists-only */}
      {filter === 'playlists' ? (
        <section className="space-y-3">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 rounded-lg bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : filteredPlaylists.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ListMusic size={32} className="mx-auto text-white/25" />
              <p className="text-white/55 text-sm">Create a playlist to organize your favorite tracks.</p>
              <Link
                to="/playlists"
                className="inline-flex px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold"
              >
                Create playlist
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {filteredPlaylists.map((p) => (
                <Link
                  key={p.id}
                  to="/playlists"
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.06] transition group"
                >
                  <div
                    className={`w-14 h-14 rounded-md bg-gradient-to-br ${tileColor(
                      p.playlistName,
                    )} flex items-center justify-center shrink-0 shadow-md`}
                  >
                    <ListMusic size={22} className="text-white/90" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold truncate group-hover:text-white">{p.playlistName}</p>
                    <p className="text-xs text-white/40">
                      Playlist · {p.songCount} song{p.songCount === 1 ? '' : 's'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* All — Spotify library mix */}
      {filter === 'all' ? (
        <section className="space-y-6">
          {/* Pinned / featured rows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                if (liked.length) playQueue(liked);
                else setFilter('liked');
              }}
              className="flex items-center gap-0 rounded-lg overflow-hidden bg-white/[0.07] hover:bg-white/[0.12] transition text-left group h-[4.5rem]"
            >
              <div className="w-[4.5rem] h-full bg-gradient-to-br from-indigo-500 via-violet-600 to-pink-500 flex items-center justify-center shrink-0">
                <Heart size={28} fill="white" className="text-white drop-shadow" />
              </div>
              <div className="px-4 min-w-0 flex-1">
                <p className="font-bold truncate">Liked Songs</p>
                <p className="text-xs text-white/45">{liked.length} songs</p>
              </div>
              {liked.length > 0 ? (
                <span className="mr-3 w-10 h-10 rounded-full bg-violet-500 text-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 flex items-center justify-center shadow-lg transition shrink-0">
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                if (recent.length) playQueue(recent);
                else setFilter('recent');
              }}
              className="flex items-center gap-0 rounded-lg overflow-hidden bg-white/[0.07] hover:bg-white/[0.12] transition text-left group h-[4.5rem]"
            >
              <div className="w-[4.5rem] h-full shrink-0 overflow-hidden">
                <CoverMosaic songs={recent} fallback="R" />
              </div>
              <div className="px-4 min-w-0 flex-1">
                <p className="font-bold truncate">Recently played</p>
                <p className="text-xs text-white/45">{recent.length} songs</p>
              </div>
              {recent.length > 0 ? (
                <span className="mr-3 w-10 h-10 rounded-full bg-violet-500 text-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 flex items-center justify-center shadow-lg transition shrink-0">
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                if (offlineSongs.length) playQueue(offlineSongs);
                else setFilter('offline');
              }}
              className="flex items-center gap-0 rounded-lg overflow-hidden bg-white/[0.07] hover:bg-white/[0.12] transition text-left group h-[4.5rem] sm:col-span-2"
            >
              <div className="w-[4.5rem] h-full bg-gradient-to-br from-emerald-600 via-teal-700 to-violet-900 flex items-center justify-center shrink-0">
                <LayoutGrid size={26} className="text-white drop-shadow" />
              </div>
              <div className="px-4 min-w-0 flex-1">
                <p className="font-bold truncate">Downloaded</p>
                <p className="text-xs text-white/45">
                  {offlineSongs.length} song{offlineSongs.length === 1 ? '' : 's'} · ready offline
                </p>
              </div>
              {offlineSongs.length > 0 ? (
                <span className="mr-3 w-10 h-10 rounded-full bg-violet-500 text-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 flex items-center justify-center shadow-lg transition shrink-0">
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                </span>
              ) : null}
            </button>
          </div>

          {/* Library list */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-1 mb-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/35">In your library</p>
              <button
                type="button"
                onClick={() => setFilter('recent')}
                className="text-xs text-white/40 hover:text-white inline-flex items-center gap-1"
              >
                <Clock3 size={12} /> Recents
              </button>
            </div>

            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-16 rounded-lg bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setFilter('liked')}
                  className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.06] text-left transition"
                >
                  <div className="w-14 h-14 rounded-md bg-gradient-to-br from-indigo-500 via-violet-600 to-pink-500 flex items-center justify-center shrink-0 shadow-md">
                    <Heart size={24} fill="white" className="text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold">Liked Songs</p>
                    <p className="text-xs text-white/40">
                      Playlist · {liked.length} song{liked.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFilter('recent')}
                  className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.06] text-left transition"
                >
                  <div className="w-14 h-14 rounded-md overflow-hidden shrink-0 shadow-md bg-white/10">
                    <CoverMosaic songs={recent} fallback="R" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold">Recently played</p>
                    <p className="text-xs text-white/40">
                      Playlist · {recent.length} song{recent.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </button>

                {filteredPlaylists.map((p) => (
                  <Link
                    key={p.id}
                    to="/playlists"
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.06] transition"
                  >
                    <div
                      className={`w-14 h-14 rounded-md bg-gradient-to-br ${tileColor(
                        p.playlistName,
                      )} flex items-center justify-center shrink-0 shadow-md`}
                    >
                      <ListMusic size={22} className="text-white/90" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{p.playlistName}</p>
                      <p className="text-xs text-white/40">
                        Playlist · {p.songCount} song{p.songCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  </Link>
                ))}

                {filteredArtists.map((a) => (
                  <Link
                    key={a.name}
                    to={`/music/artist/${encodeURIComponent(a.name)}`}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.06] transition"
                  >
                    <div
                      className={`w-14 h-14 rounded-full bg-gradient-to-br ${tileColor(
                        a.name,
                      )} flex items-center justify-center shrink-0 shadow-md text-lg font-black`}
                    >
                      {a.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{a.name}</p>
                      <p className="text-xs text-white/40">Artist</p>
                    </div>
                  </Link>
                ))}

                {!liked.length && !recent.length && !playlists.length && !artists.length ? (
                  <div className="py-14 text-center space-y-3">
                    <p className="text-white/55 text-sm">Your library is empty — like songs, follow artists, or make a playlist.</p>
                    <Link
                      to="/music"
                      className="inline-flex px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold"
                    >
                      Browse music
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
