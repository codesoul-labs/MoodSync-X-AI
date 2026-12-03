import { Link } from 'react-router-dom';
import { ArrowLeft, Clock3, Pause, Play, Shuffle } from 'lucide-react';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { ReactNode } from 'react';
import { songArtProps, upgradeSongArtUrl } from '../lib/songArt';
import type { Song } from '../types/music';

interface Props {
  kind: string;
  title: string;
  subtitle?: string;
  items: Song[];
  loading?: boolean;
  error?: string;
  backTo?: string;
  backLabel?: string;
  heroGradient?: string;
  coverContent?: ReactNode;
  actions?: ReactNode;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export default function MusicPlaylistShell({
  kind,
  title,
  subtitle,
  items,
  loading,
  error,
  backTo = '/music',
  backLabel = 'Back to Home',
  heroGradient = 'from-violet-800/80 via-purple-950/90 to-[#0b0b12]',
  coverContent,
  actions,
  hasMore,
  loadingMore,
  onLoadMore,
}: Props) {
  const { playQueue, current, playing, togglePlay, queue } = useMusicPlayer();

  const covers = items
    .map((s) => upgradeSongArtUrl(s.imageUrl))
    .filter(Boolean)
    .slice(0, 4);
  const collectionPlaying =
    playing &&
    !!current &&
    items.some((s) => s.id === current.id || (s.saavnId && s.saavnId === current.saavnId)) &&
    queue.length > 0;

  const handleMainPlay = () => {
    if (!items.length) return;
    if (collectionPlaying) {
      togglePlay();
      return;
    }
    playQueue(items);
  };

  return (
    <div className="w-full min-w-0 lg:-mx-2">
      <section className="relative overflow-hidden rounded-none lg:rounded-2xl border-0 lg:border lg:border-white/10">
        <div className={`absolute inset-0 bg-gradient-to-b ${heroGradient}`} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(255,255,255,0.12),_transparent_50%)]" />

        <div className="relative px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:pb-8">
          <Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white mb-5">
            <ArrowLeft size={16} /> {backLabel}
          </Link>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-5 sm:gap-7">
            {loading ? (
              <div className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 rounded bg-white/10 animate-pulse shrink-0" />
            ) : coverContent ? (
              coverContent
            ) : covers.length >= 4 ? (
              <div className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded shadow-2xl shadow-black/50 overflow-hidden grid grid-cols-2 grid-rows-2">
                {covers.map((src, i) => (
                  <img
                    key={`${src}-${i}`}
                    {...songArtProps(src)}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ))}
              </div>
            ) : covers[0] ? (
              <img
                {...songArtProps(covers[0])}
                alt={title}
                className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded shadow-2xl shadow-black/50 object-cover"
              />
            ) : (
              <div className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded shadow-2xl shadow-black/50 bg-black/30 flex items-center justify-center text-5xl font-bold text-white/80">
                {title.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1 pb-1">
              <p className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-white/80">{kind}</p>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight mt-1 sm:mt-2 break-words leading-[1.05]">
                {loading ? 'Loading…' : title}
              </h1>
              {subtitle ? <p className="text-sm sm:text-base text-white/70 mt-3 max-w-2xl">{subtitle}</p> : null}
              <p className="text-sm text-white/55 mt-2">
                MoodSync
                {items.length ? ` · ${items.length} songs` : ''}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="px-4 sm:px-6 lg:px-8 pt-5 pb-8 bg-gradient-to-b from-white/[0.04] to-transparent w-full">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-5">
          <button
            type="button"
            disabled={!items.length && !loading}
            onClick={handleMainPlay}
            className="w-14 h-14 rounded-full bg-violet-500 hover:bg-violet-400 text-white flex items-center justify-center shadow-lg shadow-violet-900/30 disabled:opacity-40 transition hover:scale-105"
            aria-label={collectionPlaying ? 'Pause' : 'Play all'}
          >
            {collectionPlaying ? (
              <Pause size={26} fill="currentColor" />
            ) : (
              <Play size={26} fill="currentColor" className="ml-0.5" />
            )}
          </button>
          <button
            type="button"
            disabled={!items.length}
            onClick={() => playQueue([...items].sort(() => Math.random() - 0.5))}
            className="w-11 h-11 rounded-full border border-white/20 text-white/70 hover:text-white hover:border-white/40 flex items-center justify-center disabled:opacity-40"
            aria-label="Shuffle play"
            title="Shuffle"
          >
            <Shuffle size={20} />
          </button>
          {actions}
        </div>

        {loading ? (
          <div className="space-y-1">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="h-14 rounded-md bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="py-16 text-center text-red-200/80">{error}</div>
        ) : !items.length ? (
          <div className="py-16 text-center text-white/50 text-sm">No songs found.</div>
        ) : (
          <div className="w-full min-w-0">
            <div className="hidden sm:grid grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_2.5rem] gap-3 px-3 py-2 text-xs uppercase tracking-wider text-white/35 border-b border-white/10 mb-1">
              <span className="text-center">#</span>
              <span>Title</span>
              <span>Artist</span>
              <span className="hidden md:block">Album</span>
              <span className="flex justify-end pr-1">
                <Clock3 size={13} />
              </span>
            </div>

            <div className="space-y-0.5">
              {items.map((song, idx) => {
                const isActive =
                  current?.id === song.id || (!!current?.saavnId && current.saavnId === song.saavnId);
                const album = song.movie || song.album || '—';
                return (
                  <button
                    key={`${song.id}-${idx}`}
                    type="button"
                    onClick={() => playQueue(items, idx)}
                    className={`w-full grid grid-cols-[2.5rem_minmax(0,1fr)] sm:grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_2.5rem] gap-3 items-center px-2 sm:px-3 py-2 rounded-md text-left transition group ${
                      isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="text-sm text-white/40 text-center tabular-nums relative h-5">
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
                    </span>

                    <div className="flex items-center gap-3 min-w-0">
                      {song.imageUrl ? (
                        <img
                          {...songArtProps(song.imageUrl)}
                          alt={song.songName}
                          className="w-10 h-10 rounded object-cover shrink-0 bg-white/5"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded bg-white/10 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className={`text-sm font-medium truncate ${isActive ? 'text-violet-300' : 'text-white'}`}>
                          {song.songName}
                        </p>
                        <p className="text-xs text-white/45 truncate sm:hidden">{song.artist}</p>
                      </div>
                    </div>

                    <p className="hidden sm:block text-sm text-white/50 truncate">{song.artist}</p>
                    <p className="hidden md:block text-sm text-white/40 truncate">{album}</p>
                    <span className="hidden sm:block text-xs text-white/35 text-right tabular-nums">—</span>
                  </button>
                );
              })}
            </div>

            {hasMore && onLoadMore ? (
              <div className="flex justify-center pt-6 pb-2">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="px-6 py-2.5 rounded-full bg-white/10 hover:bg-white/16 text-sm font-semibold disabled:opacity-50 transition"
                >
                  {loadingMore ? 'Loading more songs…' : 'Load more songs'}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
