import { Check, Download, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  downloadSongForOffline,
  isSongDownloaded,
  removeDownloadedSong,
} from '../lib/offlineDownloads';
import type { Song } from '../types/music';

interface Props {
  song: Song | null | undefined;
  className?: string;
  size?: number;
  /** Compact icon-only control (player bar). */
  compact?: boolean;
  onChanged?: (downloaded: boolean) => void;
}

export default function DownloadSongButton({
  song,
  className = '',
  size = 16,
  compact = true,
  onChanged,
}: Props) {
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    if (!song) {
      setDownloaded(false);
      return;
    }
    isSongDownloaded(song)
      .then((v) => {
        if (!cancelled) setDownloaded(v);
      })
      .catch(() => {
        if (!cancelled) setDownloaded(false);
      });
    return () => {
      cancelled = true;
    };
  }, [song?.id, song?.saavnId, song?.songName]);

  if (!song) return null;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (downloaded) {
        await removeDownloadedSong(song);
        setDownloaded(false);
        onChanged?.(false);
        window.dispatchEvent(new CustomEvent('moodsync:downloads-changed'));
      } else {
        await downloadSongForOffline(song);
        setDownloaded(true);
        onChanged?.(true);
        window.dispatchEvent(new CustomEvent('moodsync:downloads-changed'));
      }
    } catch {
      setError(downloaded ? 'Could not remove' : 'Download failed — try again online');
      setTimeout(() => setError(''), 2500);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          void toggle();
        }}
        disabled={busy}
        className={`min-h-11 min-w-11 inline-flex items-center justify-center p-2 rounded-lg hover:bg-white/10 active:bg-white/15 transition disabled:opacity-50 touch-manipulation ${
          downloaded ? 'text-violet-300' : 'text-white/50 hover:text-white'
        }`}
        aria-label={downloaded ? 'Remove download' : 'Download for offline'}
        title={
          downloaded
            ? 'Remove offline download'
            : 'Download real song for offline'
        }
      >
        {busy ? (
          <Loader2 size={size} className="animate-spin" />
        ) : downloaded ? (
          compact ? (
            <Check size={size} />
          ) : (
            <Trash2 size={size} />
          )
        ) : (
          <Download size={size} />
        )}
      </button>
      {error ? (
        <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] px-2 py-1 rounded bg-black/85 text-amber-200 z-10">
          {error}
        </span>
      ) : null}
    </span>
  );
}
