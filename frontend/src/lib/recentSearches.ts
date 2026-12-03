const KEY = 'moodsync_recent_searches';
const MAX = 12;

export interface RecentSearch {
  query: string;
  type?: string;
  at: number;
}

export function getRecentSearches(): RecentSearch[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentSearch[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function pushRecentSearch(query: string, type?: string) {
  const q = query.trim();
  if (!q) return;
  const next: RecentSearch[] = [
    { query: q, type, at: Date.now() },
    ...getRecentSearches().filter((s) => s.query.toLowerCase() !== q.toLowerCase()),
  ].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function clearRecentSearches() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

export function removeRecentSearch(query: string, at?: number) {
  const next = getRecentSearches().filter((s) =>
    at != null ? !(s.query === query && s.at === at) : s.query.toLowerCase() !== query.toLowerCase(),
  );
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
