import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { musicApi } from '../api/client';
import MusicPlaylistShell from '../components/MusicPlaylistShell';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { Song, SongSearchResult } from '../types/music';

function actorHue(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i) * 23) % 360;
  return h;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export default function ActorPage() {
  const { name = '' } = useParams();
  const actorName = decodeURIComponent(name);
  const { playRadio } = useMusicPlayer();
  const [items, setItems] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await musicApi.get<SongSearchResult>('/api/songs', {
          params: { q: actorName, type: 'hero', per_page: 80 },
        });
        if (!cancelled) setItems(data.items || []);
      } catch {
        if (!cancelled) setError('Could not load actor songs');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [actorName]);

  const hue = actorHue(actorName);

  return (
    <MusicPlaylistShell
      kind="Actor"
      title={actorName}
      subtitle="Songs featuring this actor / star"
      items={items}
      loading={loading}
      error={error}
      heroGradient="from-rose-800/75 via-fuchsia-950/90 to-[#0b0b12]"
      coverContent={
        <div
          className="w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 shrink-0 rounded-full shadow-2xl shadow-black/50 flex items-center justify-center text-4xl font-bold text-white"
          style={{
            background: `linear-gradient(145deg, hsl(${hue} 55% 42%), hsl(${(hue + 40) % 360} 60% 22%))`,
          }}
        >
          {initials(actorName)}
        </div>
      }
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
