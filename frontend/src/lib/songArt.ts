/** Upgrade Saavn CDN thumbs to full cover art and harden img loading. */

export function upgradeSongArtUrl(url?: string | null): string {
  if (!url) return '';
  let out = String(url).trim().replace(/^http:\/\//i, 'https://');
  for (const size of ['50x50', '150x150', '250x250'] as const) {
    out = out.split(size).join('500x500');
  }
  return out;
}

export function songArtProps(url?: string | null) {
  const src = upgradeSongArtUrl(url);
  return {
    src,
    referrerPolicy: 'no-referrer' as const,
    loading: 'lazy' as const,
    decoding: 'async' as const,
  };
}
