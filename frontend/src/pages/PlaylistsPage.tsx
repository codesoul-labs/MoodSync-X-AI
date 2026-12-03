import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ListMusic,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { isAxiosError } from 'axios';
import api, { getApiErrorMessage } from '../api/client';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { prefetchSongAudio } from '../lib/audioResolve';
import {
  buildSongPayload,
  isSongInPlaylist,
  normalizePlaylistSong,
  normalizePlaylistSongs,
} from '../lib/playlistUtils';
import type { Song, SongSearchResult } from '../types/music';

interface PlaylistSummary {
  id: string;
  playlistName: string;
  songCount: number;
  creationDate?: string;
}

interface PlaylistDetail extends PlaylistSummary {
  songs: Song[];
}

const TILE_COLORS = [
  'from-violet-600 to-fuchsia-900',
  'from-violet-600 to-indigo-900',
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

function formatDate(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function CoverArt({ songs, name }: { songs?: Song[]; name: string }) {
  const covers = (songs || []).map((s) => s.imageUrl).filter(Boolean).slice(0, 4) as string[];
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
    <div className={`w-full h-full bg-gradient-to-br ${tileColor(name)} flex items-center justify-center`}>
      <ListMusic size={28} className="text-white/85" />
    </div>
  );
}

export default function PlaylistsPage() {
  const { playQueue, playSong, current, playing } = useMusicPlayer();
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [name, setName] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<PlaylistDetail | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<PlaylistSummary[]>('/api/playlists');
      setPlaylists(data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load playlists'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [load]);

  const open = useCallback(async (id: string) => {
    setDetailLoading(true);
    setError('');
    try {
      const { data } = await api.get<PlaylistDetail>(`/api/playlists/${id}`);
      const normalized: PlaylistDetail = {
        ...data,
        songs: normalizePlaylistSongs(data.songs),
      };
      setSelected(normalized);
      setRenameValue(normalized.playlistName);
      setRenaming(false);
      setSearchQuery('');
      setSearchResults([]);
      normalized.songs.slice(0, 5).forEach((song) => prefetchSongAudio(song));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not open playlist'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const searchCatalog = useCallback(async (q: string) => {
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const { data } = await api.get<SongSearchResult>('/api/songs', {
        params: { q: q.trim(), per_page: 20 },
      });
      setSearchResults((data.items || []).map(normalizePlaylistSong));
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    const timer = setTimeout(() => void searchCatalog(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery, searchCatalog, selected]);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    setError('');
    try {
      const { data } = await api.post<PlaylistSummary>('/api/playlists', { playlistName: trimmed });
      setName('');
      setCreateOpen(false);
      await load();
      await open(data.id);
      showToast(`Created "${trimmed}"`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not create playlist'));
    } finally {
      setCreating(false);
    }
  };

  const playlistSongs = selected?.songs ?? [];

  const checkInPlaylist = useCallback(
    (song: Song) => isSongInPlaylist(song, playlistSongs),
    [playlistSongs],
  );

  const addSong = async (song: Song) => {
    if (!selected || checkInPlaylist(song)) return;
    setAddingId(song.id);
    setError('');
    try {
      const { data } = await api.post<PlaylistDetail>(
        `/api/playlists/${selected.id}/songs`,
        buildSongPayload(song),
      );
      const updated: PlaylistDetail = {
        ...data,
        songs: normalizePlaylistSongs(data.songs),
      };
      setSelected(updated);
      await load();
      prefetchSongAudio(normalizePlaylistSong(song));
      showToast(`Added "${song.songName}"`);
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 409) {
        showToast('Song is already in this playlist');
        await open(selected.id);
      } else {
        setError(getApiErrorMessage(err, 'Could not add song'));
      }
    } finally {
      setAddingId(null);
    }
  };

  const removeSong = async (songId: string) => {
    if (!selected) return;
    setRemovingId(songId);
    setError('');
    try {
      const { data } = await api.delete<PlaylistDetail>(`/api/playlists/${selected.id}/songs/${songId}`);
      setSelected({ ...data, songs: normalizePlaylistSongs(data.songs) });
      await load();
      showToast('Song removed');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not remove song'));
    } finally {
      setRemovingId(null);
    }
  };

  const renamePlaylist = async () => {
    if (!selected || !renameValue.trim()) return;
    try {
      const { data } = await api.patch<PlaylistSummary>(`/api/playlists/${selected.id}`, {
        playlistName: renameValue.trim(),
      });
      setSelected({ ...selected, playlistName: data.playlistName });
      setRenaming(false);
      await load();
      showToast('Playlist renamed');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not rename playlist'));
    }
  };

  const deletePlaylist = async (id: string) => {
    if (!window.confirm('Delete this playlist? This cannot be undone.')) return;
    try {
      await api.delete(`/api/playlists/${id}`);
      if (selected?.id === id) {
        setSelected(null);
        setSearchQuery('');
        setSearchResults([]);
      }
      await load();
      showToast('Playlist deleted');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not delete playlist'));
    }
  };

  const shufflePlay = () => {
    if (!playlistSongs.length) return;
    playQueue([...playlistSongs].sort(() => Math.random() - 0.5));
  };

  const filteredPlaylists = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((p) => p.playlistName.toLowerCase().includes(q));
  }, [playlists, listFilter]);

  const totalSongs = useMemo(
    () => playlists.reduce((sum, p) => sum + (p.songCount || 0), 0),
    [playlists],
  );

  const closeDetail = () => {
    setSelected(null);
    setSearchQuery('');
    setSearchResults([]);
    setRenaming(false);
  };

  /* ── Detail view ───────────────────────────────────────── */
  if (selected || detailLoading) {
    const title = selected?.playlistName || 'Loading…';
    const gradient = `from-violet-800/80 via-purple-950/90 to-[#0b0b12]`;

    return (
      <div className="w-full min-w-0 lg:-mx-2">
        {toast ? (
          <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-violet-500/95 text-sm font-medium text-white shadow-lg">
            {toast}
          </div>
        ) : null}

        {error ? (
          <div className="mx-4 sm:mx-6 lg:mx-8 mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="shrink-0">
              Dismiss
            </button>
          </div>
        ) : null}

        <section className="relative overflow-hidden rounded-none lg:rounded-2xl border-0 lg:border lg:border-white/10">
          <div className={`absolute inset-0 bg-gradient-to-b ${gradient}`} />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(255,255,255,0.12),_transparent_50%)]" />

          <div className="relative px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:pb-8">
            <button
              type="button"
              onClick={closeDetail}
              className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white mb-5"
            >
              <ArrowLeft size={16} /> Back to Playlists
            </button>

            {detailLoading && !selected ? (
              <div className="flex items-end gap-6">
                <div className="w-44 h-44 sm:w-52 sm:h-52 rounded bg-white/10 animate-pulse shrink-0" />
                <div className="space-y-3 flex-1">
                  <div className="h-4 w-24 bg-white/10 rounded animate-pulse" />
                  <div className="h-12 w-2/3 bg-white/10 rounded animate-pulse" />
                </div>
              </div>
            ) : selected ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-5 sm:gap-7">
                <div className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded shadow-2xl shadow-black/50 overflow-hidden">
                  <CoverArt songs={playlistSongs} name={selected.playlistName} />
                </div>

                <div className="min-w-0 flex-1 pb-1">
                  <p className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-white/80">
                    Playlist
                  </p>
                  {renaming ? (
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void renamePlaylist();
                          if (e.key === 'Escape') setRenaming(false);
                        }}
                        autoFocus
                        className="flex-1 min-w-[12rem] px-3 py-2 rounded-lg bg-white text-neutral-900 text-xl sm:text-2xl font-bold outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void renamePlaylist()}
                        className="px-4 py-2 rounded-full bg-violet-500 text-white text-sm font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(false)}
                        className="px-3 py-2 text-sm text-white/60 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight mt-1 sm:mt-2 break-words leading-[1.05]">
                      {title}
                    </h1>
                  )}
                  <p className="text-sm text-white/55 mt-3">
                    MoodSync
                    {playlistSongs.length ? ` · ${playlistSongs.length} songs` : ' · Empty'}
                    {selected.creationDate ? ` · ${formatDate(selected.creationDate)}` : ''}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {selected && !detailLoading ? (
          <section className="px-4 sm:px-6 lg:px-8 pt-5 pb-8 bg-gradient-to-b from-white/[0.04] to-transparent w-full space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!playlistSongs.length}
                onClick={() => playQueue(playlistSongs)}
                className="w-14 h-14 rounded-full bg-violet-500 hover:bg-violet-400 text-white flex items-center justify-center shadow-lg shadow-violet-900/30 disabled:opacity-40 transition hover:scale-105"
                aria-label="Play all"
              >
                <Play size={26} fill="currentColor" className="ml-0.5" />
              </button>
              <button
                type="button"
                disabled={!playlistSongs.length}
                onClick={shufflePlay}
                className="w-11 h-11 rounded-full border border-white/20 text-white/70 hover:text-white hover:border-white/40 flex items-center justify-center disabled:opacity-40"
                aria-label="Shuffle"
              >
                <Shuffle size={20} />
              </button>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="w-11 h-11 rounded-full border border-white/20 text-white/70 hover:text-white hover:border-white/40 flex items-center justify-center"
                aria-label="Rename"
              >
                <Pencil size={18} />
              </button>
              <button
                type="button"
                onClick={() => void deletePlaylist(selected.id)}
                className="w-11 h-11 rounded-full border border-white/20 text-white/50 hover:text-red-300 hover:border-red-400/40 flex items-center justify-center"
                aria-label="Delete playlist"
              >
                <Trash2 size={18} />
              </button>
            </div>

            {/* Tracks */}
            {playlistSongs.length ? (
              <div className="w-full">
                <div className="hidden sm:grid grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_2.5rem] gap-3 px-3 py-2 text-xs uppercase tracking-wider text-white/35 border-b border-white/10 mb-1">
                  <span className="text-center">#</span>
                  <span>Title</span>
                  <span>Artist</span>
                  <span className="hidden md:block">Album</span>
                  <span />
                </div>
                <div className="space-y-0.5">
                  {playlistSongs.map((song, idx) => {
                    const isActive =
                      current?.id === song.id ||
                      (!!current?.saavnId && current.saavnId === song.saavnId);
                    return (
                      <div
                        key={`${song.id}-${idx}`}
                        className={`group grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] sm:grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_2.5rem] gap-3 items-center px-2 sm:px-3 py-2 rounded-md transition ${
                          isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => playQueue(playlistSongs, idx)}
                          className="text-sm text-white/40 text-center tabular-nums relative h-5"
                        >
                          <span className={`group-hover:hidden ${isActive && playing ? 'hidden' : ''}`}>
                            {idx + 1}
                          </span>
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
                        </button>
                        <button
                          type="button"
                          onClick={() => playQueue(playlistSongs, idx)}
                          className="flex items-center gap-3 min-w-0 text-left"
                        >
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
                        </button>
                        <p className="hidden sm:block text-sm text-white/50 truncate">{song.artist}</p>
                        <p className="hidden md:block text-sm text-white/40 truncate">
                          {song.movie || song.album || '—'}
                        </p>
                        <button
                          type="button"
                          onClick={() => void removeSong(song.id)}
                          disabled={removingId === song.id}
                          className="p-1.5 rounded-lg text-white/35 hover:text-red-300 hover:bg-white/10 justify-self-end opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition disabled:opacity-50"
                          aria-label="Remove"
                        >
                          {removingId === song.id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <X size={14} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center space-y-2 border border-dashed border-white/10 rounded-xl">
                <p className="font-medium text-white/60">This playlist is empty</p>
                <p className="text-sm text-white/40">Search below to add tracks</p>
              </div>
            )}

            {/* Add songs */}
            <div className="space-y-3 pt-2">
              <div>
                <h3 className="text-lg font-bold">Find more</h3>
                <p className="text-xs text-white/40 mt-0.5">Search songs, artists, or movies to add</p>
              </div>
              <div className="relative max-w-xl">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="What do you want to add?"
                  className="w-full pl-11 pr-4 py-3 rounded-full bg-white text-neutral-900 placeholder:text-neutral-500 text-sm font-medium outline-none ring-2 ring-transparent focus:ring-violet-400/40"
                />
              </div>
              {searching ? (
                <p className="text-sm text-white/40 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Searching…
                </p>
              ) : null}
              {!searching && searchQuery.trim() && !searchResults.length ? (
                <p className="text-sm text-white/45">No songs found — try a different spelling.</p>
              ) : null}
              <div className="space-y-0.5 max-h-[28rem] overflow-y-auto">
                {searchResults.map((song) => {
                  const saved = checkInPlaylist(song);
                  const busy = addingId === song.id;
                  return (
                    <div
                      key={song.id}
                      className="flex items-center gap-3 px-2 sm:px-3 py-2 rounded-md hover:bg-white/[0.06] group"
                    >
                      <button
                        type="button"
                        onClick={() => playSong(song)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        {song.imageUrl ? (
                          <img src={song.imageUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded bg-white/10 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{song.songName}</p>
                          <p className="text-xs text-white/45 truncate">{song.artist}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={saved || busy}
                        onClick={() => void addSong(song)}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                          saved
                            ? 'border-violet-400/40 text-violet-300 bg-violet-400/10'
                            : 'border-white/25 text-white hover:border-white hover:bg-white hover:text-neutral-900'
                        } disabled:opacity-60`}
                      >
                        {busy ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : saved ? (
                          <Check size={12} />
                        ) : (
                          <Plus size={12} />
                        )}
                        {saved ? 'Added' : 'Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  /* ── List view ─────────────────────────────────────────── */
  return (
    <div className="w-full min-w-0 space-y-5 lg:-mx-2 lg:px-2">
      {toast ? (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-violet-500/95 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      ) : null}

      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Playlists</h1>
          <p className="text-sm text-white/45 mt-1">
            {playlists.length} playlist{playlists.length === 1 ? '' : 's'}
            {totalSongs ? ` · ${totalSongs} songs` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((o) => !o)}
          className="self-start sm:self-auto inline-flex items-center gap-2 h-10 px-4 rounded-full bg-white text-neutral-900 text-sm font-semibold hover:scale-105 transition"
        >
          <Plus size={16} /> Create playlist
        </button>
      </header>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      ) : null}

      {createOpen ? (
        <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-2xl border border-white/12 bg-white/[0.04]">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
            placeholder="Playlist name"
            className="flex-1 px-4 py-2.5 rounded-full bg-white text-neutral-900 placeholder:text-neutral-500 text-sm font-medium outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void create()}
              disabled={creating || !name.trim()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-10 px-5 rounded-full bg-violet-500 text-white text-sm font-semibold disabled:opacity-50"
            >
              {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Create
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setName('');
              }}
              className="h-10 px-4 rounded-full border border-white/15 text-sm text-white/60 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {playlists.length > 3 ? (
        <div className="relative max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            placeholder="Search your playlists"
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white text-neutral-900 placeholder:text-neutral-500 text-sm font-medium outline-none"
          />
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-white/5 animate-pulse aspect-[4/5]" />
          ))}
        </div>
      ) : filteredPlaylists.length === 0 ? (
        <div className="py-20 text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
            <ListMusic size={32} className="text-white/30" />
          </div>
          <div>
            <p className="text-lg font-semibold text-white/80">
              {listFilter ? 'No matching playlists' : 'Create your first playlist'}
            </p>
            <p className="text-sm text-white/45 mt-1 max-w-sm mx-auto">
              {listFilter
                ? 'Try a different name.'
                : 'Save songs you love and build collections for any mood.'}
            </p>
          </div>
          {!listFilter ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold"
            >
              <Plus size={16} /> Create playlist
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {filteredPlaylists.map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              onClick={() => void open(playlist.id)}
              className="group text-left rounded-xl p-3 bg-white/[0.04] hover:bg-white/[0.09] border border-white/5 hover:border-white/12 transition"
            >
              <div className="relative aspect-square rounded-lg overflow-hidden shadow-lg shadow-black/40 mb-3">
                <CoverArt name={playlist.playlistName} />
                <span className="absolute bottom-2 right-2 w-11 h-11 rounded-full bg-violet-500 text-white flex items-center justify-center opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition shadow-lg">
                  <Play size={20} fill="currentColor" className="ml-0.5" />
                </span>
              </div>
              <p className="font-semibold truncate text-sm sm:text-base">{playlist.playlistName}</p>
              <p className="text-xs text-white/40 mt-0.5">
                {playlist.songCount} song{playlist.songCount === 1 ? '' : 's'}
                {playlist.creationDate ? ` · ${formatDate(playlist.creationDate)}` : ''}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
