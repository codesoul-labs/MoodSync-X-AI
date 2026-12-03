import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMusicPlayer } from '../context/MusicPlayerContext';

function fmt(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const SLEEP_OPTIONS = [5, 15, 30, 45, 60] as const;

export default function QueuePage() {
  const {
    current,
    queue,
    queueIndex,
    playing,
    progress,
    duration,
    volume,
    shuffle,
    repeat,
    radioMode,
    sleepTimerMinutesLeft,
    playQueue,
    jumpToQueueIndex,
    removeFromQueue,
    moveQueueItem,
    clearUpcoming,
    clear,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    setSleepTimer,
    toggleShuffle,
    cycleRepeat,
  } = useMusicPlayer();

  if (!current || !queue.length) {
    return (
      <div className="w-full min-w-0 lg:-mx-2 lg:px-2">
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight mb-6">Queue</h1>
        <div className="py-20 text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
            <ListMusic size={32} className="text-white/30" />
          </div>
          <div>
            <p className="text-lg font-semibold text-white/80">Your queue is empty</p>
            <p className="text-sm text-white/45 mt-1 max-w-sm mx-auto">
              Play a song, mix, or playlist and it will show up here.
            </p>
          </div>
          <Link
            to="/music"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-900 text-sm font-semibold hover:scale-105 transition"
          >
            <Play size={14} fill="currentColor" /> Browse music
          </Link>
        </div>
      </div>
    );
  }

  const previous = queue
    .map((song, index) => ({ song, index }))
    .filter(({ index }) => index < queueIndex);
  const upcoming = queue
    .map((song, index) => ({ song, index }))
    .filter(({ index }) => index > queueIndex);

  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;
  const muted = volume <= 0.001;

  return (
    <div className="w-full min-w-0 space-y-6 lg:-mx-2 lg:px-2 pb-4">
      {/* Hero now playing */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10">
        <div
          className="absolute inset-0 scale-110 blur-3xl opacity-40"
          style={{
            backgroundImage: current.imageUrl
              ? `url(${current.imageUrl})`
              : 'linear-gradient(135deg,#7c3aed,#4c1d95)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-[#0b0b12]/85 to-[#0b0b12]" />

        <div className="relative px-4 sm:px-6 lg:px-8 pt-5 pb-6 sm:pb-8">
          <div className="flex items-center justify-between gap-3 mb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-white/55">Queue</p>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5">Now playing</h1>
            </div>
            <button
              type="button"
              onClick={clear}
              className="text-xs text-white/45 hover:text-red-300 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/10 hover:border-red-400/30 transition"
            >
              <Trash2 size={13} /> Clear
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-7">
            {current.imageUrl ? (
              <img
                src={current.imageUrl}
                alt=""
                className="w-44 h-44 sm:w-52 sm:h-52 rounded-lg object-cover shadow-2xl shadow-black/60 shrink-0"
              />
            ) : (
              <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-lg bg-white/10 flex items-center justify-center shrink-0 shadow-2xl">
                <ListMusic size={40} className="text-white/40" />
              </div>
            )}

            <div className="min-w-0 flex-1 w-full text-center sm:text-left">
              <p className="text-xs font-medium text-violet-300/90 mb-1">
                {playing ? 'Playing' : 'Paused'}
                {radioMode ? ' · Radio' : ''}
                {` · ${queueIndex + 1} of ${queue.length}`}
              </p>
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight break-words leading-tight">
                {current.songName}
              </h2>
              <p className="text-base sm:text-lg text-white/60 mt-1 truncate">{current.artist}</p>
              {current.movie || current.album ? (
                <p className="text-sm text-white/40 mt-0.5 truncate">{current.movie || current.album}</p>
              ) : null}

              {/* Progress */}
              <div className="mt-5 max-w-xl mx-auto sm:mx-0">
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  step={0.1}
                  value={Math.min(progress, duration || 0)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  className="w-full h-1.5 accent-violet-400 cursor-pointer"
                  aria-label="Seek"
                  style={{
                    background: `linear-gradient(to right, #a78bfa ${pct}%, rgba(255,255,255,0.15) ${pct}%)`,
                  }}
                />
                <div className="flex justify-between text-[11px] text-white/40 mt-1.5 tabular-nums">
                  <span>{fmt(progress)}</span>
                  <span>{fmt(duration)}</span>
                </div>
              </div>

              {/* Transport */}
              <div className="flex items-center justify-center sm:justify-start gap-3 mt-4">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  className={`p-2 rounded-full transition ${
                    shuffle ? 'text-violet-300' : 'text-white/45 hover:text-white'
                  }`}
                  aria-label="Shuffle"
                  title="Shuffle"
                >
                  <Shuffle size={18} />
                </button>
                <button
                  type="button"
                  onClick={playPrev}
                  className="p-2.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition"
                  aria-label="Previous"
                >
                  <SkipBack size={22} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-14 h-14 rounded-full bg-white text-neutral-900 flex items-center justify-center hover:scale-105 transition shadow-lg"
                  aria-label={playing ? 'Pause' : 'Play'}
                >
                  {playing ? (
                    <Pause size={26} fill="currentColor" />
                  ) : (
                    <Play size={26} fill="currentColor" className="ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={playNext}
                  className="p-2.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition"
                  aria-label="Next"
                >
                  <SkipForward size={22} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={cycleRepeat}
                  className={`p-2 rounded-full transition ${
                    repeat !== 'off' ? 'text-violet-300' : 'text-white/45 hover:text-white'
                  }`}
                  aria-label="Repeat"
                  title={`Repeat: ${repeat}`}
                >
                  {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
                </button>
              </div>
            </div>
          </div>

          {/* Volume + sleep */}
          <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-4 pt-5 border-t border-white/10">
            <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-xs">
              <button
                type="button"
                onClick={() => setVolume(muted ? 0.7 : 0)}
                className="p-1.5 rounded-lg text-white/55 hover:text-white"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full accent-violet-400"
                aria-label="Volume"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <Moon size={14} className="text-white/40 mr-0.5" />
              <span className="text-xs text-white/40 mr-1">Sleep</span>
              {SLEEP_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSleepTimer(sleepTimerMinutesLeft === m ? null : m)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                    sleepTimerMinutesLeft === m
                      ? 'bg-white text-neutral-900 border-white'
                      : 'border-white/15 text-white/60 hover:border-white/35 hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
              {sleepTimerMinutesLeft != null ? (
                <button
                  type="button"
                  onClick={() => setSleepTimer(null)}
                  className="px-2 py-1 text-xs text-white/45 hover:text-white inline-flex items-center gap-1"
                >
                  <X size={12} /> Off
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Previously played */}
      {previous.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-white/45 px-1">Previously played</h3>
          <div className="space-y-0.5 opacity-70">
            {previous.slice(-4).map(({ song, index }) => (
              <QueueRow
                key={`prev-${song.id}-${index}`}
                index={index}
                displayIndex={index + 1}
                songName={song.songName}
                artist={song.artist}
                imageUrl={song.imageUrl}
                active={false}
                onPlay={() => jumpToQueueIndex(index)}
                canMoveUp={false}
                canMoveDown={false}
                onMoveUp={() => undefined}
                onMoveDown={() => undefined}
                onRemove={() => removeFromQueue(index)}
                showReorder={false}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Up next */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <div>
            <h3 className="text-lg font-bold">Next in queue</h3>
            <p className="text-xs text-white/40 mt-0.5">
              {upcoming.length
                ? `${upcoming.length} upcoming`
                : radioMode
                  ? 'Radio will keep playing similar songs'
                  : 'Queue ends after this track'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {queue.length > 1 ? (
              <button
                type="button"
                onClick={() => playQueue(queue, 0)}
                className="text-xs text-white/45 hover:text-white"
              >
                Restart
              </button>
            ) : null}
            {upcoming.length ? (
              <button
                type="button"
                onClick={clearUpcoming}
                className="text-xs text-white/45 hover:text-red-300"
              >
                Clear upcoming
              </button>
            ) : null}
          </div>
        </div>

        {!upcoming.length ? (
          <div className="rounded-xl border border-white/8 bg-white/[0.03] py-10 text-center">
            <p className="text-sm text-white/45">No more songs queued</p>
            <Link to="/music" className="inline-block mt-3 text-sm text-violet-300 hover:underline">
              Find something to play next
            </Link>
          </div>
        ) : (
          <div className="space-y-0.5">
            {upcoming.map(({ song, index }, i) => (
              <QueueRow
                key={`up-${song.id}-${index}`}
                index={index}
                displayIndex={i + 1}
                songName={song.songName}
                artist={song.artist}
                imageUrl={song.imageUrl}
                active={false}
                onPlay={() => jumpToQueueIndex(index)}
                canMoveUp={index > queueIndex + 1}
                canMoveDown={index < queue.length - 1}
                onMoveUp={() => moveQueueItem(index, index - 1)}
                onMoveDown={() => moveQueueItem(index, index + 1)}
                onRemove={() => removeFromQueue(index)}
                showReorder
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function QueueRow({
  displayIndex,
  songName,
  artist,
  imageUrl,
  active,
  onPlay,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onRemove,
  showReorder,
}: {
  index: number;
  displayIndex: number;
  songName: string;
  artist: string;
  imageUrl?: string;
  active: boolean;
  onPlay: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  showReorder: boolean;
}) {
  return (
    <div
      className={`group flex items-center gap-2 sm:gap-3 px-2 sm:px-3 py-2 rounded-md transition ${
        active ? 'bg-white/10' : 'hover:bg-white/[0.06]'
      }`}
    >
      <button type="button" onClick={onPlay} className="flex items-center gap-3 min-w-0 flex-1 text-left">
        <span className="w-6 text-center text-sm text-white/35 tabular-nums shrink-0 group-hover:hidden">
          {displayIndex}
        </span>
        <span className="w-6 hidden group-hover:flex items-center justify-center text-white shrink-0">
          <Play size={13} fill="currentColor" />
        </span>
        {imageUrl ? (
          <img src={imageUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
        ) : (
          <div className="w-10 h-10 rounded bg-white/10 shrink-0" />
        )}
        <div className="min-w-0">
          <p className={`text-sm font-medium truncate ${active ? 'text-violet-300' : ''}`}>{songName}</p>
          <p className="text-xs text-white/45 truncate">{artist}</p>
        </div>
      </button>

      {showReorder ? (
        <div className="flex items-center gap-0.5 shrink-0 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition">
          <button
            type="button"
            aria-label="Move up"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 disabled:opacity-25"
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            aria-label="Move down"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 disabled:opacity-25"
          >
            <ArrowDown size={14} />
          </button>
          <button
            type="button"
            aria-label="Remove"
            onClick={onRemove}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 hover:text-red-300"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label="Remove"
          onClick={onRemove}
          className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-red-300 opacity-0 group-hover:opacity-100 shrink-0"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
