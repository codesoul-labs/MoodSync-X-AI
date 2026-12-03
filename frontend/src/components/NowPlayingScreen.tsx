import {
  ChevronDown,
  Heart,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { musicApi } from '../api/client';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import AddToPlaylistModal from './AddToPlaylistModal';
import DownloadSongButton from './DownloadSongButton';

function formatTime(s: number) {
  if (!s || Number.isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${sec}`;
}

/** Canvas-style motion on album art (video-like layer while song plays) */
function PlayingVisual({
  imageUrl,
  playing,
  title,
  trackKey,
}: {
  imageUrl?: string;
  playing: boolean;
  title: string;
  trackKey: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let t0 = performance.now();

    const draw = (now: number) => {
      if (disposed) return;
      const g = canvas.getContext('2d');
      if (!g) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w < 2 || h < 2) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      const bars = 32;
      const gap = 2.2;
      const barW = (w - gap * (bars - 1)) / bars;
      const baseY = h - 4;
      const t = (now - t0) / 1000;

      for (let i = 0; i < bars; i++) {
        const wave = playing
          ? 0.28 +
            0.72 *
              Math.abs(
                Math.sin(t * 3.4 + i * 0.42) * 0.55 +
                  Math.sin(t * 5.4 + i * 0.88) * 0.45,
              )
          : 0.1;
        const barH = Math.max(3, wave * (h * 0.62));
        const x = i * (barW + gap);
        const grad = g.createLinearGradient(0, baseY - barH, 0, baseY);
        grad.addColorStop(0, 'rgba(196,181,253,0.95)');
        grad.addColorStop(1, 'rgba(244,114,182,0.4)');
        g.fillStyle = grad;
        const r = Math.min(3, barW / 2);
        g.beginPath();
        g.moveTo(x + r, baseY - barH);
        g.arcTo(x + barW, baseY - barH, x + barW, baseY, r);
        g.arcTo(x + barW, baseY, x, baseY, r);
        g.arcTo(x, baseY, x, baseY - barH, r);
        g.arcTo(x, baseY - barH, x + barW, baseY - barH, r);
        g.closePath();
        g.fill();
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [playing, trackKey]);

  return (
    <div className="relative w-full max-w-[min(100%,22rem)] sm:max-w-md mx-auto aspect-square">
      <div
        key={trackKey}
        className="absolute inset-0 rounded-lg overflow-hidden shadow-2xl shadow-black/60 animate-[music-grid-in_0.35s_ease-out]"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={title}
            className={`w-full h-full object-cover ${playing ? 'now-playing-art-zoom' : ''}`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-violet-600 to-fuchsia-900 flex items-center justify-center text-6xl font-black text-white/80">
            ♪
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15 pointer-events-none" />
        <div
          className={`absolute inset-0 pointer-events-none mix-blend-soft-light ${
            playing ? 'now-playing-canvas-sweep' : 'opacity-25'
          }`}
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-x-0 bottom-0 h-[40%] w-full pointer-events-none"
          aria-hidden
        />
      </div>
    </div>
  );
}

export default function NowPlayingScreen() {
  const {
    current,
    nowPlayingOpen,
    closeNowPlaying,
    playing,
    progress,
    duration,
    audioLoading,
    shuffle,
    repeat,
    queueIndex,
    queue,
    radioMode,
    togglePlay,
    seekTo,
    playNext,
    playPrev,
    toggleShuffle,
    cycleRepeat,
    playRadio,
    setQueueOpen,
  } = useMusicPlayer();

  const [liked, setLiked] = useState(false);
  const [liking, setLiking] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [scrubbing, setScrubbing] = useState(false);

  useEffect(() => {
    if (!nowPlayingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNowPlaying();
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nowPlayingOpen, closeNowPlaying, togglePlay]);

  useEffect(() => {
    if (!current || !nowPlayingOpen) return;
    let cancelled = false;
    musicApi
      .get<{ items: { id?: string; saavnId?: string }[] }>('/api/music/likes', { params: { limit: 200 } })
      .then(({ data }) => {
        if (cancelled) return;
        setLiked(
          (data.items || []).some(
            (s) => (current.saavnId && s.saavnId === current.saavnId) || s.id === current.id,
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [current?.id, current?.saavnId, nowPlayingOpen]);

  if (!nowPlayingOpen || !current) return null;

  const subtitle = [current.artist, current.movie || current.album].filter(Boolean).join(' · ');
  const canNext = repeat !== 'off' || radioMode || queueIndex < queue.length - 1;
  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;
  const trackKey = current.saavnId || current.id;

  const toggleLike = async () => {
    if (liking) return;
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
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col now-playing-screen">
      <div className="absolute inset-0 overflow-hidden">
        {current.imageUrl ? (
          <img
            key={trackKey}
            src={current.imageUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-60 now-playing-backdrop-shift"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-violet-900 via-[#12121a] to-fuchsia-950" />
        )}
        <div className="absolute inset-0 bg-[#0b0b12]/70 backdrop-blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#0b0b12]" />
      </div>

      <AddToPlaylistModal open={playlistOpen} song={current} onClose={() => setPlaylistOpen(false)} />

      <div className="relative z-10 flex flex-col h-full max-w-lg mx-auto w-full px-5 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-5 sm:mb-7">
          <button
            type="button"
            onClick={closeNowPlaying}
            className="p-2 -ml-2 rounded-full hover:bg-white/10 text-white/80 active:scale-95 transition"
            aria-label="Close now playing"
          >
            <ChevronDown size={26} />
          </button>
          <div className="text-center min-w-0">
            <p className="text-[10px] uppercase tracking-[0.22em] text-white/45 font-semibold">
              Now playing
            </p>
            <p className="text-xs text-white/55 truncate max-w-[14rem]">
              {queue.length > 1
                ? `Track ${queueIndex + 1} of ${queue.length}`
                : current.language || 'MoodSync'}
              {radioMode ? ' · Radio' : ''}
            </p>
          </div>
          <Link
            to="/music/queue"
            onClick={closeNowPlaying}
            className="p-2 -mr-2 rounded-full hover:bg-white/10 text-white/80 active:scale-95 transition"
            aria-label="Open queue"
          >
            <ListMusic size={22} />
          </Link>
        </div>

        <div className="flex-1 flex flex-col justify-center gap-7 min-h-0 py-1">
          <PlayingVisual
            imageUrl={current.imageUrl}
            playing={playing}
            title={current.songName}
            trackKey={trackKey}
          />

          <div className="flex items-start gap-3 min-w-0">
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight truncate">
                {current.songName}
              </h2>
              <p className="text-base text-white/55 truncate mt-1">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => void toggleLike()}
              disabled={liking}
              className={`p-2 mt-0.5 shrink-0 transition ${
                liked ? 'text-rose-400 scale-110' : 'text-white/45 hover:text-white'
              }`}
              aria-label={liked ? 'Unlike' : 'Like'}
            >
              <Heart size={24} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>

          <div className="space-y-2">
            <div className="relative h-3 flex items-center group">
              <div className="absolute inset-x-0 h-1 rounded-full bg-white/15 overflow-hidden pointer-events-none">
                <div
                  className={`h-full bg-gradient-to-r from-violet-300 to-fuchsia-300 ${
                    scrubbing || playing ? '' : 'transition-[width] duration-150'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={progress}
                onChange={(e) => seekTo(Number(e.target.value))}
                onPointerDown={() => setScrubbing(true)}
                onPointerUp={() => setScrubbing(false)}
                className="ms-scrubber absolute inset-0 w-full opacity-100"
                style={{
                  background: `linear-gradient(to right, rgb(196 181 253) ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
                }}
                aria-label="Seek"
              />
            </div>
            <div className="flex justify-between text-[11px] text-white/45 tabular-nums px-0.5">
              <span>{formatTime(progress)}</span>
              <span>{audioLoading ? 'Buffering…' : formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between px-0.5">
            <button
              type="button"
              onClick={toggleShuffle}
              className={`p-2.5 rounded-full transition ${
                shuffle ? 'text-violet-300' : 'text-white/40 hover:text-white/70'
              }`}
              aria-label="Shuffle"
            >
              <Shuffle size={20} />
            </button>
            <button
              type="button"
              onClick={playPrev}
              disabled={queueIndex === 0}
              className="p-2.5 rounded-full text-white disabled:opacity-30 active:scale-90 transition"
              aria-label="Previous"
            >
              <SkipBack size={28} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="w-[4.25rem] h-[4.25rem] rounded-full bg-white text-neutral-900 flex items-center justify-center shadow-xl shadow-black/45 hover:scale-105 active:scale-95 transition"
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? (
                <Pause size={30} fill="currentColor" />
              ) : (
                <Play size={30} fill="currentColor" className="ml-1" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              disabled={!canNext}
              className="p-2.5 rounded-full text-white disabled:opacity-30 active:scale-90 transition"
              aria-label="Next"
            >
              <SkipForward size={28} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              className={`p-2.5 rounded-full transition ${
                repeat !== 'off' ? 'text-violet-300' : 'text-white/40 hover:text-white/70'
              }`}
              aria-label="Repeat"
            >
              {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-6 text-white/45">
            <DownloadSongButton song={current} size={20} compact={false} />
            <button
              type="button"
              onClick={() => void playRadio(current)}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:text-amber-300 active:bg-white/10 transition touch-manipulation"
              aria-label="Radio"
              title="Start radio"
            >
              <Radio size={20} />
            </button>
            <button
              type="button"
              onClick={() => setPlaylistOpen(true)}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:text-white active:bg-white/10 transition touch-manipulation"
              aria-label="Add to playlist"
            >
              <ListPlus size={20} />
            </button>
            <button
              type="button"
              onClick={() => void shareSong()}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:text-white active:bg-white/10 transition touch-manipulation"
              aria-label="Share"
            >
              <Share2 size={20} />
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueOpen(true);
                closeNowPlaying();
              }}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:text-violet-300 active:bg-white/10 transition touch-manipulation"
              aria-label="Queue"
            >
              <ListMusic size={20} />
            </button>
          </div>
        </div>
      </div>

      {shareNote ? (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[90] px-3 py-1.5 rounded-full bg-black/80 text-xs text-white/80">
          {shareNote}
        </div>
      ) : null}
    </div>
  );
}
