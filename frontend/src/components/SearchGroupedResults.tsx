import { Link } from 'react-router-dom';
import { Film, Mic2, Pause, Play, User } from 'lucide-react';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { Song } from '../types/music';

function TopResult({
  artists,
  movies,
  songs,
}: {
  artists: SearchEntity[];
  movies: SearchEntity[];
  songs: Song[];
}) {
  const { playQueue } = useMusicPlayer();
  const artist = artists[0];
  const movie = movies[0];
  const song = songs[0];

  // Prefer artist → movie/album → song (Spotify-style Top result priority)
  if (artist) {
    return (
      <section className="space-y-3 min-w-0">
        <h2 className="text-lg sm:text-xl font-bold">Top result</h2>
        <Link
          to={`/music/artist/${encodeURIComponent(artist.name)}`}
          className="block rounded-xl bg-white/[0.06] hover:bg-white/10 transition p-5 sm:p-6 group relative overflow-hidden h-full min-h-[13rem]"
        >
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden shadow-xl shadow-black/40 mb-4 ring-2 ring-white/10">
            {artist.imageUrl ? (
              <img src={artist.imageUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-violet-600 to-fuchsia-900 flex items-center justify-center text-3xl font-black">
                {artist.name.slice(0, 1)}
              </div>
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold truncate">{artist.name}</p>
          <p className="text-sm text-white/50 mt-1">Artist</p>
          <span className="absolute bottom-5 right-5 w-12 h-12 rounded-full bg-violet-500 text-white opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 flex items-center justify-center shadow-lg transition">
            <Play size={22} fill="currentColor" className="ml-0.5" />
          </span>
        </Link>
      </section>
    );
  }

  if (movie) {
    return (
      <section className="space-y-3 min-w-0">
        <h2 className="text-lg sm:text-xl font-bold">Top result</h2>
        <Link
          to={`/music/movie/${encodeURIComponent(movie.name)}`}
          className="block rounded-xl bg-white/[0.06] hover:bg-white/10 transition p-5 sm:p-6 group relative overflow-hidden min-h-[13rem]"
        >
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg overflow-hidden shadow-xl shadow-black/40 mb-4">
            {movie.imageUrl ? (
              <img src={movie.imageUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-rose-600 to-violet-950 flex items-center justify-center text-3xl font-black">
                {movie.name.slice(0, 1)}
              </div>
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold truncate">{movie.name}</p>
          <p className="text-sm text-white/50 mt-1">Album · Movie</p>
        </Link>
      </section>
    );
  }

  if (song) {
    return (
      <section className="space-y-3 min-w-0">
        <h2 className="text-lg sm:text-xl font-bold">Top result</h2>
        <button
          type="button"
          onClick={() => playQueue([song, ...songs.slice(1)])}
          className="w-full text-left rounded-xl bg-white/[0.06] hover:bg-white/10 transition p-5 sm:p-6 group relative overflow-hidden min-h-[13rem]"
        >
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg overflow-hidden shadow-xl shadow-black/40 mb-4">
            {song.imageUrl ? (
              <img src={song.imageUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-violet-600 to-fuchsia-900" />
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold truncate">{song.songName}</p>
          <p className="text-sm text-white/50 mt-1 truncate">Song · {song.artist}</p>
          <span className="absolute bottom-5 right-5 w-12 h-12 rounded-full bg-violet-500 text-white opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 flex items-center justify-center shadow-lg transition">
            <Play size={22} fill="currentColor" className="ml-0.5" />
          </span>
        </button>
      </section>
    );
  }

  return null;
}

export interface SearchEntity {
  name: string;
  imageUrl?: string;
  subtitle?: string;
  type?: string;
}

export interface GroupedSearchResult {
  query: string;
  artists: SearchEntity[];
  actors: SearchEntity[];
  movies: SearchEntity[];
  songs: Song[];
  totalSongs?: number;
  title?: string;
  subtitle?: string;
}

interface Props {
  data: GroupedSearchResult;
  loading?: boolean;
  /** Which sections to show — default all that have items */
  focus?: 'all' | 'song' | 'singer' | 'hero' | 'movie';
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

function EntityRail({
  title,
  items,
  toPath,
  circular,
}: {
  title: string;
  items: SearchEntity[];
  toPath: (name: string) => string;
  circular?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold px-0.5">{title}</h2>
      <div className="flex gap-3 sm:gap-4 overflow-x-auto scrollbar-thin pb-1 -mx-0.5 px-0.5">
        {items.map((item) => (
          <Link
            key={`${title}-${item.name}`}
            to={toPath(item.name)}
            className="group shrink-0 w-[7.5rem] sm:w-36 text-left"
          >
            <div
              className={`relative aspect-square overflow-hidden shadow-lg shadow-black/40 bg-white/8 mb-2 ${
                circular ? 'rounded-full' : 'rounded-lg'
              }`}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt=""
                  className={`w-full h-full object-cover group-hover:scale-105 transition ${
                    circular ? '' : ''
                  }`}
                />
              ) : (
                <div
                  className={`w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-600 to-fuchsia-900 text-2xl font-black ${
                    circular ? '' : ''
                  }`}
                >
                  {item.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition flex items-center justify-center">
                <span className="w-10 h-10 rounded-full bg-violet-500 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center shadow-lg transition scale-90 group-hover:scale-100">
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                </span>
              </span>
            </div>
            <p className="text-sm font-semibold truncate">{item.name}</p>
            <p className="text-[11px] text-white/40 truncate">{item.subtitle || title}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function SongTable({ songs }: { songs: Song[] }) {
  const { playQueue, current, playing } = useMusicPlayer();
  if (!songs.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3 px-0.5">
        <h2 className="text-lg sm:text-xl font-bold">Songs</h2>
        <button
          type="button"
          onClick={() => playQueue(songs)}
          className="w-11 h-11 rounded-full bg-violet-500 text-white flex items-center justify-center hover:scale-105 transition shadow-lg shadow-violet-900/25"
          aria-label="Play all songs"
        >
          <Play size={20} fill="currentColor" className="ml-0.5" />
        </button>
      </div>

      <div className="hidden sm:grid grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)] gap-3 px-3 py-2 text-xs uppercase tracking-wider text-white/35 border-b border-white/10">
        <span className="text-center">#</span>
        <span>Title</span>
        <span>Artist</span>
        <span className="hidden md:block">Album</span>
      </div>

      <div className="space-y-0.5">
        {songs.map((song, idx) => {
          const isActive =
            current?.id === song.id || (!!current?.saavnId && current.saavnId === song.saavnId);
          const artistName = song.artist?.split(',')[0]?.trim() || '';
          const albumName = song.movie || song.album || '';
          return (
            <div
              key={`${song.id}-${idx}`}
              className={`w-full grid grid-cols-[2.5rem_minmax(0,1fr)] sm:grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)] gap-3 items-center px-2 sm:px-3 py-2 rounded-md transition group ${
                isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
              }`}
            >
              <button
                type="button"
                onClick={() => playQueue(songs, idx)}
                className="text-sm text-white/40 text-center tabular-nums relative h-5"
                aria-label={`Play ${song.songName}`}
              >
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
              </button>
              <button
                type="button"
                onClick={() => playQueue(songs, idx)}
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
              <p className="hidden sm:block text-sm text-white/50 truncate">
                {artistName ? (
                  <Link
                    to={`/music/artist/${encodeURIComponent(artistName)}`}
                    className="hover:underline hover:text-white/80"
                  >
                    {song.artist}
                  </Link>
                ) : (
                  '—'
                )}
              </p>
              <p className="hidden md:block text-sm text-white/40 truncate">
                {albumName ? (
                  <Link
                    to={`/music/movie/${encodeURIComponent(albumName)}`}
                    className="hover:underline hover:text-white/70"
                  >
                    {albumName}
                  </Link>
                ) : (
                  '—'
                )}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function SearchGroupedResults({
  data,
  loading,
  focus = 'all',
  hasMore,
  loadingMore,
  onLoadMore,
}: Props) {
  if (loading && !data.songs.length && !data.artists.length) {
    return (
      <div className="space-y-6">
        <div className="h-6 w-40 bg-white/8 rounded animate-pulse" />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="w-32 h-32 rounded-full bg-white/5 animate-pulse shrink-0" />
          ))}
        </div>
        <div className="space-y-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-14 rounded-md bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const showArtists = focus === 'all' || focus === 'singer';
  const showActors = focus === 'all' || focus === 'hero';
  const showMovies = focus === 'all' || focus === 'movie';
  const showSongs = focus === 'all' || focus === 'song';

  const artists = showArtists ? data.artists : [];
  const actors = showActors ? data.actors : [];
  const movies = showMovies ? data.movies : [];
  const songs = showSongs ? data.songs : [];

  const empty =
    !artists.length && !actors.length && !movies.length && !songs.length && !loading;

  if (empty) {
    return (
      <div className="py-16 text-center space-y-3 rounded-2xl border border-white/8 bg-white/[0.03]">
        <p className="text-lg font-semibold text-white/80">No matches</p>
        <p className="text-sm text-white/45 max-w-md mx-auto px-4">
          Try a singer, actor, movie, or song name — search is worldwide and live.
        </p>
      </div>
    );
  }

  const topSongs = songs.slice(0, 4);
  const resultLabel =
    data.title ||
    (data.query ? `Results for “${data.query}”` : 'Results');

  return (
    <div className="w-full min-w-0 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold truncate">{resultLabel}</h2>
          {data.subtitle ? (
            <p className="text-sm text-white/45 mt-1">{data.subtitle}</p>
          ) : (
            <p className="text-sm text-white/45 mt-1">
              {[
                artists.length ? `${artists.length} artists` : null,
                movies.length ? `${movies.length} albums` : null,
                songs.length ? `${data.totalSongs || songs.length} songs` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
      </div>

      {focus === 'all' ? (
        <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)] gap-6 lg:gap-8 items-start">
          <TopResult artists={artists} movies={movies} songs={songs} />
          {topSongs.length ? (
            <section className="space-y-3 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold">Songs</h2>
              <div className="space-y-0.5">
                {topSongs.map((song, idx) => (
                  <SongRow
                    key={`${song.id}-top-${idx}`}
                    song={song}
                    songs={songs}
                    idx={Math.max(0, songs.findIndex((s) => s.id === song.id))}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {showArtists ? (
        <EntityRail
          title="Artists"
          items={artists}
          circular
          toPath={(name) => `/music/artist/${encodeURIComponent(name)}`}
        />
      ) : null}

      {showActors ? (
        <EntityRail
          title="Profiles · Actors"
          items={actors}
          circular
          toPath={(name) => `/music/actor/${encodeURIComponent(name)}`}
        />
      ) : null}

      {showMovies ? (
        <EntityRail
          title="Albums · Movies"
          items={movies}
          toPath={(name) => `/music/movie/${encodeURIComponent(name)}`}
        />
      ) : null}

      {/* Full song table: always for Songs filter; for All when there are more than the top preview */}
      {showSongs && (focus !== 'all' || songs.length > 4) ? <SongTable songs={songs} /> : null}

      {hasMore && onLoadMore ? (
        <div className="flex justify-center pt-2 pb-4">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-full bg-violet-500/90 hover:bg-violet-400 text-white text-sm font-semibold disabled:opacity-50 transition shadow-lg shadow-violet-900/30"
          >
            {loadingMore ? 'Loading more songs…' : 'Load more songs'}
          </button>
        </div>
      ) : null}

      {focus === 'all' && (artists.length || actors.length || movies.length || songs.length) ? (
        <div className="flex flex-wrap gap-2 text-xs text-white/40 px-0.5 pb-2">
          {artists.length ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03]">
              <Mic2 size={12} /> {artists.length} artists
            </span>
          ) : null}
          {actors.length ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03]">
              <User size={12} /> {actors.length} profiles
            </span>
          ) : null}
          {movies.length ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03]">
              <Film size={12} /> {movies.length} albums
            </span>
          ) : null}
          {songs.length ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03]">
              {data.totalSongs || songs.length} songs
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SongRow({ song, songs, idx }: { song: Song; songs: Song[]; idx: number }) {
  const { playQueue, current, playing, openNowPlaying } = useMusicPlayer();
  const isActive =
    current?.id === song.id || (!!current?.saavnId && current.saavnId === song.saavnId);

  return (
    <button
      type="button"
      onClick={() => {
        if (isActive) openNowPlaying();
        else playQueue(songs, Math.max(0, idx));
      }}
      className={`w-full flex items-center gap-3 px-2 py-2 rounded-md text-left transition ${
        isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
      }`}
    >
      {song.imageUrl ? (
        <img src={song.imageUrl} alt="" className="w-12 h-12 rounded object-cover shrink-0" />
      ) : (
        <div className="w-12 h-12 rounded bg-white/10 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium truncate ${isActive ? 'text-violet-300' : ''}`}>
          {song.songName}
        </p>
        <p className="text-xs text-white/45 truncate">{song.artist}</p>
      </div>
      <span className="text-white/40 shrink-0">
        {isActive && playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </span>
    </button>
  );
}
