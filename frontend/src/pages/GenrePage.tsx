import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { musicApi } from '../api/client';
import MusicPlaylistShell from '../components/MusicPlaylistShell';
import { useAuth } from '../context/AuthContext';
import { GENRE_BY_SLUG } from '../lib/browseCatalog';
import { LANGUAGES, type Song, type SongSearchResult } from '../types/music';

const LANG_BY_SLUG: Record<string, string> = Object.fromEntries(
  LANGUAGES.map((lang) => [lang.toLowerCase(), lang]),
);

export default function GenrePage() {
  const { slug = 'romantic' } = useParams();
  const { user } = useAuth();
  const preferredLanguage = user?.preferredLanguage || 'Hindi';
  const meta = GENRE_BY_SLUG[slug] || {
    slug,
    title: slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    hint: 'Playlist',
    query: `${slug.replace(/-/g, ' ')} songs`,
    group: 'vibes' as const,
    gradient: 'from-violet-800/80 via-purple-950/95 to-[#0b0b12]',
  };

  const languageFromSlug = LANG_BY_SLUG[slug.toLowerCase()] || null;
  const isAllIndian = slug === 'all-indian';
  const isIndustry = slug === 'industry' || slug === 'all-eras';
  const isAllLanguages =
    slug === 'all-languages' || slug === 'new' || slug === 'famous';
  const catalogLanguage = isIndustry
    ? 'Industry'
    : isAllIndian
      ? 'Indian'
      : isAllLanguages
        ? 'Global'
        : languageFromSlug;
  const useDeepCatalog =
    Boolean(catalogLanguage) || isAllLanguages || isAllIndian || isIndustry;

  /** Use seed query as-is — do not prepend preferred language (breaks podcasts / vibes). */
  const browseQuery = useMemo(() => meta.query || `${slug} songs`, [meta.query, slug]);

  const [items, setItems] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [subtitle, setSubtitle] = useState(meta.hint);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setPage(1);
      setHasMore(false);
      try {
        if (useDeepCatalog) {
          const { data } = await musicApi.get<SongSearchResult & { unlimited?: boolean }>(
            '/api/music/catalog/page',
            {
              params: {
                language: catalogLanguage || 'Global',
                page: 1,
                per_page: 50,
              },
            },
          );
          if (!cancelled) {
            setItems(data.items || []);
            setHasMore(data.hasMore !== false);
            setSubtitle(
              data.subtitle ||
                `${data.total || (data.items || []).length} online songs · unlimited · keep loading`,
            );
          }
        } else {
          const { data } = await musicApi.get<SongSearchResult>('/api/music/browse/page', {
            params: {
              q: browseQuery,
              page: 1,
              per_page: 50,
              title: meta.title,
            },
          });
          if (!cancelled) {
            setItems(data.items || []);
            setHasMore(Boolean(data.hasMore) || (data.items || []).length >= 40);
            setSubtitle(
              data.subtitle ||
                (meta.group === 'movies'
                  ? `${meta.hint} · movie songs · live online`
                  : `${meta.hint} · live online · keep loading`),
            );
          }
        }
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    browseQuery,
    preferredLanguage,
    slug,
    useDeepCatalog,
    catalogLanguage,
    meta.hint,
    meta.title,
    meta.group,
  ]);

  const loadMore = useCallback(async () => {
    const next = page + 1;
    setLoadingMore(true);
    try {
      const { data } = useDeepCatalog
        ? await musicApi.get<SongSearchResult>('/api/music/catalog/page', {
            params: {
              language: catalogLanguage || 'Global',
              page: next,
              per_page: 50,
            },
          })
        : await musicApi.get<SongSearchResult>('/api/music/browse/page', {
            params: {
              q: browseQuery,
              page: next,
              per_page: 50,
              title: meta.title,
            },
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
      if (data.subtitle) setSubtitle(data.subtitle);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [useDeepCatalog, catalogLanguage, page, browseQuery, meta.title]);

  return (
    <MusicPlaylistShell
      kind="Playlist"
      title={meta.title}
      subtitle={subtitle}
      items={items}
      loading={loading}
      heroGradient="from-violet-800/80 via-purple-950/90 to-[#0b0b12]"
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
      coverContent={
        <div
          className={`w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded-lg shadow-2xl shadow-black/50 bg-gradient-to-br ${meta.gradient} flex items-center justify-center p-4`}
        >
          <p className="text-2xl sm:text-3xl font-black text-white text-center leading-tight drop-shadow">
            {meta.title}
          </p>
        </div>
      }
    />
  );
}
