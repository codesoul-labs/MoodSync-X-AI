import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Heart, Moon, Play, Sparkles, Wind } from 'lucide-react';
import { musicApi, MOOD_COLORS, MOOD_EMOJI, type Mood } from '../api/client';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import type { Song } from '../types/music';

interface ResetFlow {
  id: string;
  mood: Mood;
  title: string;
  minutes: number;
  breath: string;
  note: string;
  icon: typeof Wind;
}

const FLOWS: ResetFlow[] = [
  {
    id: 'calm-angry',
    mood: 'ANGRY',
    title: 'Release & Reset',
    minutes: 5,
    breath: 'Inhale 4 · hold 4 · exhale 6 — three rounds',
    note: 'Channel heat into steady motion, then soft landing songs.',
    icon: Flame,
  },
  {
    id: 'lift-sad',
    mood: 'SAD',
    title: 'Gentle Lift',
    minutes: 7,
    breath: 'Inhale 4 · exhale 6 — slow and kind',
    note: 'Start soft, then ease into warmer, brighter tracks.',
    icon: Heart,
  },
  {
    id: 'deep-calm',
    mood: 'RELAXED',
    title: 'Deep Calm',
    minutes: 8,
    breath: 'Box breath: 4-4-4-4 for two minutes',
    note: 'Quiet textures to settle your nervous system.',
    icon: Moon,
  },
  {
    id: 'focus-neutral',
    mood: 'NEUTRAL',
    title: 'Focus Reset',
    minutes: 6,
    breath: 'Three deep breaths, then eyes soft on the horizon',
    note: 'Balanced hits to re-enter your day without overwhelm.',
    icon: Sparkles,
  },
  {
    id: 'bright-happy',
    mood: 'HAPPY',
    title: 'Keep the Glow',
    minutes: 5,
    breath: 'Smile on the exhale — three easy breaths',
    note: 'Ride the good energy with feel-good songs.',
    icon: Wind,
  },
];

export default function MoodResetPage() {
  const { playQueue } = useMusicPlayer();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [activeNote, setActiveNote] = useState('');

  const startFlow = async (flow: ResetFlow) => {
    setLoadingId(flow.id);
    setActiveNote(`${flow.breath} — loading your ${flow.minutes}-minute soundtrack…`);
    try {
      const { data } = await musicApi.get<{ songs?: Song[]; items?: Song[] }>('/api/songs/mood-playlist', {
        params: { mood: flow.mood, limit: 12 },
      });
      const items = data.songs || data.items || [];
      if (items.length) {
        playQueue(items);
        setActiveNote(`${flow.title}: ${flow.breath}`);
      } else {
        setActiveNote('Could not load songs — try Mood Sync instead.');
      }
    } catch {
      setActiveNote('Could not start reset — check your connection.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 min-w-0">
      <header>
        <p className="text-xs uppercase tracking-widest text-violet-300/70">Mood Base</p>
        <h1 className="text-2xl font-bold mt-1">Guided reset</h1>
        <p className="text-sm text-white/50 mt-1">
          Short breath + playlist sessions for when you need a quick emotional reset.
        </p>
      </header>

      {activeNote ? (
        <div className="glass px-4 py-3 text-sm text-violet-100/90 border border-violet-400/20">
          {activeNote}
        </div>
      ) : null}

      <div className="grid sm:grid-cols-2 gap-3">
        {FLOWS.map((flow) => {
          const Icon = flow.icon;
          const color = MOOD_COLORS[flow.mood];
          return (
            <button
              key={flow.id}
              type="button"
              onClick={() => void startFlow(flow)}
              disabled={loadingId === flow.id}
              className="glass p-5 text-left border border-white/10 hover:border-white/25 transition disabled:opacity-60"
              style={{ borderColor: `${color}33` }}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-3xl">{MOOD_EMOJI[flow.mood]}</span>
                <Icon size={18} style={{ color }} />
              </div>
              <h2 className="font-semibold mt-3" style={{ color }}>
                {flow.title}
              </h2>
              <p className="text-xs text-white/45 mt-1">{flow.minutes} min · {flow.mood.toLowerCase()}</p>
              <p className="text-sm text-white/65 mt-2 leading-relaxed">{flow.note}</p>
              <span className="inline-flex items-center gap-1.5 text-xs text-sky-300 mt-3">
                <Play size={12} fill="currentColor" />
                {loadingId === flow.id ? 'Starting…' : 'Start session'}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-center text-sm text-white/40">
        Prefer a live face scan?{' '}
        <Link to="/mood-sync" className="text-sky-300 hover:underline">
          Open Mood Sync
        </Link>
      </p>
    </div>
  );
}
