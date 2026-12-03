/** Browse tiles for Music Home + genre pages (mirrors backend browse_catalog). */

export type BrowseGroup = 'vibes' | 'festivals' | 'remix' | 'movies' | 'language';

export interface BrowseGenre {
  slug: string;
  title: string;
  hint: string;
  query: string;
  group: BrowseGroup;
  gradient: string;
}

const g = (
  slug: string,
  title: string,
  hint: string,
  query: string,
  group: BrowseGroup,
  gradient: string,
): BrowseGenre => ({ slug, title, hint, query, group, gradient });

/** Short Saavn-friendly seeds — long phrases get mis-parsed as title+artist and return 0. */
export const BROWSE_GENRES: BrowseGenre[] = [
  g('romantic', 'Romantic', 'Love songs', 'romantic songs', 'vibes', 'from-pink-600 to-rose-900'),
  g('sad', 'Sad songs', 'Heartbreak', 'sad songs', 'vibes', 'from-blue-700 to-slate-950'),
  g('party', 'Party', 'Dance hits', 'party songs', 'vibes', 'from-violet-500 to-fuchsia-800'),
  g('chill', 'Chill', 'Calm vibes', 'chill songs', 'vibes', 'from-cyan-600 to-slate-900'),
  g('workout', 'Workout', 'Gym energy', 'workout songs', 'vibes', 'from-orange-500 to-red-800'),
  g('emotional', 'Emotional', 'Deep feels', 'emotional songs', 'vibes', 'from-indigo-600 to-violet-950'),
  g('motivational', 'Motivational', 'Power anthems', 'motivational songs', 'vibes', 'from-amber-500 to-orange-900'),
  g('sleep', 'Sleep / Lofi', 'Night calm', 'lofi songs', 'vibes', 'from-slate-600 to-indigo-950'),
  g('rainy', 'Rainy day', 'Monsoon mood', 'rainy songs', 'vibes', 'from-sky-700 to-slate-950'),
  g('road-trip', 'Road trip', 'Travel beats', 'road trip songs', 'vibes', 'from-teal-600 to-cyan-950'),
  g('devotional', 'Devotional', 'Bhajans', 'bhajan songs', 'vibes', 'from-orange-600 to-amber-950'),
  g('classical', 'Sufi / Classical', 'Soulful', 'sufi songs', 'vibes', 'from-amber-600 to-stone-900'),
  g('ghazal', 'Ghazals', 'Classic poetry', 'ghazal songs', 'vibes', 'from-stone-600 to-neutral-950'),
  g('indie', 'Indie', 'Independent', 'indie songs', 'vibes', 'from-fuchsia-600 to-purple-950'),
  g('retro', 'Retro / 90s', 'Golden era', '90s songs', 'vibes', 'from-yellow-600 to-amber-950'),
  g('2000s', '2000s hits', 'Nostalgia', '2000s hit songs', 'vibes', 'from-rose-600 to-pink-950'),
  g('2010s', '2010s hits', 'Decade bangers', '2010s hit songs', 'vibes', 'from-violet-500 to-indigo-950'),
  g('focus', 'Focus / Study', 'Deep work', 'focus study songs', 'vibes', 'from-slate-500 to-cyan-950'),
  g('folk', 'Folk', 'Traditional', 'folk songs', 'vibes', 'from-amber-700 to-stone-950'),
  g('kids', 'Kids', 'Family friendly', 'kids songs', 'vibes', 'from-sky-400 to-emerald-800'),
  g('friendship', 'Friendship', 'Yaari hits', 'friendship songs', 'vibes', 'from-teal-500 to-blue-900'),
  g('breakup', 'Breakup', 'Heartache', 'breakup songs', 'vibes', 'from-zinc-600 to-rose-950'),
  g('night-drive', 'Night drive', 'Late night', 'night drive songs', 'vibes', 'from-indigo-800 to-black'),

  g('mashup', 'Mashups', 'DJ blends', 'mashup songs', 'remix', 'from-fuchsia-500 to-violet-900'),
  g('remix', 'Remixes', 'Club remix', 'remix songs', 'remix', 'from-purple-500 to-indigo-950'),
  g('dj', 'DJ mixes', 'Party sets', 'dj mix songs', 'remix', 'from-violet-600 to-fuchsia-950'),
  g('lofi-remix', 'Lofi remix', 'Soft edits', 'lofi remix', 'remix', 'from-indigo-500 to-slate-950'),
  g('unplugged', 'Unplugged', 'Acoustic', 'unplugged songs', 'remix', 'from-stone-500 to-neutral-900'),

  g('holi', 'Holi songs', 'Festival of colors', 'holi songs', 'festivals', 'from-pink-500 via-orange-500 to-yellow-600'),
  g('diwali', 'Diwali', 'Festival lights', 'diwali songs', 'festivals', 'from-amber-400 to-orange-800'),
  g('navratri', 'Navratri / Garba', 'Dandiya night', 'garba songs', 'festivals', 'from-rose-500 to-red-900'),
  g('eid', 'Eid', 'Celebration', 'eid songs', 'festivals', 'from-violet-600 to-indigo-950'),
  g('christmas', 'Christmas', 'Holiday cheer', 'christmas songs', 'festivals', 'from-red-600 to-rose-950'),
  g('new-year', 'New Year', 'Countdown', 'new year songs', 'festivals', 'from-violet-500 to-blue-900'),
  g('wedding', 'Wedding', 'Shaadi specials', 'wedding songs', 'festivals', 'from-rose-400 to-pink-800'),
  g('valentine', 'Valentine', 'Love day', 'valentine songs', 'festivals', 'from-red-500 to-rose-900'),
  g('rakhi', 'Raksha Bandhan', 'Sibling love', 'raksha bandhan songs', 'festivals', 'from-yellow-500 to-orange-800'),
  g('independence', 'Patriotic', 'Desh bhakti', 'patriotic songs', 'festivals', 'from-orange-500 via-amber-200/30 to-sky-800'),

  g('horror', 'Horror movie songs', 'Spine-chillers', 'horror songs', 'movies', 'from-zinc-700 to-black'),
  g('action', 'Action movie songs', 'Mass anthems', 'action songs', 'movies', 'from-red-700 to-neutral-950'),
  g('thriller', 'Thriller OSTs', 'Suspense', 'thriller songs', 'movies', 'from-slate-700 to-indigo-950'),
  g('comedy', 'Comedy film songs', 'Fun & quirky', 'comedy songs', 'movies', 'from-yellow-500 to-amber-900'),
  g('item', 'Item songs', 'Chartbusters', 'item songs', 'movies', 'from-fuchsia-600 to-rose-950'),
  g('bollywood', 'Bollywood hits', 'All-time Hindi', 'bollywood songs', 'movies', 'from-amber-500 to-rose-900'),
  g('south', 'South hits', 'Pan-India', 'south indian songs', 'movies', 'from-orange-600 to-red-950'),

  // Every language — full deep catalog via GenrePage
  g('english', 'English songs', 'Global pop · full catalog', 'english pop', 'language', 'from-sky-500 to-blue-950'),
  g('hindi', 'Hindi songs', 'Bollywood · full catalog', 'top hindi songs', 'language', 'from-amber-500 to-rose-800'),
  g('all-indian', 'All Indian songs', '35 state languages · full online', 'all indian songs', 'language', 'from-orange-500 to-rose-900'),
  g('all-languages', 'All global songs', 'Every language · full online', 'all language songs', 'language', 'from-violet-500 to-fuchsia-950'),
  g('industry', 'Full industry · 1931→today', 'No era missed', 'full industry songs', 'language', 'from-stone-500 to-neutral-950'),
  g('famous', 'Famous global hits', 'Chartbusters worldwide', 'famous songs', 'language', 'from-yellow-500 to-rose-900'),
  g('telugu', 'Telugu songs', 'Tollywood · full catalog', 'telugu hit songs', 'language', 'from-fuchsia-500 to-violet-950'),
  g('tamil', 'Tamil songs', 'Kollywood · full catalog', 'tamil hit songs', 'language', 'from-red-600 to-rose-950'),
  g('punjabi', 'Punjabi songs', 'Bhangra · full catalog', 'punjabi hits songs', 'language', 'from-yellow-500 to-orange-800'),
  g('kannada', 'Kannada songs', 'Sandalwood · full catalog', 'kannada hit songs', 'language', 'from-rose-500 to-pink-950'),
  g('malayalam', 'Malayalam songs', 'Mollywood · full catalog', 'malayalam hit songs', 'language', 'from-teal-500 to-cyan-950'),
  g('marathi', 'Marathi songs', 'Regional · full catalog', 'marathi hit songs', 'language', 'from-orange-500 to-red-900'),
  g('bengali', 'Bengali songs', 'East hits · full catalog', 'bengali hit songs', 'language', 'from-lime-600 to-teal-950'),
  g('gujarati', 'Gujarati songs', 'Garba · full catalog', 'gujarati hit songs', 'language', 'from-yellow-400 to-orange-800'),
  g('bhojpuri', 'Bhojpuri songs', 'Folk · full catalog', 'bhojpuri hit songs', 'language', 'from-amber-600 to-stone-900'),
  g('haryanvi', 'Haryanvi songs', 'Desi · full catalog', 'haryanvi hit songs', 'language', 'from-stone-500 to-neutral-900'),
  g('odia', 'Odia songs', 'Odisha · full catalog', 'odia hit songs', 'language', 'from-emerald-500 to-teal-950'),
  g('assamese', 'Assamese songs', 'Assam · full catalog', 'assamese hit songs', 'language', 'from-green-500 to-emerald-950'),
  g('rajasthani', 'Rajasthani songs', 'Rajasthan · full catalog', 'rajasthani hit songs', 'language', 'from-orange-600 to-amber-950'),
  g('urdu', 'Urdu songs', 'Ghazals · full catalog', 'urdu hit songs', 'language', 'from-indigo-500 to-slate-950'),
  g('sanskrit', 'Sanskrit songs', 'Stotras · full catalog', 'sanskrit songs', 'language', 'from-amber-500 to-orange-950'),
  g('nepali', 'Nepali songs', 'Himalayan · full catalog', 'nepali hit songs', 'language', 'from-sky-600 to-indigo-950'),
  g('dogri', 'Dogri songs', 'J&K · full catalog', 'dogri songs', 'language', 'from-cyan-600 to-slate-950'),
  g('chhattisgarhi', 'Chhattisgarhi songs', 'CG · full catalog', 'chhattisgarhi songs', 'language', 'from-lime-600 to-stone-950'),
  g('maithili', 'Maithili songs', 'Bihar · full catalog', 'maithili songs', 'language', 'from-rose-500 to-orange-950'),
  g('santali', 'Santali songs', 'Tribal · full catalog', 'santali songs', 'language', 'from-teal-600 to-neutral-950'),
  g('bodo', 'Bodo songs', 'Assam · full catalog', 'bodo songs', 'language', 'from-emerald-600 to-cyan-950'),
  g('konkani', 'Konkani songs', 'Goa · full catalog', 'konkani songs', 'language', 'from-sky-500 to-teal-950'),
  g('kashmiri', 'Kashmiri songs', 'Kashmir · full catalog', 'kashmiri songs', 'language', 'from-blue-600 to-indigo-950'),
  g('sindhi', 'Sindhi songs', 'Sindhi · full catalog', 'sindhi songs', 'language', 'from-amber-500 to-rose-950'),
  g('manipuri', 'Manipuri songs', 'Manipur · full catalog', 'manipuri songs', 'language', 'from-pink-500 to-violet-950'),
  g('tulu', 'Tulu songs', 'Coastal KA · full catalog', 'tulu songs', 'language', 'from-cyan-500 to-blue-950'),
  g('garhwali', 'Garhwali songs', 'Uttarakhand · full catalog', 'garhwali songs', 'language', 'from-green-600 to-stone-950'),
  g('kumaoni', 'Kumaoni songs', 'Uttarakhand · full catalog', 'kumaoni songs', 'language', 'from-lime-500 to-emerald-950'),
  g('sambalpuri', 'Sambalpuri songs', 'Western Odisha · full catalog', 'sambalpuri songs', 'language', 'from-yellow-600 to-orange-950'),
  g('pahari', 'Pahari songs', 'Hills · full catalog', 'pahari songs', 'language', 'from-sky-600 to-slate-950'),
  g('khasi', 'Khasi songs', 'Meghalaya · full catalog', 'khasi songs', 'language', 'from-teal-500 to-green-950'),
  g('kokborok', 'Kokborok songs', 'Tripura · full catalog', 'kokborok songs', 'language', 'from-emerald-500 to-teal-950'),
  g('ladakhi', 'Ladakhi songs', 'Ladakh · full catalog', 'ladakhi songs', 'language', 'from-cyan-400 to-indigo-950'),
  g('magahi', 'Magahi songs', 'Bihar · full catalog', 'magahi songs', 'language', 'from-orange-500 to-stone-950'),
  g('spanish', 'Spanish songs', 'Latin · full catalog', 'spanish latin hit songs', 'language', 'from-red-500 to-orange-900'),
  g('korean', 'Korean songs', 'K-pop · full catalog', 'korean kpop hit songs', 'language', 'from-pink-500 to-violet-950'),
  g('arabic', 'Arabic songs', 'Middle East · full catalog', 'arabic hit songs', 'language', 'from-emerald-600 to-teal-950'),
  g('japanese', 'Japanese songs', 'J-pop · full catalog', 'japanese jpop hit songs', 'language', 'from-rose-500 to-red-950'),
  g('french', 'French songs', 'Chanson · full catalog', 'french hit songs', 'language', 'from-blue-500 to-indigo-950'),
  g('portuguese', 'Portuguese songs', 'Brazilian · full catalog', 'portuguese brazilian hit songs', 'language', 'from-green-500 to-yellow-800'),
  g('german', 'German songs', 'Germany · full catalog', 'german songs', 'language', 'from-yellow-500 to-black'),
  g('italian', 'Italian songs', 'Italy · full catalog', 'italian songs', 'language', 'from-green-500 to-red-800'),
  g('turkish', 'Turkish songs', 'Turkey · full catalog', 'turkish songs', 'language', 'from-red-600 to-rose-950'),
  g('indonesian', 'Indonesian songs', 'Indonesia · full catalog', 'indonesian songs', 'language', 'from-red-500 to-white/20'),
  g('mandarin', 'Mandarin songs', 'China · full catalog', 'mandarin songs', 'language', 'from-red-600 to-amber-950'),
  g('russian', 'Russian songs', 'Russia · full catalog', 'russian songs', 'language', 'from-blue-700 to-sky-950'),
  g('thai', 'Thai songs', 'Thailand · full catalog', 'thai songs', 'language', 'from-sky-400 to-blue-900'),
  g('vietnamese', 'Vietnamese songs', 'Vietnam · full catalog', 'vietnamese songs', 'language', 'from-red-500 to-yellow-700'),
  g('latin', 'Latin songs', 'Latin hits · full catalog', 'latin songs', 'language', 'from-orange-500 to-rose-900'),
  g('new', 'New releases', 'Fresh worldwide', 'latest songs', 'language', 'from-fuchsia-500 to-purple-950'),
];

export const GENRE_BY_SLUG: Record<string, BrowseGenre> = Object.fromEntries(
  BROWSE_GENRES.map((x) => [x.slug, x]),
);

export function genresInGroup(group: BrowseGroup) {
  return BROWSE_GENRES.filter((x) => x.group === group);
}

/** Spotify Search “Browse all” — every category tile shown on empty Search */
export type SearchBrowseCard = {
  slug: string;
  title: string;
  hint?: string;
  gradient: string;
  href: string;
};

const collection = (slug: string, title: string, gradient: string, hint?: string): SearchBrowseCard => ({
  slug,
  title,
  hint,
  gradient,
  href: `/music/collection/${slug}`,
});

const genre = (g: BrowseGenre): SearchBrowseCard => ({
  slug: g.slug,
  title: g.title,
  hint: g.hint,
  gradient: g.gradient,
  href: `/music/genre/${g.slug}`,
});

/** Compact Search browse — music only */
export const SEARCH_BROWSE_ALL: SearchBrowseCard[] = [
  collection('liked', 'Liked Songs', 'from-indigo-500 to-violet-950', 'Your likes'),
  collection('trending', 'New releases', 'from-fuchsia-500 to-rose-950', 'Fresh drops'),
  collection('charts', 'Charts', 'from-emerald-500 to-teal-950', 'Top hits'),
  collection('made-for-you', 'Made for you', 'from-violet-500 to-indigo-950', 'Personalized'),
  ...BROWSE_GENRES.filter((g) =>
    [
      'romantic',
      'sad',
      'party',
      'workout',
      'holi',
      'bollywood',
      'hindi',
      'english',
      'tamil',
      'telugu',
      'punjabi',
      'korean',
      'all-indian',
      'all-languages',
    ].includes(g.slug),
  ).map(genre),
];

export const LANG_LOOK: Record<string, { gradient: string; label: string }> = {
  Hindi: { gradient: 'from-amber-500 via-orange-600 to-rose-700', label: 'हिंदी' },
  English: { gradient: 'from-sky-500 via-blue-600 to-indigo-800', label: 'EN' },
  Tamil: { gradient: 'from-red-500 via-rose-600 to-pink-800', label: 'தமிழ்' },
  Telugu: { gradient: 'from-fuchsia-500 via-violet-600 to-purple-900', label: 'తెలుగు' },
  Punjabi: { gradient: 'from-yellow-400 via-amber-500 to-orange-700', label: 'ਪੰਜਾਬੀ' },
  Kannada: { gradient: 'from-rose-400 via-pink-600 to-rose-900', label: 'ಕನ್ನಡ' },
  Malayalam: { gradient: 'from-teal-400 via-cyan-600 to-slate-900', label: 'മലയാളം' },
  Marathi: { gradient: 'from-orange-400 via-red-500 to-rose-800', label: 'मराठी' },
  Bengali: { gradient: 'from-lime-500 via-emerald-600 to-teal-900', label: 'বাংলা' },
  Gujarati: { gradient: 'from-yellow-300 via-orange-500 to-amber-800', label: 'ગુજરાતી' },
  Bhojpuri: { gradient: 'from-amber-600 via-orange-700 to-stone-900', label: 'BH' },
  Haryanvi: { gradient: 'from-stone-500 via-neutral-700 to-zinc-900', label: 'HR' },
  Odia: { gradient: 'from-emerald-500 via-teal-600 to-cyan-900', label: 'ଓଡ଼ିଆ' },
  Assamese: { gradient: 'from-green-500 via-emerald-600 to-teal-900', label: 'অসমীয়া' },
  Rajasthani: { gradient: 'from-orange-500 via-amber-600 to-red-900', label: 'RJ' },
  Urdu: { gradient: 'from-indigo-500 via-violet-700 to-slate-900', label: 'اردو' },
  Sanskrit: { gradient: 'from-amber-400 via-orange-600 to-rose-900', label: 'संस्कृत' },
  Nepali: { gradient: 'from-sky-500 via-blue-700 to-indigo-900', label: 'नेपाली' },
  Korean: { gradient: 'from-pink-500 via-fuchsia-600 to-violet-900', label: 'KR' },
  Spanish: { gradient: 'from-red-500 via-orange-600 to-amber-800', label: 'ES' },
  Japanese: { gradient: 'from-rose-500 via-red-600 to-neutral-900', label: 'JP' },
  Arabic: { gradient: 'from-emerald-500 via-teal-700 to-slate-900', label: 'AR' },
  French: { gradient: 'from-blue-500 via-indigo-600 to-violet-900', label: 'FR' },
};

export const MOVIE_LOOK: Record<string, string> = {
  Animal: 'from-red-700 to-neutral-950',
  Pathaan: 'from-orange-600 to-red-950',
  Jawan: 'from-amber-500 to-stone-900',
  'Tiger 3': 'from-orange-700 to-neutral-950',
  'Gadar 2': 'from-amber-600 to-red-950',
  'Kabir Singh': 'from-rose-700 to-neutral-950',
  'Aashiqui 2': 'from-pink-600 to-violet-950',
  'Yeh Jawaani Hai Deewani': 'from-sky-500 to-indigo-900',
  Rockstar: 'from-stone-600 to-neutral-950',
  'Ae Dil Hai Mushkil': 'from-blue-600 to-indigo-950',
  Tamasha: 'from-amber-500 to-rose-900',
  Brahmastra: 'from-orange-500 to-red-900',
  'Stree 2': 'from-violet-700 to-zinc-950',
  'Bhool Bhulaiyaa 2': 'from-fuchsia-700 to-purple-950',
  'Bhool Bhulaiyaa 3': 'from-purple-700 to-zinc-950',
  Tumbbad: 'from-amber-800 to-neutral-950',
  RRR: 'from-rose-600 to-orange-950',
  Pushpa: 'from-fuchsia-600 to-violet-950',
  'Pushpa 2': 'from-rose-600 to-red-950',
  Salaar: 'from-zinc-600 to-neutral-950',
  'Kalki 2898 AD': 'from-cyan-600 to-indigo-950',
  Baahubali: 'from-amber-600 to-orange-950',
  KGF: 'from-yellow-600 to-neutral-950',
  'KGF Chapter 2': 'from-yellow-500 to-stone-950',
  Kantara: 'from-violet-700 to-indigo-950',
  Vikram: 'from-red-700 to-zinc-950',
  Leo: 'from-orange-600 to-neutral-950',
  Jailer: 'from-amber-600 to-stone-950',
  Master: 'from-sky-600 to-slate-950',
  'Ponniyin Selvan': 'from-rose-500 to-amber-900',
};
