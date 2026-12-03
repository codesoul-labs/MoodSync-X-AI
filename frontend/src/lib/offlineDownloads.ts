import { musicApi } from '../api/client';
import type { Song } from '../types/music';

const DB_NAME = 'moodsync_offline_v1';
const STORE = 'downloads';
const DB_VERSION = 1;

export type DownloadedSong = Song & {
  downloadedAt: number;
  sizeBytes?: number;
};

export function offlineSongKey(song: Pick<Song, 'id' | 'saavnId' | 'songName' | 'artist'>): string {
  return song.saavnId || song.id || `${song.songName}:${song.artist}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

export async function listDownloadedSongs(): Promise<DownloadedSong[]> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const rows = (await idbReq(tx.objectStore(STORE).getAll())) as {
    key: string;
    song: Song;
    downloadedAt: number;
    sizeBytes?: number;
  }[];
  return rows
    .map((r) => ({
      ...r.song,
      offline: true,
      downloadedAt: r.downloadedAt,
      sizeBytes: r.sizeBytes,
    }))
    .sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
}

export async function isSongDownloaded(song: Song): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const row = await idbReq(tx.objectStore(STORE).get(offlineSongKey(song)));
  return Boolean(row);
}

export async function getDownloadedBlobUrl(song: Song): Promise<string | null> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const row = (await idbReq(tx.objectStore(STORE).get(offlineSongKey(song)))) as
    | { blob: Blob }
    | undefined;
  if (!row?.blob) return null;
  return URL.createObjectURL(row.blob);
}

export async function removeDownloadedSong(song: Song): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  await idbReq(tx.objectStore(STORE).delete(offlineSongKey(song)));
}

async function fetchAudioBlob(song: Song): Promise<Blob> {
  const sid =
    song.saavnId ||
    (song.id?.startsWith('saavn-') ? song.id.replace(/^saavn-/, '') : undefined);

  if (sid) {
    const res = await musicApi.get(`/api/music/download/${encodeURIComponent(sid)}`, {
      params: song.songName ? { songName: song.songName } : undefined,
      responseType: 'blob',
      // Axios may treat JSON error bodies as blob — check type
      validateStatus: (s) => s >= 200 && s < 300,
    });
    const blob = res.data as Blob;
    if (blob.type?.includes('json')) {
      throw new Error('Download failed');
    }
    if (blob.size > 1000) return blob;
  }

  // Resolve by metadata via backend proxy (no CORS)
  const res = await musicApi.post(
    '/api/music/download',
    {
      songName: song.songName,
      artist: song.artist,
      movie: song.movie,
      album: song.album,
      language: song.language,
      saavnId: sid,
    },
    { responseType: 'blob' },
  );
  const blob = res.data as Blob;
  if (blob.type?.includes('json') || blob.size < 1000) {
    throw new Error('Could not download this song');
  }
  return blob;
}

/** Download a real online track for offline playback. */
export async function downloadSongForOffline(song: Song): Promise<DownloadedSong> {
  const blob = await fetchAudioBlob(song);

  const meta: Song = {
    id: song.id,
    songName: song.songName,
    artist: song.artist,
    mood: song.mood || 'NEUTRAL',
    language: song.language || 'Hindi',
    album: song.album,
    movie: song.movie,
    imageUrl: song.imageUrl,
    saavnId: song.saavnId,
    source: song.source || 'saavn',
    offline: true,
  };

  const record = {
    key: offlineSongKey(song),
    song: meta,
    blob,
    downloadedAt: Date.now(),
    sizeBytes: blob.size,
  };

  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  await idbReq(tx.objectStore(STORE).put(record));

  // Drop CDN cache so next play uses the offline blob
  try {
    const { invalidateSongAudio } = await import('./audioResolve');
    invalidateSongAudio(meta);
  } catch {
    /* ignore */
  }

  return { ...meta, downloadedAt: record.downloadedAt, sizeBytes: record.sizeBytes };
}
