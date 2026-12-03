import type { Song } from '../types/music';

const LIKED_KEY = 'moodsync_offline_liked';
const RECENT_KEY = 'moodsync_offline_recent';
const CATALOG_KEY = 'moodsync_offline_catalog_v2';

function read(key: string): Song[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(key: string, songs: Song[], limit = 200) {
  try {
    localStorage.setItem(key, JSON.stringify(songs.slice(0, limit)));
  } catch {
    /* quota — keep a smaller pack */
    try {
      localStorage.setItem(key, JSON.stringify(songs.slice(0, 60)));
    } catch {
      /* ignore */
    }
  }
}

export function cacheLikedSongs(songs: Song[]) {
  write(LIKED_KEY, songs, 120);
}

export function cacheRecentSongs(songs: Song[]) {
  write(RECENT_KEY, songs, 120);
}

export function cacheOfflineCatalog(songs: Song[]) {
  write(CATALOG_KEY, songs, 250);
}

export function getOfflineLikedSongs(): Song[] {
  return read(LIKED_KEY);
}

export function getOfflineRecentSongs(): Song[] {
  return read(RECENT_KEY);
}

export function getOfflineCatalogSongs(): Song[] {
  return read(CATALOG_KEY);
}

/** Merge liked + recent + full offline pack (deduped). */
export function getAllOfflineSongs(): Song[] {
  const seen = new Set<string>();
  const out: Song[] = [];
  for (const song of [
    ...getOfflineCatalogSongs(),
    ...getOfflineLikedSongs(),
    ...getOfflineRecentSongs(),
  ]) {
    const key = song.saavnId || song.id || `${song.songName}:${song.artist}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...song, offline: true, source: song.source || 'local' });
  }
  return out;
}
