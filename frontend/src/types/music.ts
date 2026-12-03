export const LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Punjabi',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Bhojpuri',
  'Haryanvi',
  'Odia',
  'Assamese',
  'Rajasthani',
  'Urdu',
  'Sanskrit',
  'Nepali',
  'Dogri',
  'Chhattisgarhi',
  'Maithili',
  'Santali',
  'Bodo',
  'Konkani',
  'Kashmiri',
  'Sindhi',
  'Manipuri',
  'Tulu',
  'Garhwali',
  'Kumaoni',
  'Sambalpuri',
  'Pahari',
  'Khasi',
  'Kokborok',
  'Ladakhi',
  'Magahi',
  'Spanish',
  'Korean',
  'Arabic',
  'Japanese',
  'French',
  'Portuguese',
  'German',
  'Italian',
  'Turkish',
  'Indonesian',
  'Mandarin',
  'Russian',
  'Thai',
  'Vietnamese',
  'Latin',
] as const;
export type Language = (typeof LANGUAGES)[number];

export type SearchType = 'auto' | 'song' | 'movie' | 'singer' | 'hero' | 'new';

export interface Song {
  id: string;
  songName: string;
  artist: string;
  mood: string;
  language: string;
  album?: string;
  movie?: string;
  audioUrl?: string;
  previewUrl?: string;
  playUrl?: string;
  saavnId?: string;
  imageUrl?: string;
  source?: string;
  durationMs?: number;
  liked?: boolean;
  externalId?: string;
  audioFile?: string;
  offline?: boolean;
}

export type NowPlaying = Song;

export interface SearchSuggestion {
  type: 'song' | 'movie' | 'singer' | 'hero';
  label: string;
  subtitle: string;
  query: string;
  imageUrl?: string;
}

export interface SongSearchResult {
  items: Song[];
  total: number;
  page: number;
  pages: number;
  hasMore?: boolean;
  source?: string;
  searchType?: SearchType;
  title?: string;
  subtitle?: string;
  unlimited?: boolean;
  language?: string;
  counts?: Record<string, number>;
  perPage?: number;
}

export function playableUrl(song: Song): string | undefined {
  if (song.playUrl) return song.playUrl;
  if (song.saavnId) return `/api/music/play/${song.saavnId}`;
  if (song.audioUrl?.startsWith('http')) return song.audioUrl;
  if (song.previewUrl?.startsWith('http')) return song.previewUrl;
  return song.audioUrl;
}
