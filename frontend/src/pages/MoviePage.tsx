import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { musicApi } from '../api/client';
import MusicPlaylistShell from '../components/MusicPlaylistShell';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { Song, SongSearchResult } from '../types/music';

export default function MoviePage() {
  const { name = '' } = useParams();
  const movieName = decodeURIComponent(name);
  const { playRadio } = useMusicPlayer();
  const [items, setItems] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setPage(1);
      try {
        const { data } = await musicApi.get<SongSearchResult>('/api/songs', {
          params: { q: movieName, type: 'movie', per_page: 50, page: 1, language: 'Global' },
        });
        if (!cancelled) {
          setItems(data.items || []);
          setHasMore(Boolean(data.hasMore));
        }
      } catch {
        if (!cancelled) setError('Could not load movie soundtrack');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [movieName]);

  const loadMore = useCallback(async () => {
    const next = page + 1;
    setLoadingMore(true);
    try {
      const { data } = await musicApi.get<SongSearchResult>('/api/songs', {
        params: { q: movieName, type: 'movie', per_page: 50, page: next, language: 'Global' },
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
  }, [movieName, page]);

  return (
    <MusicPlaylistShell
      kind="Album"
      title={movieName}
      subtitle="Full soundtrack · official album art on every track"
      items={items}
      loading={loading}
      error={error}
      heroGradient="from-amber-800/70 via-violet-950/90 to-[#0b0b12]"
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
      actions={
        <button
          type="button"
          disabled={!items.length}
          onClick={() => items[0] && void playRadio(items[0])}
          className="px-4 py-2 rounded-full border border-white/20 text-sm text-white/70 hover:text-white hover:border-white/40 inline-flex items-center gap-2 disabled:opacity-40"
        >
          <Radio size={16} /> Radio
        </button>
      }
    />
  );
}
