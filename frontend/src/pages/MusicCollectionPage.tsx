import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { musicApi } from '../api/client';
import MusicPlaylistShell from '../components/MusicPlaylistShell';
import { useAuth } from '../context/AuthContext';
import type { Song, SongSearchResult } from '../types/music';

interface CollectionData {
  slug: string;
  title: string;
  subtitle: string;
  items: Song[];
  total: number;
  covers?: string[];
  hasMore?: boolean;
  catalogLanguage?: string;
  browseQuery?: string;
}

/** Collections that can stream extra live pages after the first pack. */
const CATALOG_BACKED: Record<string, string> = {
  trending: 'Global',
  charts: 'Global',
  'made-for-you': '', // filled with prefer language at runtime
  'discover-weekly': '',
  'daily-mix-1': '',
  'daily-mix-2': '',
  'daily-mix-3': '',
  'daily-mix-4': '',
  'daily-mix-5': '',
  'daily-mix-6': '',
  'from-followed': '',
};

export default function MusicCollectionPage() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const prefer = user?.preferredLanguage || 'Hindi';
  const [data, setData] = useState<CollectionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setPage(1);
      try {
        const { data: res } = await musicApi.get<CollectionData>(
          `/api/music/collection/${encodeURIComponent(slug)}`,
          { params: { language: prefer } },
        );
        if (!cancelled) {
          setData(res);
          const key = (slug || '').toLowerCase();
          const canPage = key in CATALOG_BACKED || Boolean(res.hasMore);
          setHasMore(canPage && (res.items || []).length >= 20);
        }
      } catch {
        if (!cancelled) {
          setData(null);
          setError('Could not load this collection');
          setHasMore(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, prefer]);

  const loadMore = useCallback(async () => {
    const key = (slug || '').toLowerCase();
    const next = page + 1;
    setLoadingMore(true);
    try {
      let more: Song[] = [];
      let moreFlag = false;
      let subtitle: string | undefined;

      if (key === 'trending' || key === 'charts') {
        const { data: pack } = await musicApi.get<SongSearchResult>('/api/music/catalog/page', {
          params: {
            language: prefer || 'Global',
            page: next,
            per_page: 50,
          },
        });
        more = pack.items || [];
        moreFlag = pack.hasMore !== false && more.length > 0;
        subtitle = pack.subtitle;
      } else {
        const seed =
          key === 'liked'
            ? `best ${prefer} songs`
            : key.startsWith('daily-mix') || key === 'discover-weekly' || key === 'made-for-you'
              ? `top ${prefer} songs`
              : key === 'from-followed'
                ? `${prefer} hits`
                : `popular ${prefer} songs`;
        const { data: pack } = await musicApi.get<SongSearchResult>('/api/music/browse/page', {
          params: { q: seed, page: next, per_page: 50, title: data?.title },
        });
        more = pack.items || [];
        moreFlag = pack.hasMore !== false && more.length > 0;
        subtitle = pack.subtitle;
      }

      setData((prev) => {
        if (!prev) return prev;
        const seen = new Set(prev.items.map((s) => s.saavnId || s.id));
        const merged = [...prev.items];
        for (const song of more) {
          const id = song.saavnId || song.id;
          if (!seen.has(id)) {
            seen.add(id);
            merged.push(song);
          }
        }
        return {
          ...prev,
          items: merged,
          total: merged.length,
          subtitle: subtitle || prev.subtitle,
        };
      });
      setPage(next);
      setHasMore(moreFlag);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [slug, page, prefer, data?.title]);

  return (
    <MusicPlaylistShell
      kind="Playlist"
      title={data?.title || 'Songs'}
      subtitle={data?.subtitle || 'All songs in this section'}
      items={data?.items || []}
      loading={loading}
      error={error}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
    />
  );
}
