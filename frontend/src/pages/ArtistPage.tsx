import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Heart, Radio } from 'lucide-react';
import { musicApi } from '../api/client';
import MusicPlaylistShell from '../components/MusicPlaylistShell';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { Song, SongSearchResult } from '../types/music';

function artistHue(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i) * 17) % 360;
  return h;
}

function artistInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export default function ArtistPage() {
  const { name = '' } = useParams();
  const artistName = decodeURIComponent(name);
  const { playRadio } = useMusicPlayer();
  const [items, setItems] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [followed, setFollowed] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setPage(1);
      try {
        const { data } = await musicApi.get<SongSearchResult>('/api/songs', {
          params: { q: artistName, type: 'singer', per_page: 50, page: 1, language: 'Global' },
        });
        if (!cancelled) {
          setItems(data.items || []);
          setHasMore(Boolean(data.hasMore) || (data.items || []).length >= 50);
        }
      } catch {
        if (!cancelled) setError('Could not load artist songs');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [artistName]);

  useEffect(() => {
    let cancelled = false;
    musicApi
      .get<{ followed: boolean }>('/api/music/following/check', { params: { artist: artistName } })
      .then(({ data }) => {
        if (!cancelled) setFollowed(Boolean(data.followed));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [artistName]);

  const loadMore = useCallback(async () => {
    const next = page + 1;
    setLoadingMore(true);
    try {
      const { data } = await musicApi.get<SongSearchResult>('/api/songs', {
        params: { q: artistName, type: 'singer', per_page: 50, page: next, language: 'Global' },
      });
      const more = data.items || [];
      setItems((prev) => {
        const seen = new Set(prev.map((s) => s.saavnId || s.id));
        const merged = [...prev];
        for (const song of more) {
          const key = song.saavnId || song.id;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(song);
          }
        }
        return merged;
      });
      setPage(next);
      setHasMore(more.length > 0 && data.hasMore !== false);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [artistName, page]);

  const toggleFollow = async () => {
    if (followBusy) return;
    setFollowBusy(true);
    try {
      if (followed) {
        await musicApi.delete(`/api/music/following/${encodeURIComponent(artistName)}`);
        setFollowed(false);
      } else {
        await musicApi.post('/api/music/following', { artist: artistName });
        setFollowed(true);
      }
    } catch {
      // ignore
    } finally {
      setFollowBusy(false);
    }
  };

  const hue = artistHue(artistName);

  return (
    <MusicPlaylistShell
      kind="Artist"
      title={artistName}
      subtitle="Popular songs and album tracks"
      items={items}
      loading={loading}
      error={error}
      heroGradient="from-violet-800/70 via-purple-950/95 to-[#0b0b12]"
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
      coverContent={
        <div
          className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded-full shadow-2xl shadow-black/50 flex items-center justify-center text-4xl font-bold text-white"
          style={{
            background: `linear-gradient(145deg, hsl(${hue} 52% 40%), hsl(${(hue + 55) % 360} 58% 20%))`,
          }}
        >
          {artistInitials(artistName)}
        </div>
      }
      actions={
        <>
          <button
            type="button"
            disabled={!items.length}
            onClick={() => items[0] && void playRadio(items[0])}
            className="px-4 py-2 rounded-full border border-white/20 text-sm text-white/70 hover:text-white hover:border-white/40 inline-flex items-center gap-2 disabled:opacity-40"
          >
            <Radio size={16} /> Radio
          </button>
          <button
            type="button"
            disabled={followBusy}
            onClick={() => void toggleFollow()}
            className={`px-4 py-2 rounded-full border text-sm inline-flex items-center gap-2 disabled:opacity-40 ${
              followed
                ? 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                : 'border-white/20 text-white/70 hover:text-white hover:border-white/40'
            }`}
          >
            <Heart size={16} fill={followed ? 'currentColor' : 'none'} />
            {followed ? 'Following' : 'Follow'}
          </button>
        </>
      }
    />
  );
}
