import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { musicApi } from '../api/client';
import type { Song } from '../types/music';
import { getCachedAudioUrl, invalidateSongAudio, resolveSongAudio } from '../lib/audioResolve';

export type RepeatMode = 'off' | 'all' | 'one';

interface MusicPlayerContextValue {
  current: Song | null;
  queue: Song[];
  queueIndex: number;
  playerBarVisible: boolean;
  nowPlayingOpen: boolean;
  playing: boolean;
  progress: number;
  duration: number;
  audioLoading: boolean;
  audioError: string;
  shuffle: boolean;
  repeat: RepeatMode;
  queueOpen: boolean;
  radioMode: boolean;
  volume: number;
  sleepTimerEndsAt: number | null;
  sleepTimerMinutesLeft: number | null;
  playSong: (song: Song) => void;
  playQueue: (songs: Song[], startIndex?: number) => void;
  playRadio: (seed: Song) => Promise<void>;
  appendToQueue: (songs: Song[]) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearUpcoming: () => void;
  playNext: () => void;
  playPrev: () => void;
  clear: () => void;
  hidePlayerBar: () => void;
  showPlayerBar: () => void;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setQueueOpen: (open: boolean) => void;
  jumpToQueueIndex: (index: number) => void;
  setVolume: (volume: number) => void;
  setSleepTimer: (minutes: number | null) => void;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

function logPlayEvent(song: Song) {
  musicApi
    .post('/api/music/play-event', {
      id: song.id,
      songName: song.songName,
      artist: song.artist,
      mood: song.mood,
      language: song.language,
      album: song.album,
      movie: song.movie,
      imageUrl: song.imageUrl,
      saavnId: song.saavnId,
      playUrl: song.playUrl,
      audioUrl: song.audioUrl,
      previewUrl: song.previewUrl,
      source: song.source,
    })
    .catch(() => undefined);
}

function GlobalAudioElement({
  song,
  audioRef,
  userPausedRef,
  volume,
  onEnded,
  onPrev,
  onNext,
  onPlayingChange,
  onProgress,
  onDuration,
  onLoadingChange,
  onError,
}: {
  song: Song;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  userPausedRef: React.MutableRefObject<boolean>;
  volume: number;
  onEnded: () => void;
  onPrev: () => void;
  onNext: () => void;
  onPlayingChange: (playing: boolean) => void;
  onProgress: (time: number) => void;
  onDuration: (time: number) => void;
  onLoadingChange: (loading: boolean) => void;
  onError: (message: string) => void;
}) {
  const [src, setSrc] = useState<string | null>(() => getCachedAudioUrl(song) ?? null);
  const retryRef = useRef(0);
  const onEndedRef = useRef(onEnded);
  const onPrevRef = useRef(onPrev);
  const onNextRef = useRef(onNext);
  onEndedRef.current = onEnded;
  onPrevRef.current = onPrev;
  onNextRef.current = onNext;

  const loadAudio = useCallback(
    async (target: Song, force = false) => {
      if (!force) {
        const instant = getCachedAudioUrl(target);
        if (instant) {
          setSrc(instant);
          onLoadingChange(false);
          onError('');
          return;
        }
      } else {
        invalidateSongAudio(target);
      }

      onLoadingChange(true);
      onError('');

      try {
        const url = await resolveSongAudio(target, { force });
        setSrc(url);
      } catch {
        onError(`Could not play "${target.songName}". Trying next…`);
        setSrc(null);
        // Auto-skip so one dead track doesn't kill the queue
        setTimeout(() => onNextRef.current(), 400);
      } finally {
        onLoadingChange(false);
      }
    },
    [onError, onLoadingChange],
  );

  useEffect(() => {
    retryRef.current = 0;
    userPausedRef.current = false;
    onPlayingChange(true);
    onProgress(0);
    // Prefer API re-resolve over stale CDN URLs stuck on song.audioUrl
    const instant = getCachedAudioUrl(song);
    setSrc(instant ?? null);
    onLoadingChange(!instant);
    onError('');
    if (!instant) void loadAudio(song, false);
    logPlayEvent(song);
  }, [song.id, song.saavnId, song.songName, song.playUrl, loadAudio, onPlayingChange, onProgress, onLoadingChange, onError, userPausedRef]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return;

    audio.src = src;
    audio.load();
    if (!userPausedRef.current) {
      void audio.play().catch(() => onPlayingChange(false));
    }

    const onTime = () => {
      onProgress(audio.currentTime);
    };
    const onMeta = () => onDuration(audio.duration || 0);
    const onPlay = () => onPlayingChange(true);
    const onPause = () => onPlayingChange(false);
    const onEndedEv = () => onEndedRef.current();
    const onErr = () => {
      if (retryRef.current < 2) {
        retryRef.current += 1;
        void loadAudio(song, true);
        return;
      }
      onError('Playback failed. Skipping…');
      onPlayingChange(false);
      setTimeout(() => onNextRef.current(), 350);
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEndedEv);
    audio.addEventListener('error', onErr);

    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEndedEv);
      audio.removeEventListener('error', onErr);
    };
  }, [src, audioRef, userPausedRef, song, loadAudio, onPlayingChange, onProgress, onDuration, onError]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !song) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.songName,
      artist: song.artist,
      album: song.album || song.movie || 'MoodSync',
      artwork: song.imageUrl ? [{ src: song.imageUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => {
      userPausedRef.current = false;
      void audioRef.current?.play();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      userPausedRef.current = true;
      audioRef.current?.pause();
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => onPrevRef.current());
    navigator.mediaSession.setActionHandler('nexttrack', () => onNextRef.current());
    return () => {
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('previoustrack', null);
      navigator.mediaSession.setActionHandler('nexttrack', null);
    };
  }, [song, audioRef, userPausedRef]);

  useEffect(() => {
    const resumeIfNeeded = () => {
      if (document.visibilityState !== 'visible' || userPausedRef.current) return;
      const audio = audioRef.current;
      if (audio && audio.paused && src) {
        void audio.play().catch(() => onPlayingChange(false));
      }
    };

    document.addEventListener('visibilitychange', resumeIfNeeded);
    window.addEventListener('pageshow', resumeIfNeeded);
    window.addEventListener('focus', resumeIfNeeded);

    return () => {
      document.removeEventListener('visibilitychange', resumeIfNeeded);
      window.removeEventListener('pageshow', resumeIfNeeded);
      window.removeEventListener('focus', resumeIfNeeded);
    };
  }, [src, audioRef, userPausedRef, onPlayingChange]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = Math.min(1, Math.max(0, volume));
  }, [volume, audioRef, src]);

  return <audio ref={audioRef} preload="auto" playsInline className="sr-only" aria-hidden />;
}

function readStoredVolume() {
  try {
    const raw = localStorage.getItem('moodsync_volume');
    if (raw == null) return 0.9;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.9;
  } catch {
    return 0.9;
  }
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Song[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [playerBarVisible, setPlayerBarVisible] = useState(true);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [queueOpen, setQueueOpen] = useState(false);
  const [radioMode, setRadioMode] = useState(true);
  const [volume, setVolumeState] = useState(readStoredVolume);
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepTimerMinutesLeft, setSleepTimerMinutesLeft] = useState<number | null>(null);

  const queueRef = useRef<Song[]>([]);
  const queueIndexRef = useRef(0);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const radioModeRef = useRef(true);
  const radioLoadingRef = useRef(false);
  const originalQueueRef = useRef<Song[]>([]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const userPausedRef = useRef(false);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  radioModeRef.current = radioMode;

  const current = queue[queueIndex] ?? null;

  const playSong = useCallback((song: Song) => {
    userPausedRef.current = false;
    originalQueueRef.current = [song];
    setQueue([song]);
    setQueueIndex(0);
    setRadioMode(true);
    setPlayerBarVisible(typeof window !== 'undefined' && window.innerWidth >= 1024);
  }, []);

  const playQueue = useCallback((songs: Song[], startIndex = 0) => {
    if (!songs.length) return;
    userPausedRef.current = false;
    const idx = Math.min(Math.max(startIndex, 0), songs.length - 1);
    originalQueueRef.current = songs;
    let nextQueue = songs;
    let nextIndex = idx;
    if (shuffleRef.current && songs.length > 1) {
      const start = songs[idx];
      const rest = songs.filter((_, i) => i !== idx).sort(() => Math.random() - 0.5);
      nextQueue = [start, ...rest];
      nextIndex = 0;
    }
    setQueue(nextQueue);
    setQueueIndex(nextIndex);
    setRadioMode(true);
    setPlayerBarVisible(typeof window !== 'undefined' && window.innerWidth >= 1024);
  }, []);

  const appendToQueue = useCallback((songs: Song[]) => {
    if (!songs.length) return;
    setQueue((prev) => {
      const seen = new Set(prev.map((s) => s.saavnId || s.id));
      const extra = songs.filter((s) => !seen.has(s.saavnId || s.id));
      const next = [...prev, ...extra];
      originalQueueRef.current = next;
      return next;
    });
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.filter((_, i) => i !== index);
      originalQueueRef.current = next;
      setQueueIndex((qi) => {
        if (index < qi) return qi - 1;
        if (index === qi) return Math.min(qi, Math.max(0, next.length - 1));
        return qi;
      });
      return next;
    });
  }, []);

  const moveQueueItem = useCallback((from: number, to: number) => {
    setQueue((prev) => {
      if (from < 0 || from >= prev.length || to < 0 || to >= prev.length || from === to) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      originalQueueRef.current = next;
      setQueueIndex((qi) => {
        if (qi === from) return to;
        if (from < qi && to >= qi) return qi - 1;
        if (from > qi && to <= qi) return qi + 1;
        return qi;
      });
      return next;
    });
  }, []);

  const clearUpcoming = useCallback(() => {
    setQueue((prev) => {
      const i = queueIndexRef.current;
      const next = prev.slice(0, i + 1);
      originalQueueRef.current = next;
      return next;
    });
  }, []);

  const setVolume = useCallback((v: number) => {
    const next = Math.min(1, Math.max(0, v));
    setVolumeState(next);
    try {
      localStorage.setItem('moodsync_volume', String(next));
    } catch {
      /* ignore */
    }
    if (audioRef.current) audioRef.current.volume = next;
  }, []);

  const setSleepTimer = useCallback((minutes: number | null) => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (minutes == null || minutes <= 0) {
      setSleepTimerEndsAt(null);
      setSleepTimerMinutesLeft(null);
      return;
    }
    const ends = Date.now() + minutes * 60_000;
    setSleepTimerEndsAt(ends);
    setSleepTimerMinutesLeft(minutes);
    sleepTimerRef.current = setTimeout(() => {
      userPausedRef.current = true;
      audioRef.current?.pause();
      setSleepTimerEndsAt(null);
      setSleepTimerMinutesLeft(null);
      sleepTimerRef.current = null;
    }, minutes * 60_000);
  }, []);

  const playRadio = useCallback(async (seed: Song) => {
    userPausedRef.current = false;
    setRadioMode(true);
    setPlayerBarVisible(typeof window !== 'undefined' && window.innerWidth >= 1024);
    setQueue([seed]);
    setQueueIndex(0);
    originalQueueRef.current = [seed];
    try {
      const { data } = await musicApi.get<{ items: Song[] }>('/api/music/radio', {
        params: {
          artist: seed.artist,
          songName: seed.songName,
          language: seed.language,
          limit: 24,
        },
      });
      const items = data.items || [];
      const merged = [seed, ...items.filter((s) => (s.saavnId || s.id) !== (seed.saavnId || seed.id))];
      setQueue(merged);
      originalQueueRef.current = merged;
      setQueueIndex(0);
    } catch {
      // seed alone is fine
    }
  }, []);

  const extendRadio = useCallback(async () => {
    if (radioLoadingRef.current || !radioModeRef.current) return;
    const seed = queueRef.current[queueIndexRef.current] || queueRef.current[queueRef.current.length - 1];
    if (!seed) return;
    radioLoadingRef.current = true;
    try {
      const { data } = await musicApi.get<{ items: Song[] }>('/api/music/radio', {
        params: {
          artist: seed.artist,
          songName: seed.songName,
          language: seed.language,
          limit: 16,
        },
      });
      const seen = new Set(queueRef.current.map((s) => s.saavnId || s.id));
      const extra = (data.items || []).filter((s) => !seen.has(s.saavnId || s.id));
      if (extra.length) {
        setQueue((prev) => {
          const next = [...prev, ...extra];
          originalQueueRef.current = next;
          return next;
        });
        setQueueIndex((i) => i + 1);
      }
    } catch {
      // ignore
    } finally {
      radioLoadingRef.current = false;
    }
  }, []);

  const playNext = useCallback(() => {
    const len = queueRef.current.length;
    const i = queueIndexRef.current;
    const mode = repeatRef.current;
    if (mode === 'one') {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        void audio.play();
      }
      return;
    }
    if (i < len - 1) {
      setQueueIndex(i + 1);
      return;
    }
    if (mode === 'all' && len > 0) {
      setQueueIndex(0);
      return;
    }
    // Autoplay radio when queue ends
    if (radioModeRef.current) {
      void extendRadio();
    }
  }, [extendRadio]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    setQueueIndex((i) => (i > 0 ? i - 1 : i));
  }, []);

  const clear = useCallback(() => {
    userPausedRef.current = true;
    audioRef.current?.pause();
    setQueue([]);
    setQueueIndex(0);
    setPlayerBarVisible(true);
    setNowPlayingOpen(false);
    setPlaying(false);
    setProgress(0);
    setDuration(0);
    setAudioError('');
    setQueueOpen(false);
    setRadioMode(true);
  }, []);

  const hidePlayerBar = useCallback(() => setPlayerBarVisible(false), []);
  const showPlayerBar = useCallback(() => setPlayerBarVisible(true), []);
  const openNowPlaying = useCallback(() => {
    setNowPlayingOpen(true);
    setPlayerBarVisible(true);
  }, []);
  const closeNowPlaying = useCallback(() => setNowPlayingOpen(false), []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      userPausedRef.current = false;
      void audio.play();
    } else {
      userPausedRef.current = true;
      audio.pause();
    }
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setProgress(seconds);
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      shuffleRef.current = next;
      const currentSong = queueRef.current[queueIndexRef.current];
      if (!currentSong) return next;
      if (next) {
        const rest = queueRef.current
          .filter((_, i) => i !== queueIndexRef.current)
          .sort(() => Math.random() - 0.5);
        setQueue([currentSong, ...rest]);
        setQueueIndex(0);
      } else if (originalQueueRef.current.length) {
        const idx = originalQueueRef.current.findIndex(
          (s) => s.id === currentSong.id || (s.saavnId && s.saavnId === currentSong.saavnId),
        );
        setQueue(originalQueueRef.current);
        setQueueIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      repeatRef.current = next;
      return next;
    });
  }, []);

  const jumpToQueueIndex = useCallback((index: number) => {
    if (index < 0 || index >= queueRef.current.length) return;
    setQueueIndex(index);
  }, []);

  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setSleepTimerMinutesLeft(null);
      return;
    }
    const tick = () => {
      const leftMs = sleepTimerEndsAt - Date.now();
      if (leftMs <= 0) {
        setSleepTimerMinutesLeft(0);
        return;
      }
      setSleepTimerMinutesLeft(Math.ceil(leftMs / 60_000));
    };
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [sleepTimerEndsAt]);

  useEffect(() => {
    return () => {
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        playNext();
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        playPrev();
        return;
      }
      if (e.key === 'l' || e.key === 'L') {
        // Like handled in GlobalPlayerBar via custom event
        window.dispatchEvent(new CustomEvent('moodsync:toggle-like'));
        return;
      }
      if (e.key === 's' || e.key === 'S') {
        toggleShuffle();
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        cycleRepeat();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, playNext, playPrev, toggleShuffle, cycleRepeat]);

  const value = useMemo(
    () => ({
      current,
      queue,
      queueIndex,
      playerBarVisible,
      nowPlayingOpen,
      playing,
      progress,
      duration,
      audioLoading,
      audioError,
      shuffle,
      repeat,
      queueOpen,
      radioMode,
      volume,
      sleepTimerEndsAt,
      sleepTimerMinutesLeft,
      playSong,
      playQueue,
      playRadio,
      appendToQueue,
      removeFromQueue,
      moveQueueItem,
      clearUpcoming,
      playNext,
      playPrev,
      clear,
      hidePlayerBar,
      showPlayerBar,
      openNowPlaying,
      closeNowPlaying,
      togglePlay,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setQueueOpen,
      jumpToQueueIndex,
      setVolume,
      setSleepTimer,
    }),
    [
      current,
      queue,
      queueIndex,
      playerBarVisible,
      nowPlayingOpen,
      playing,
      progress,
      duration,
      audioLoading,
      audioError,
      shuffle,
      repeat,
      queueOpen,
      radioMode,
      volume,
      sleepTimerEndsAt,
      sleepTimerMinutesLeft,
      playSong,
      playQueue,
      playRadio,
      appendToQueue,
      removeFromQueue,
      moveQueueItem,
      clearUpcoming,
      playNext,
      playPrev,
      clear,
      hidePlayerBar,
      showPlayerBar,
      openNowPlaying,
      closeNowPlaying,
      togglePlay,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      jumpToQueueIndex,
      setVolume,
      setSleepTimer,
    ],
  );

  return (
    <MusicPlayerContext.Provider value={value}>
      {children}
      {current ? (
        <GlobalAudioElement
          key={current.id}
          song={current}
          audioRef={audioRef}
          userPausedRef={userPausedRef}
          volume={volume}
          onEnded={playNext}
          onPrev={playPrev}
          onNext={playNext}
          onPlayingChange={setPlaying}
          onProgress={setProgress}
          onDuration={setDuration}
          onLoadingChange={setAudioLoading}
          onError={setAudioError}
        />
      ) : null}
    </MusicPlayerContext.Provider>
  );
}

export function useMusicPlayer() {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) throw new Error('useMusicPlayer must be used within MusicPlayerProvider');
  return ctx;
}
