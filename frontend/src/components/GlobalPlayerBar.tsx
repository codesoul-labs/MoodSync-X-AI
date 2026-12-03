import {
  ChevronDown,
  ChevronUp,
  Heart,
  ListMusic,
  ListPlus,
  Moon,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { musicApi, MOOD_EMOJI, type Mood } from '../api/client';
import { useAppMode } from '../context/ModeContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useIsMobileViewport } from '../hooks/useIsMobileViewport';
import { prefetchSongAudio } from '../lib/audioResolve';
import { songArtProps } from '../lib/songArt';
import AddToPlaylistModal from './AddToPlaylistModal';
import DownloadSongButton from './DownloadSongButton';
import NowPlayingScreen from './NowPlayingScreen';

function formatTime(s: number) {
  if (!s || Number.isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${sec}`;
}

function EqBars() {
  return (
    <span className="ms-eq-bars" aria-hidden>
      <span />
      <span />
      <span />
    </span>
  );
}

function TrackArt({
  song,
  size = 'md',
  showMood = true,
  spinning = false,
}: {
  song: { imageUrl?: string; mood?: string; songName?: string };
  size?: 'sm' | 'md';
  showMood?: boolean;
  spinning?: boolean;
}) {
  const dim = size === 'sm' ? 'w-10 h-10 rounded' : 'w-14 h-14 rounded';
  const spin = spinning ? 'ring-1 ring-violet-300/40' : '';
  if (song.imageUrl) {
    return (
      <img
        {...songArtProps(song.imageUrl)}
        alt={song.songName || ''}
        className={`${dim} object-cover shrink-0 bg-white/5 shadow-md shadow-black/30 ${spin}`}
      />
    );
  }
  return (
    <div className={`${dim} bg-white/10 flex items-center justify-center shrink-0 ${spin}`}>
      {showMood && song.mood && MOOD_EMOJI[song.mood as Mood] ? (
        <span className="text-lg">{MOOD_EMOJI[song.mood as Mood]}</span>
      ) : (
        <Music size={16} className="text-white/60" />
      )}
    </div>
  );
}

export default function GlobalPlayerBar() {
  const {
    current,
    queue,
    queueIndex,
    playerBarVisible,
    playNext,
    playPrev,
    clear,
    hidePlayerBar,
    showPlayerBar,
    openNowPlaying,
    shuffle,
    repeat,
    queueOpen,
    radioMode,
    playRadio,
    toggleShuffle,
    cycleRepeat,
    setQueueOpen,
    jumpToQueueIndex,
    sleepTimerMinutesLeft,
    playing,
    progress,
    duration,
    audioLoading,
    togglePlay,
    seekTo,
    volume,
    setVolume,
  } = useMusicPlayer();

  const { mode } = useAppMode();
  const showMoodArt = mode !== 'music';
  const isMobile = useIsMobileViewport();
  const nextSong = queue[queueIndex + 1] ?? null;
  const [liked, setLiked] = useState(false);
  const [liking, setLiking] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [muted, setMuted] = useState(false);
  const [prevVolume, setPrevVolume] = useState(0.85);

  useEffect(() => {
    prefetchSongAudio(current);
    prefetchSongAudio(nextSong);
  }, [current, nextSong]);

  useEffect(() => {
    if (!current) {
      setLiked(false);
      return;
    }
    let cancelled = false;
    musicApi
      .get<{ items: { id?: string; saavnId?: string }[] }>('/api/music/likes', { params: { limit: 200 } })
      .then(({ data }) => {
        if (cancelled) return;
        const hit = (data.items || []).some(
          (s) =>
            (current.saavnId && s.saavnId === current.saavnId) ||
            s.id === current.id,
        );
        setLiked(hit);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [current?.id, current?.saavnId]);

  const toggleLike = async () => {
    if (!current || liking) return;
    setLiking(true);
    const key = current.saavnId || current.id;
    try {
      if (liked) {
        await musicApi.delete(`/api/music/likes/${encodeURIComponent(key)}`);
        setLiked(false);
      } else {
        await musicApi.post('/api/music/likes', current);
        setLiked(true);
      }
    } catch {
      // ignore
    } finally {
      setLiking(false);
    }
  };

  useEffect(() => {
    const onToggleLike = () => {
      void toggleLike();
    };
    window.addEventListener('moodsync:toggle-like', onToggleLike);
    return () => window.removeEventListener('moodsync:toggle-like', onToggleLike);
  }, [current, liked, liking]);

  if (!current) return null;

  const subtitle = [current.artist, current.movie || current.album].filter(Boolean).join(' · ');
  const canNext = repeat !== 'off' || radioMode || queueIndex < queue.length - 1;
  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;

  const shareSong = async () => {
    const text = `Listening to ${current.songName} by ${current.artist} on MoodSync`;
    try {
      if (navigator.share) {
        await navigator.share({ title: current.songName, text });
      } else {
        await navigator.clipboard.writeText(text);
        setShareNote('Copied');
        setTimeout(() => setShareNote(''), 1500);
      }
    } catch {
      // ignore cancel
    }
  };

  const toggleMute = () => {
    if (muted || volume === 0) {
      setMuted(false);
      setVolume(prevVolume || 0.85);
    } else {
      setPrevVolume(volume);
      setMuted(true);
      setVolume(0);
    }
  };

  const queuePanel = queueOpen ? (
    <div className="max-h-56 overflow-y-auto rounded-xl border border-white/12 bg-[#12121a]/95 backdrop-blur-xl mt-2 shadow-xl shadow-black/40">
      <div className="px-3 py-2.5 text-xs font-semibold text-white/45 border-b border-white/8 flex justify-between items-center sticky top-0 bg-[#12121a]/95">
        <span>
          Queue{radioMode ? ' · Radio' : ''} · {queue.length}
        </span>
        <Link
          to="/music/queue"
          className="text-violet-300/90 hover:text-violet-200 font-medium"
          onClick={() => setQueueOpen(false)}
        >
          Open full
        </Link>
      </div>
      {queue.map((song, idx) => (
        <button
          key={`${song.id}-${idx}`}
          type="button"
          onClick={() => jumpToQueueIndex(idx)}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition ${
            idx === queueIndex ? 'bg-white/10' : 'hover:bg-white/[0.06] text-white/75'
          }`}
        >
          {song.imageUrl ? (
            <img
              {...songArtProps(song.imageUrl)}
              alt={song.songName}
              className="w-9 h-9 rounded object-cover shrink-0 bg-white/5"
            />
          ) : (
            <div className="w-9 h-9 rounded bg-white/10 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-medium truncate ${idx === queueIndex ? 'text-violet-300' : ''}`}>
              {song.songName}
            </p>
            <p className="text-[11px] text-white/40 truncate">{song.artist}</p>
          </div>
          {idx === queueIndex ? (
            playing ? <EqBars /> : <span className="text-[10px] uppercase tracking-wide text-violet-300/80 shrink-0">Now</span>
          ) : (
            <span className="text-xs text-white/30 tabular-nums shrink-0 w-5 text-right">{idx + 1}</span>
          )}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <>
      <NowPlayingScreen />
      <AddToPlaylistModal open={playlistOpen} song={current} onClose={() => setPlaylistOpen(false)} />
      {shareNote ? (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[70] px-3 py-1.5 rounded-full bg-black/80 text-xs text-white/80">
          {shareNote}
        </div>
      ) : null}

      {isMobile ? (
        <div
          className={`mobile-player-dock mobile-player-dock-inner no-print ms-player-bar ${
            playerBarVisible ? 'mobile-player-dock-expanded' : 'mobile-player-dock-mini'
          }`}
        >
          {/* Thin live progress — Spotify mini structure */}
          <div className="absolute left-0 right-0 top-0 h-[2px] bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-400 to-fuchsia-400"
              style={{ width: `${pct}%` }}
            />
          </div>

          {playerBarVisible ? (
            <div className="py-2.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="shrink-0 rounded-md overflow-hidden active:scale-95 transition touch-manipulation"
                  aria-label="Open now playing"
                >
                  <TrackArt song={current} showMood={showMoodArt} spinning={playing} />
                </button>
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="min-w-0 flex-1 text-left touch-manipulation"
                  aria-label="Open now playing"
                >
                  <p className="text-sm font-semibold truncate flex items-center gap-2">
                    {current.songName}
                    {playing ? <EqBars /> : null}
                  </p>
                  <p className="text-xs text-white/50 truncate">{subtitle}</p>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleLike()}
                  disabled={liking}
                  className={`min-h-11 min-w-11 inline-flex items-center justify-center touch-manipulation ${
                    liked ? 'text-rose-400' : 'text-white/50'
                  }`}
                  aria-label={liked ? 'Unlike' : 'Like'}
                >
                  <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
                </button>
                <DownloadSongButton song={current} size={18} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  className="w-11 h-11 rounded-full bg-white text-neutral-900 flex items-center justify-center shrink-0 active:scale-95 touch-manipulation shadow-md"
                  aria-label={playing ? 'Pause' : 'Play'}
                >
                  {playing ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" className="ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={hidePlayerBar}
                  className="min-h-11 min-w-10 inline-flex items-center justify-center rounded-lg active:bg-white/10 text-white/60 touch-manipulation"
                  aria-label="Collapse player"
                >
                  <ChevronDown size={18} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 px-0.5">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  className={`min-h-10 min-w-10 inline-flex items-center justify-center touch-manipulation ${
                    shuffle ? 'text-violet-300' : 'text-white/40'
                  }`}
                  aria-label="Shuffle"
                >
                  <Shuffle size={16} />
                </button>
                <button
                  type="button"
                  onClick={playPrev}
                  disabled={queueIndex === 0}
                  className="min-h-10 min-w-10 inline-flex items-center justify-center text-white disabled:opacity-30 touch-manipulation"
                  aria-label="Previous"
                >
                  <SkipBack size={18} fill="currentColor" />
                </button>
                <div className="flex-1 min-w-0 px-0.5">
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={progress}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="ms-scrubber w-full"
                    style={{
                      background: `linear-gradient(to right, rgb(196 181 253) ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
                    }}
                    aria-label="Seek"
                  />
                  <div className="flex justify-between text-[10px] text-white/40 tabular-nums mt-0.5">
                    <span>{formatTime(progress)}</span>
                    <span>{audioLoading ? '…' : formatTime(duration)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={playNext}
                  disabled={!canNext}
                  className="min-h-10 min-w-10 inline-flex items-center justify-center text-white disabled:opacity-30 touch-manipulation"
                  aria-label="Next"
                >
                  <SkipForward size={18} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={cycleRepeat}
                  className={`min-h-10 min-w-10 inline-flex items-center justify-center touch-manipulation ${
                    repeat !== 'off' ? 'text-violet-300' : 'text-white/40'
                  }`}
                  aria-label="Repeat"
                >
                  {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(!queueOpen)}
                  className={`min-h-10 min-w-10 inline-flex items-center justify-center touch-manipulation ${
                    queueOpen ? 'text-violet-300' : 'text-white/40'
                  }`}
                  aria-label="Queue"
                >
                  <ListMusic size={16} />
                </button>
              </div>
              {queuePanel}
            </div>
          ) : (
            <div className="flex items-center gap-1 w-full h-[var(--mobile-mini-player-h)]">
              <button
                type="button"
                onClick={openNowPlaying}
                className="flex items-center gap-2.5 min-w-0 flex-1 h-full active:bg-white/5 transition text-left touch-manipulation pl-0.5"
                aria-label="Open now playing"
              >
                <TrackArt song={current} size="sm" showMood={showMoodArt} spinning={playing} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate flex items-center gap-2">
                    {current.songName}
                    {playing ? <EqBars /> : null}
                  </p>
                  <p className="text-[11px] text-white/45 truncate">{subtitle || 'Now playing'}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void toggleLike()}
                className={`min-h-11 min-w-10 shrink-0 inline-flex items-center justify-center touch-manipulation ${
                  liked ? 'text-rose-400' : 'text-white/45'
                }`}
                aria-label={liked ? 'Unlike' : 'Like'}
              >
                <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
              </button>
              <DownloadSongButton song={current} size={18} className="shrink-0" />
              <button
                type="button"
                onClick={togglePlay}
                className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center text-white touch-manipulation"
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? (
                  <Pause size={22} fill="currentColor" />
                ) : (
                  <Play size={22} fill="currentColor" className="ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={showPlayerBar}
                className="min-h-11 min-w-10 shrink-0 inline-flex items-center justify-center text-white/50 touch-manipulation mr-0.5"
                aria-label="Expand player"
                title="Expand controls"
              >
                <ChevronUp size={18} />
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {!playerBarVisible ? (
            <div className="fixed bottom-4 left-4 z-[49] no-print">
              <button
                type="button"
                onClick={() => {
                  showPlayerBar();
                  openNowPlaying();
                }}
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-full glass border border-white/15 shadow-lg shadow-black/30 hover:bg-white/10 transition max-w-[min(100vw-6rem,18rem)]"
                title="Open now playing"
                aria-label="Open now playing"
              >
                {current.imageUrl ? (
                  <img src={current.imageUrl} alt="" className="w-9 h-9 rounded object-cover shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded bg-violet-500/30 flex items-center justify-center shrink-0">
                    <Music size={14} className="text-violet-200" />
                  </div>
                )}
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-xs font-medium truncate">{current.songName}</p>
                  <p className="text-[10px] text-white/45 truncate">{subtitle || 'Now playing'}</p>
                </div>
                {playing ? <EqBars /> : <ChevronUp size={16} className="text-white/50 shrink-0" />}
              </button>
            </div>
          ) : null}

          {/* Desktop: Spotify 3-column now-playing bar */}
          <div
            className={
              playerBarVisible
                ? 'fixed left-0 right-0 bottom-0 z-[49] border-t border-white/10 bg-[#12121a]/96 backdrop-blur-xl no-print ms-player-bar'
                : 'hidden'
            }
          >
            <div className="max-w-[1600px] mx-auto px-3 py-2.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-3">
              {/* Left — art + meta + like */}
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="shrink-0 rounded overflow-hidden hover:scale-[1.03] transition"
                  aria-label="Open now playing"
                >
                  <TrackArt song={current} showMood={showMoodArt} spinning={playing} />
                </button>
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="min-w-0 text-left hover:opacity-90 transition"
                >
                  <p className="text-sm font-semibold truncate flex items-center gap-2">
                    {current.songName}
                    {playing ? <EqBars /> : null}
                  </p>
                  <p className="text-xs text-white/50 truncate">{subtitle}</p>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleLike()}
                  disabled={liking}
                  className={`p-2 rounded-full hover:bg-white/10 shrink-0 ${
                    liked ? 'text-rose-400' : 'text-white/45'
                  }`}
                  aria-label={liked ? 'Unlike' : 'Like'}
                >
                  <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
                </button>
              </div>

              {/* Center — transport + scrubber */}
              <div className="flex flex-col items-center gap-1.5 min-w-0">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    className={`p-1.5 rounded-full hover:bg-white/10 ${
                      shuffle ? 'text-violet-300' : 'text-white/40'
                    }`}
                    aria-label="Shuffle"
                  >
                    <Shuffle size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={playPrev}
                    disabled={queueIndex === 0}
                    className="p-1.5 rounded-full hover:bg-white/10 text-white disabled:opacity-30"
                    aria-label="Previous"
                  >
                    <SkipBack size={18} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-9 h-9 rounded-full bg-white text-neutral-900 flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-md"
                    aria-label={playing ? 'Pause' : 'Play'}
                  >
                    {playing ? (
                      <Pause size={16} fill="currentColor" />
                    ) : (
                      <Play size={16} fill="currentColor" className="ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={playNext}
                    disabled={!canNext}
                    className="p-1.5 rounded-full hover:bg-white/10 text-white disabled:opacity-30"
                    aria-label="Next"
                  >
                    <SkipForward size={18} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    className={`p-1.5 rounded-full hover:bg-white/10 ${
                      repeat !== 'off' ? 'text-violet-300' : 'text-white/40'
                    }`}
                    aria-label="Repeat"
                  >
                    {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                  </button>
                </div>
                <div className="flex items-center gap-2 w-full max-w-xl">
                  <span className="text-[10px] text-white/40 tabular-nums w-8 text-right shrink-0">
                    {formatTime(progress)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={progress}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="ms-scrubber flex-1"
                    style={{
                      background: `linear-gradient(to right, rgb(196 181 253) ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
                    }}
                    aria-label="Seek"
                  />
                  <span className="text-[10px] text-white/40 tabular-nums w-8 shrink-0">
                    {audioLoading ? '…' : formatTime(duration)}
                  </span>
                </div>
              </div>

              {/* Right — extras + volume + queue */}
              <div className="flex items-center justify-end gap-0.5 min-w-0">
                <button
                  type="button"
                  onClick={() => void playRadio(current)}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45 hover:text-amber-300"
                  aria-label="Radio"
                  title="Radio"
                >
                  <Radio size={16} />
                </button>
                <DownloadSongButton song={current} size={16} />
                <button
                  type="button"
                  onClick={() => setPlaylistOpen(true)}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45"
                  aria-label="Add to playlist"
                >
                  <ListPlus size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => void shareSong()}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45"
                  aria-label="Share"
                >
                  <Share2 size={16} />
                </button>
                {sleepTimerMinutesLeft != null ? (
                  <span className="hidden xl:inline-flex items-center gap-1 px-1.5 text-[10px] text-indigo-200/80">
                    <Moon size={12} /> {sleepTimerMinutesLeft}m
                  </span>
                ) : null}
                <Link
                  to="/music/queue"
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45 hover:text-violet-300"
                  aria-label="Queue page"
                  onClick={() => setQueueOpen(false)}
                >
                  <ListMusic size={16} />
                </Link>
                <button
                  type="button"
                  onClick={() => setQueueOpen(!queueOpen)}
                  className={`p-2 rounded-lg hover:bg-white/10 ${
                    queueOpen ? 'text-violet-300' : 'text-white/45'
                  }`}
                  aria-label="Quick queue"
                >
                  <ChevronUp size={16} className={queueOpen ? 'rotate-180' : ''} />
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45"
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMuted(false);
                    setVolume(v);
                    if (v > 0) setPrevVolume(v);
                  }}
                  className="ms-scrubber w-20 hidden md:block"
                  style={{
                    background: `linear-gradient(to right, rgb(196 181 253) ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,0.18) ${(muted ? 0 : volume) * 100}%)`,
                  }}
                  aria-label="Volume"
                />
                <button
                  onClick={hidePlayerBar}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45"
                  aria-label="Hide player"
                >
                  <ChevronDown size={16} />
                </button>
                <button
                  onClick={clear}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/45"
                  aria-label="Stop"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            {queueOpen ? <div className="max-w-[1600px] mx-auto px-3 pb-3">{queuePanel}</div> : null}
          </div>
        </>
      )}
    </>
  );
}
