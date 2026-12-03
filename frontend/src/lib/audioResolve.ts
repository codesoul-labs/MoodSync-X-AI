import { musicApi } from '../api/client';
import type { Song } from '../types/music';
import { playableUrl } from '../types/music';

const CACHE_TTL_MS = 12 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

type CacheEntry = { url: string; at: number };
const streamCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string>>();

function cacheKey(song: Song): string {
  return song.saavnId || song.id || `${song.songName}:${song.artist}`;
}

function titlesLooselyMatch(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s*\(from[^)]*\)/g, '')
      .replace(/[^a-z0-9]+/g, '')
      .trim();
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return true;
  return na === nb || na.startsWith(nb) || nb.startsWith(na);
}

function pruneCache() {
  if (streamCache.size <= MAX_CACHE_ENTRIES) return;
  const oldest = [...streamCache.entries()].sort((a, b) => a[1].at - b[1].at);
  for (let i = 0; i < oldest.length - MAX_CACHE_ENTRIES; i++) {
    streamCache.delete(oldest[i][0]);
  }
}

function getCachedEntry(song: Song): string | undefined {
  if (song.audioUrl?.startsWith('blob:')) return song.audioUrl;
  if (song.previewUrl?.startsWith('blob:')) return song.previewUrl;

  const hit = streamCache.get(cacheKey(song));
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    streamCache.delete(cacheKey(song));
    return undefined;
  }
  return hit.url;
}

export function getCachedAudioUrl(song: Song): string | undefined {
  return getCachedEntry(song);
}

/** Drop cached CDN URLs so the next play re-resolves a fresh stream. */
export function invalidateSongAudio(song: Song): void {
  const key = cacheKey(song);
  streamCache.delete(key);
  inFlight.delete(key);
}

function remember(key: string, url: string): string {
  streamCache.set(key, { url, at: Date.now() });
  pruneCache();
  return url;
}

async function resolveSongAudioInner(song: Song, force = false): Promise<string> {
  const key = cacheKey(song);

  // Prefer user-downloaded real tracks (IndexedDB) — works fully offline
  try {
    const { getDownloadedBlobUrl } = await import('./offlineDownloads');
    const offlineUrl = await getDownloadedBlobUrl(song);
    if (offlineUrl) return remember(key, offlineUrl);
  } catch {
    // ignore IndexedDB errors
  }

  if (!force) {
    const cached = getCachedEntry(song);
    if (cached) return cached;
  }

  // Always prefer API play path when we have a catalog id — never trust stale CDN
  // URLs stuck on liked/recent meta (they expire and break playback).
  const sid =
    song.saavnId ||
    (song.id?.startsWith('saavn-') ? song.id.replace(/^saavn-/, '') : undefined);

  if (sid) {
    const { data } = await musicApi.get(`/api/music/play/${encodeURIComponent(sid)}`, {
      params: song.songName ? { songName: song.songName } : undefined,
    });
    // Only accept stream when API confirms same song (title match enforced server-side)
    if (data?.audioUrl) {
      if (
        data.songName &&
        song.songName &&
        !titlesLooselyMatch(song.songName, data.songName)
      ) {
        throw new Error('mismatched track');
      }
      return remember(key, data.audioUrl);
    }
  }

  const playPath = playableUrl(song);
  if (playPath && !playPath.startsWith('http') && playPath !== `/api/music/play/${sid || ''}`) {
    const { data } = await musicApi.get(playPath);
    if (data?.audioUrl) {
      // Local offline audio needs auth — fetch as blob for <audio>
      if (typeof data.audioUrl === 'string' && data.audioUrl.startsWith('/api/songs/')) {
        const blobRes = await musicApi.get(data.audioUrl, { responseType: 'blob' });
        const blobUrl = URL.createObjectURL(blobRes.data);
        return remember(key, blobUrl);
      }
      return remember(key, data.audioUrl);
    }
  }

  // Direct local catalog id (no Saavn)
  if (song.id && (song.source === 'local' || song.offline || song.audioFile)) {
    try {
      const { data } = await musicApi.get(`/api/songs/${encodeURIComponent(song.id)}/stream`);
      if (data?.audioUrl?.startsWith('/api/songs/')) {
        const blobRes = await musicApi.get(data.audioUrl, { responseType: 'blob' });
        return remember(key, URL.createObjectURL(blobRes.data));
      }
      if (data?.audioUrl) return remember(key, data.audioUrl);
    } catch {
      // fall through to resolve
    }
  }

  const { data } = await musicApi.post('/api/songs/resolve', {
    songName: song.songName,
    artist: song.artist,
    movie: song.movie,
    album: song.album,
    language: song.language,
  });
  if (!data?.audioUrl) throw new Error('not found');
  return remember(key, data.audioUrl);
}

export async function resolveSongAudio(song: Song, options?: { force?: boolean }): Promise<string> {
  const force = Boolean(options?.force);
  if (force) {
    invalidateSongAudio(song);
  }

  // Offline downloads always win (even over CDN cache)
  try {
    const { getDownloadedBlobUrl } = await import('./offlineDownloads');
    const offlineUrl = await getDownloadedBlobUrl(song);
    if (offlineUrl) return remember(cacheKey(song), offlineUrl);
  } catch {
    /* ignore */
  }

  if (!force) {
    const cached = getCachedEntry(song);
    if (cached) return cached;
  }

  const key = cacheKey(song) + (force ? ':force' : '');
  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = resolveSongAudioInner(song, force).finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

export function prefetchSongAudio(song: Song | null | undefined): void {
  if (!song || getCachedEntry(song)) return;
  resolveSongAudio(song).catch(() => undefined);
}
