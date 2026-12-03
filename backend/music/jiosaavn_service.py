import html
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

import requests
# Import sync paths only — `import jiosaavn` pulls aiohttp and can hang on startup.
from jiosaavn.client import JioSaavnClient
from jiosaavn.utils import get_direct_url

_client = None
_playback_cache: dict[str, tuple[float, dict]] = {}
PLAYBACK_CACHE_TTL = 900
_search_cache: dict[str, tuple[float, object]] = {}
SEARCH_CACHE_TTL = 600
RAW_SEARCH_TIMEOUT = 10
SEARCH_POOL = ThreadPoolExecutor(max_workers=12)


def _search_cache_get(key: str):
    entry = _search_cache.get(key)
    if not entry:
        return None, False
    fresh = entry[0] > time.time()
    return entry[1], fresh


def _search_cache_set(key: str, value, ttl: int = SEARCH_CACHE_TTL):
    _search_cache[key] = (time.time() + ttl, value)


def _search_cache_get_stale(key: str):
    entry = _search_cache.get(key)
    return entry[1] if entry else None


def _instant_browse_songs(language=None, limit=12):
    """Zero-network browse seed — only songs in the selected language."""
    lang = language or "Hindi"
    items = []
    seen = set()
    for sup in KNOWN_SONG_SUPPLEMENTS:
        sup_lang = (sup.get("language") or lang).strip()
        if language and sup_lang.lower() != lang.lower():
            continue
        item = _supplement_search_item(sup)
        item["language"] = sup_lang
        if item["id"] not in seen:
            items.append(item)
            seen.add(item["id"])
        if len(items) >= limit:
            return items[:limit]
    return items[:limit]


def warm_music_cache():
    """Warm full online catalogs for every supported language."""
    for lang in list(LANGUAGE_TERMS.keys()):
        try:
            get_new_releases(language=lang, limit=60)
        except Exception:
            pass
    try:
        get_all_languages_catalog(per_language=40, total_limit=280)
    except Exception:
        pass
    for artist, lang in (
        ("Arijit Singh", "Hindi"),
        ("Jubin Nautiyal", "Hindi"),
        ("Shreya Ghoshal", "Hindi"),
        ("Sid Sriram", "Kannada"),
        ("Anirudh Ravichander", "Tamil"),
        ("Diljit Dosanjh", "Punjabi"),
        ("Taylor Swift", "English"),
    ):
        try:
            get_artist_songs(artist, language=lang, limit=60)
        except Exception:
            pass


def get_all_languages_catalog(per_language: int = 80, total_limit: int = 500) -> dict:
    """
    Live online catalog across every MoodSync language.
    Streams from JioSaavn dynamically — not a static offline dump.
    """
    per_language = min(max(per_language, 20), 200)
    total_limit = min(max(total_limit, 40), 800)
    cache_key = f"all-langs:v1:{per_language}:{total_limit}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        return dict(cached)

    languages = list(LANGUAGE_TERMS.keys())
    by_language: dict[str, list] = {lang: [] for lang in languages}
    merged: list = []
    seen_ids: set = set()

    def _pull(lang: str):
        try:
            return lang, get_new_releases(language=lang, limit=per_language) or []
        except Exception:
            return lang, []

    # Dedicated pool — never nest on SEARCH_POOL (get_new_releases already uses it)
    with ThreadPoolExecutor(max_workers=4) as lang_pool:
        futures = [lang_pool.submit(_pull, lang) for lang in languages]
        for future in as_completed(futures):
            try:
                lang, items = future.result(timeout=90)
            except Exception:
                continue
            lang_items = []
            for item in items:
                sid = item.get("id") or item.get("saavnId")
                stamped = dict(item)
                stamped["language"] = stamped.get("language") or lang
                lang_items.append(stamped)
                if sid and sid not in seen_ids:
                    seen_ids.add(sid)
                    merged.append(stamped)
            by_language[lang] = lang_items[:per_language]

    # Prefer a balanced mix across languages, then fill remaining slots
    balanced = []
    seen_bal = set()
    max_rounds = per_language
    for i in range(max_rounds):
        for lang in languages:
            rows = by_language.get(lang) or []
            if i >= len(rows):
                continue
            item = rows[i]
            sid = item.get("id") or item.get("saavnId")
            if sid and sid in seen_bal:
                continue
            if sid:
                seen_bal.add(sid)
            balanced.append(item)
            if len(balanced) >= total_limit:
                break
        if len(balanced) >= total_limit:
            break

    if len(balanced) < min(total_limit, len(merged)):
        for item in merged:
            sid = item.get("id") or item.get("saavnId")
            if sid and sid in seen_bal:
                continue
            if sid:
                seen_bal.add(sid)
            balanced.append(item)
            if len(balanced) >= total_limit:
                break

    counts = {lang: len(by_language.get(lang) or []) for lang in languages}
    result = {
        "items": balanced[:total_limit],
        "byLanguage": {lang: (by_language.get(lang) or [])[:per_language] for lang in languages},
        "counts": counts,
        "total": len(balanced[:total_limit]),
        "languages": languages,
        "title": "All language songs · online",
        "subtitle": f"{sum(counts.values())} live tracks across {len(languages)} languages",
        "source": "saavn",
    }
    _search_cache_set(cache_key, result, ttl=max(SEARCH_CACHE_TTL, 900))
    return result


# Soft ceiling for live pools (keeps memory sane). Load-more grows until this.
DEEP_POOL_HARD_MAX = 5000
WORLD_POOL_HARD_MAX = 12000

# Official JioSaavn web API — real pagination (plugin search only returns ~10 and ignores page)
SAAVN_NATIVE_API = "https://www.jiosaavn.com/api.php"
_NATIVE_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    "Accept": "application/json",
}


def _native_primary_artists(song: dict) -> str:
    mi = song.get("more_info") or {}
    arts = (mi.get("artistMap") or {}).get("primary_artists") or []
    names = [_clean(a.get("name")) for a in arts if a.get("name")]
    if names:
        return ", ".join(names)
    sub = html.unescape(song.get("subtitle") or "")
    if " - " in sub:
        return _clean(sub.split(" - ", 1)[0])
    return _clean(sub)


_COMPILATION_COVER_MARKERS = (
    "classic-hits",
    "classic hits",
    "bollywood-hits",
    "bollywood hits",
    "evergreen",
    "various artists",
    "best-of",
    "best of",
    "greatest-hits",
    "greatest hits",
    "golden-hits",
    "golden hits",
    "super-hit",
    "super hit",
    "superhit",
    "old-is-gold",
    "old is gold",
    "collection",
    "radio-hits",
    "radio hits",
    "all-time-hit",
    "all time hit",
    "waala-pyaar",
    "romantic-songs",
    "love-songs-",
    "hits-hindi-",
    "hits-tamil-",
    "hits-telugu-",
    "hits-punjabi-",
    "instrumental-hits",
    "bollywood-classic",
    "90s-love",
    "90s love",
    "voice of 90",
    "remembering ",
)

_IMAGE_RESOLVE_CACHE: dict = {}
_OFFICIAL_META_CACHE: dict = {}


def _upgrade_image_url(url: str) -> str:
    """Force https + highest-res Saavn CDN artwork."""
    if not url:
        return ""
    out = str(url).strip().replace("http://", "https://")
    for size in ("50x50", "150x150", "250x250"):
        out = out.replace(size, "500x500")
    return out


def _is_generic_compilation_cover(album: str = "", image_url: str = "", title: str = "") -> bool:
    """True when art is a shared hits/compilation cover, not the song's own poster."""
    blob = f"{album or ''} {image_url or ''} {title or ''}".lower()
    if not blob.strip():
        return True
    return any(marker in blob for marker in _COMPILATION_COVER_MARKERS)


def _clean_title_for_image_lookup(title: str) -> tuple[str, str]:
    """Return (clean_title, movie_name) from titles like Name (From \"Movie\")."""
    raw = html.unescape(title or "").strip()
    movie = ""
    m = re.search(r'from\s+[\"\'“](.+?)[\"\'”]', raw, flags=re.I)
    if m:
        movie = _clean(m.group(1))
    clean = re.sub(r"\s*\(from\s+[\"\'“].*?[\"\'”]\)\s*", " ", raw, flags=re.I)
    clean = re.sub(r"\s*\(from\s+.*?\)\s*", " ", clean, flags=re.I)
    clean = re.sub(r"\s+", " ", clean).strip(" -|")
    return _clean(clean) or _clean(raw), movie


def _titles_match_same_song(a: str, b: str) -> bool:
    """Strict same-song check — blocks wrong art / wrong playback swaps."""
    na = _normalize_title(re.sub(r"\s*\(from.*", "", a or "", flags=re.I))
    nb = _normalize_title(re.sub(r"\s*\(from.*", "", b or "", flags=re.I))
    if not na or not nb:
        return False
    if na == nb:
        return True
    # Allow only tiny suffix differences (e.g. remix tags already stripped)
    shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
    return len(shorter) >= 6 and longer.startswith(shorter) and len(longer) - len(shorter) <= 4


def _lookup_canonical_release(title: str, artist: str = "", album: str = ""):
    """
    Find the original movie/album release for this exact song.
    Returns a full song dict so image + saavnId + playUrl stay one identity.
    """
    clean, movie = _clean_title_for_image_lookup(title)
    if not clean:
        return None
    cache_key = f"canon:v2:{clean.lower()}|{(movie or '').lower()}|{(artist or '').lower()[:40]}"
    cached = _IMAGE_RESOLVE_CACHE.get(cache_key)
    if isinstance(cached, dict):
        return dict(cached)
    if cached == "":
        return None

    queries = []
    if movie:
        queries.append(f"{clean} {movie}")
        queries.append(f"{clean} from {movie}")
    queries.append(clean)
    if artist:
        queries.append(f"{clean} {artist.split(',')[0].strip()}")

    best = None
    best_score = -1
    for q in queries:
        songs, _ = native_saavn_search(q, page=1, limit=15, resolve_images=False)
        for song in songs:
            name = song.get("songName") or ""
            if not _titles_match_same_song(clean, name):
                continue
            alb = song.get("album") or ""
            img = _upgrade_image_url(song.get("imageUrl") or "")
            if not img or _is_generic_compilation_cover(alb, img, name):
                continue
            if not song.get("saavnId"):
                continue
            # If title names a movie, only accept that movie's album art
            if movie:
                alb_l = alb.lower()
                name_l = name.lower()
                if movie.lower() not in alb_l and movie.lower() not in name_l:
                    continue
            score = 10
            if movie and movie.lower() in alb.lower():
                score += 50
            if movie and movie.lower() in name.lower():
                score += 20
            if artist:
                a0 = artist.split(",")[0].strip().lower()
                if a0 and a0 in (song.get("artist") or "").lower():
                    score += 15
            if movie and _normalize_title(alb) == _normalize_title(movie):
                score += 30
            if score > best_score:
                best_score = score
                best = dict(song)
                best["imageUrl"] = img
        # With a known movie we need a strong album match; otherwise any clean original
        if movie and best_score >= 60:
            break
        if not movie and best_score >= 25:
            break

    if best and ((movie and best_score >= 60) or (not movie and best_score >= 10)):
        _IMAGE_RESOLVE_CACHE[cache_key] = best
        return dict(best)
    _IMAGE_RESOLVE_CACHE[cache_key] = ""
    return None


def _fetch_official_song_meta(saavn_ids: list) -> dict:
    """
    Official album art for exact song ids via song.getDetails.
    Guarantees cover belongs to that song id (not a guessed search hit).
    """
    ids = []
    for sid in saavn_ids or []:
        sid = (sid or "").strip()
        if not sid:
            continue
        if sid in _OFFICIAL_META_CACHE:
            continue
        ids.append(sid)
    # Chunked batch fetch
    for i in range(0, len(ids), 20):
        chunk = ids[i : i + 20]
        try:
            resp = requests.get(
                SAAVN_NATIVE_API,
                params={
                    "__call": "song.getDetails",
                    "pids": ",".join(chunk),
                    "api_version": 4,
                    "_format": "json",
                    "_marker": 0,
                    "ctx": "web6dot0",
                },
                headers=_NATIVE_HEADERS,
                timeout=12,
            )
            resp.raise_for_status()
            data = resp.json() if resp.content else {}
        except Exception:
            continue
        if not isinstance(data, dict):
            continue
        for sid, row in data.items():
            if not isinstance(row, dict):
                continue
            mi = row.get("more_info") or {}
            album = _clean(html.unescape(mi.get("album") or ""))
            title = _clean(html.unescape(row.get("title") or ""))
            image = _upgrade_image_url(row.get("image") or "")
            _OFFICIAL_META_CACHE[sid] = {
                "songName": title,
                "album": album,
                "movie": _movie_from_album(album) or _clean_title_for_image_lookup(title)[1],
                "imageUrl": image,
                "artist": _native_primary_artists(row) if row else "",
                "saavnId": sid,
            }

    out = {}
    for sid in saavn_ids or []:
        sid = (sid or "").strip()
        if sid and sid in _OFFICIAL_META_CACHE:
            out[sid] = dict(_OFFICIAL_META_CACHE[sid])
    return out


def _apply_official_art(item: dict, official: dict = None) -> dict:
    """Force album photo from the song's own id details."""
    out = dict(item or {})
    sid = out.get("saavnId")
    meta = official or (_OFFICIAL_META_CACHE.get(sid) if sid else None)
    if not meta:
        out["imageUrl"] = _upgrade_image_url(out.get("imageUrl") or "")
        return out
    # Only trust official art when title still matches this row
    if out.get("songName") and meta.get("songName"):
        if not _titles_match_same_song(out.get("songName") or "", meta.get("songName") or ""):
            out["imageUrl"] = _upgrade_image_url(out.get("imageUrl") or "")
            return out
    if meta.get("imageUrl"):
        out["imageUrl"] = _upgrade_image_url(meta["imageUrl"])
    if meta.get("album"):
        out["album"] = meta["album"]
    if meta.get("movie"):
        out["movie"] = meta["movie"]
    if sid:
        out["id"] = f"saavn-{sid}"
        out["playUrl"] = f"/api/music/play/{sid}"
    return out


def _canonicalize_song(item: dict) -> dict:
    """
    One song = one identity: title, cover, album, and play id must match.
    Rewrites compilation rows onto the original release when found.
    """
    out = dict(item or {})
    img = _upgrade_image_url(out.get("imageUrl") or "")
    out["imageUrl"] = img
    album = out.get("album") or ""
    title = out.get("songName") or ""
    needs_canon = (not img) or _is_generic_compilation_cover(album, img, title)

    # Also re-canonize when title carries (From "Movie") but album is a hits pack
    _, movie_hint = _clean_title_for_image_lookup(title)
    if movie_hint and album and movie_hint.lower() not in album.lower():
        needs_canon = True
    if album and any(x in album.lower() for x in ("hit", "classic", "evergreen", "collection", "best of")):
        needs_canon = True

    if needs_canon:
        canon = _lookup_canonical_release(
            title,
            artist=out.get("artist") or "",
            album=album,
        )
        if canon:
            sid = canon.get("saavnId") or out.get("saavnId")
            out["songName"] = canon.get("songName") or out.get("songName")
            out["artist"] = canon.get("artist") or out.get("artist")
            out["album"] = canon.get("album") or out.get("album")
            out["movie"] = canon.get("movie") or out.get("movie") or movie_hint
            out["imageUrl"] = _upgrade_image_url(canon.get("imageUrl") or img)
            out["language"] = out.get("language") or canon.get("language")
            if sid:
                out["saavnId"] = sid
                out["id"] = f"saavn-{sid}"
                out["playUrl"] = f"/api/music/play/{sid}"
            out.pop("audioUrl", None)
            out.pop("previewUrl", None)

    sid = out.get("saavnId")
    if sid:
        out["id"] = f"saavn-{sid}"
        out["playUrl"] = f"/api/music/play/{sid}"
    return out


def _ensure_song_images(items: list, limit: int = None) -> list:
    """
    Make every row use THAT song's own album photo:
    1) rebind compilations to original release
    2) overwrite cover from official song.getDetails for the final id
    """
    if not items:
        return []
    rows = list(items[:limit] if limit else items)

    fixed = [None] * len(rows)
    with ThreadPoolExecutor(max_workers=min(8, max(1, len(rows)))) as pool:
        futures = {pool.submit(_canonicalize_song, row): idx for idx, row in enumerate(rows)}
        for future in as_completed(futures):
            idx = futures[future]
            try:
                fixed[idx] = future.result()
            except Exception:
                row = dict(rows[idx])
                row["imageUrl"] = _upgrade_image_url(row.get("imageUrl") or "")
                fixed[idx] = row

    # Official art for final ids — this is the source of truth for album photos
    final_ids = [x.get("saavnId") for x in fixed if x and x.get("saavnId")]
    official = _fetch_official_song_meta(final_ids)
    stamped = []
    seen = set()
    for item in fixed:
        if not item:
            continue
        sid = item.get("saavnId")
        item = _apply_official_art(item, official.get(sid) if sid else None)
        key = sid or item.get("id")
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        stamped.append(item)
    return stamped


def _format_native_song(song: dict, language_fallback: str = None) -> dict:
    sid = song.get("id")
    mi = song.get("more_info") or {}
    title = _clean(html.unescape(song.get("title") or ""))
    album = _clean(html.unescape(mi.get("album") or ""))
    image = _upgrade_image_url(song.get("image") or "")
    raw_lang = (song.get("language") or "").strip()
    lang = language_fallback or "Global"
    if raw_lang:
        hit = next((k for k in LANGUAGE_TERMS if k.lower() == raw_lang.lower()), None)
        lang = hit or raw_lang.title()
    try:
        duration_ms = int(float(mi.get("duration") or 0) * 1000)
    except Exception:
        duration_ms = 0
    movie = _movie_from_album(album)
    if not movie:
        _, from_title = _clean_title_for_image_lookup(title)
        movie = from_title
    return {
        "id": f"saavn-{sid}",
        "songName": title,
        "artist": _native_primary_artists(song),
        "album": album,
        "movie": movie,
        "mood": "NEUTRAL",
        "language": lang,
        "imageUrl": image,
        "source": "saavn",
        "durationMs": duration_ms,
        "saavnId": sid,
        "albumUrl": mi.get("album_url"),
        "playUrl": f"/api/music/play/{sid}",
    }


def native_saavn_search(
    query: str, page: int = 1, limit: int = 50, resolve_images: bool = False
) -> tuple[list, int]:
    """Paginated live search against JioSaavn (e.g. hindi songs → 100k+ totals)."""
    q = (query or "").strip()
    if not q:
        return [], 0
    page = max(1, int(page or 1))
    limit = min(max(int(limit or 50), 10), 50)
    cache_key = f"native:v2:{page}:{limit}:{q.lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        items, total = cached
        items = list(items)
        if resolve_images:
            items = _ensure_song_images(items)
        return items, int(total)
    try:
        resp = requests.get(
            SAAVN_NATIVE_API,
            params={
                "__call": "search.getResults",
                "p": page,
                "q": q,
                "n": limit,
                "_format": "json",
                "_marker": 0,
                "api_version": 4,
                "ctx": "web6dot0",
            },
            headers=_NATIVE_HEADERS,
            timeout=14,
        )
        resp.raise_for_status()
        data = resp.json() if resp.content else {}
        results = data.get("results") or []
        total = int(data.get("total") or 0)
        songs = []
        for row in results:
            if not isinstance(row, dict):
                continue
            if (row.get("type") or "song") not in ("song", ""):
                continue
            if not row.get("id"):
                continue
            songs.append(_format_native_song(row))
        _search_cache_set(cache_key, (songs, total), ttl=max(SEARCH_CACHE_TTL, 900))
        if resolve_images:
            songs = _ensure_song_images(songs)
        return songs, total
    except Exception:
        stale = _search_cache_get_stale(cache_key)
        if stale:
            items, total = stale
            items = list(items)
            if resolve_images:
                items = _ensure_song_images(items)
            return items, int(total)
        return [], 0


def _native_pool_tracks(query: str, limit: int = 50) -> list:
    """Track-shaped candidates from JioSaavn's own paginated search.

    The plugin search returns only ~10 rows per query; the native API pages
    through thousands (e.g. "Dilbar" → 6000+), so every original recording
    is at least a candidate for ranking. Results come back in JioSaavn's
    own popularity order.
    """
    q = (query or "").strip()
    if not q:
        return []
    cache_key = f"nativepool:v1:{limit}:{q.lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        return list(cached)
    try:
        from jiosaavn.models.track import Track as _PluginTrack
    except Exception:
        return []
    try:
        resp = requests.get(
            SAAVN_NATIVE_API,
            params={
                "__call": "search.getResults",
                "p": 1,
                "q": q,
                "n": min(max(int(limit or 50), 10), 50),
                "_format": "json",
                "_marker": 0,
                "api_version": 4,
                "ctx": "web6dot0",
            },
            headers=_NATIVE_HEADERS,
            timeout=10,
        )
        resp.raise_for_status()
        data = resp.json() if resp.content else {}
    except Exception:
        stale = _search_cache_get_stale(cache_key)
        return list(stale) if stale is not None else []
    tracks = []
    for row in data.get("results") or []:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        if (row.get("type") or "song") not in ("song", ""):
            continue
        mi = row.get("more_info") or {}
        try:
            duration_ms = int(float(mi.get("duration") or 0) * 1000)
        except Exception:
            duration_ms = 0
        tracks.append(
            _PluginTrack.from_dict(
                {
                    "identifier": row.get("id"),
                    "title": row.get("title") or "",
                    "length": duration_ms,
                    "uri": row.get("perma_url") or "",
                    "artworkUrl": row.get("image") or "",
                    "author": _native_primary_artists(row),
                    "albumName": html.unescape(mi.get("album") or ""),
                    "albumUrl": mi.get("album_url") or "",
                    "artistUrl": "",
                    "artistArtworkUrl": "",
                    "encryptedMediaUrl": mi.get("encrypted_media_url") or "",
                    "previewUrl": "",
                }
            )
        )
    _search_cache_set(cache_key, tracks, ttl=max(SEARCH_CACHE_TTL, 900))
    return tracks


def _catalog_query_for_language(language: str) -> str:
    """Primary paginated query — biggest live catalog for that language."""
    lang = (language or "").strip()
    # English: "english pop" is the deep global-English shelf on Saavn
    overrides = {
        "english": "english pop",
        "korean": "korean songs",
        "spanish": "spanish songs",
        "portuguese": "portuguese songs",
        "mandarin": "mandarin songs",
        "urdu": "urdu songs",
        "odia": "odia songs",
        "sanskrit": "sanskrit songs",
        # Avoid polluted mega-queries that match unrelated tracks
        "thai": "thai pop songs",
        "russian": "russian pop songs",
        "vietnamese": "vietnamese pop songs",
        "german": "german pop songs",
        "italian": "italian pop songs",
        "turkish": "turkish pop songs",
        "indonesian": "indonesian pop songs",
    }
    key = lang.lower()
    if key in overrides:
        return overrides[key]
    term = LANGUAGE_TERMS.get(lang, lang.lower()) or "songs"
    head = term.split()[0]
    return f"{head} songs"


def _famous_queries_for_language(language: str) -> list[str]:
    """Famous / chart / artist seeds so page 1 isn't only obscure deep-catalog rows."""
    lang = (language or "").strip()
    term = LANGUAGE_TERMS.get(lang, lang.lower() if lang else "songs")
    head = (term or "songs").split()[0]
    base = [
        f"top {head} songs",
        f"best {head} songs",
        f"trending {head} hits",
        f"popular {head} hits",
        f"superhit {head} songs",
    ]
    extra = {
        "English": [
            "english pop",
            "pop songs",
            "top english hits",
            "taylor swift",
            "ed sheeran",
            "the weeknd",
            "billie eilish",
            "ariana grande",
            "dua lipa",
            "justin bieber",
            "shape of you",
            "blinding lights",
            "heat waves",
        ],
        "Hindi": [
            "top hindi songs",
            "arijit singh",
            "shreya ghoshal",
            "kesariya",
            "tum hi ho",
            "bollywood hits",
        ],
        "Tamil": [
            "tamil hit songs",
            "anirudh ravichander",
            "sid sriram",
            "ilayaraja",
            "a r rahman tamil",
            "kollywood hits",
        ],
        "Telugu": [
            "telugu hit songs",
            "dsp songs",
            "sid sriram",
            "thaman songs",
            "tollywood hits",
            "anirudh telugu",
        ],
        "Punjabi": [
            "punjabi hits",
            "diljit dosanjh",
            "ap dhillon",
            "sidhu moose wala",
            "karan aujla",
            "shubh",
        ],
        "Kannada": [
            "kannada hit songs",
            "sid sriram",
            "sanjith hegde",
            "vijay prakash",
            "sandalwood hits",
        ],
        "Malayalam": [
            "malayalam hit songs",
            "ks harisankar",
            "vineeth sreenivasan",
            "mollywood hits",
            "sithara krishnakumar",
        ],
        "Marathi": [
            "marathi hit songs",
            "ajay atul",
            "shankar mahadevan",
            "avadhoot gupte",
            "marathi film songs",
        ],
        "Bengali": [
            "bengali hit songs",
            "anupam roy",
            "arijit singh bengali",
            "rupam islam",
            "tollywood bengali hits",
        ],
        "Gujarati": [
            "gujarati hit songs",
            "garba songs",
            "kinjal dave",
            "gujarati film songs",
            "navratri songs",
        ],
        "Bhojpuri": [
            "bhojpuri hit songs",
            "pawan singh",
            "khesari lal yadav",
            "bhojpuri film songs",
        ],
        "Haryanvi": [
            "haryanvi hit songs",
            "haryanvi rap",
            "haryanvi film songs",
            "desi haryanvi songs",
        ],
        "Korean": ["kpop songs", "bts", "blackpink", "korean hits"],
        "Spanish": ["spanish latin hits", "reggaeton hits", "bad bunny"],
        "Japanese": ["jpop songs", "japanese hits"],
        "Arabic": ["arabic hits", "arabic pop"],
        "French": ["french pop hits", "french songs"],
        "Portuguese": ["brazilian hits", "portuguese pop"],
    }.get(lang, [])
    return list(dict.fromkeys(extra + base))


def _item_language_matches(item: dict, language: str) -> bool:
    if not language or language in ("Global", "All", "Indian"):
        return True
    tagged = (item.get("language") or "").strip().lower()
    want = language.strip().lower()
    # Untagged / unknown rows from regional shelves still count for that shelf
    if not tagged or tagged in ("global", "all", "unknown", "other"):
        return True
    if want == "mandarin" and tagged in ("chinese", "mandarin", "zh"):
        return True
    if want == "odia" and tagged in ("odia", "oriya"):
        return True
    return tagged == want or tagged.startswith(want) or want.startswith(tagged)


def _song_fingerprint(item: dict) -> str:
    """Collapse remasters / duplicate uploads of the same famous track."""
    name = re.sub(r"\s*\(.*?\)\s*", " ", (item.get("songName") or "").lower())
    name = re.sub(r"[^a-z0-9]+", " ", name).strip()
    artist = re.sub(r"[^a-z0-9]+", " ", (item.get("artist") or "").lower()).strip()
    artist = " ".join(artist.split()[:2])
    return f"{name}|{artist}"


def _merge_unique_songs(*groups: list, limit: int = 50) -> list:
    out = []
    seen_ids = set()
    seen_fp = set()
    for group in groups:
        for item in group or []:
            sid = item.get("id") or item.get("saavnId")
            fp = _song_fingerprint(item)
            if sid and sid in seen_ids:
                continue
            if fp and fp in seen_fp:
                continue
            if sid:
                seen_ids.add(sid)
            if fp:
                seen_fp.add(fp)
            out.append(item)
            if len(out) >= limit:
                return out
    return out


# Indian talkies / early film-song industry → through today (Aug 2026)
INDUSTRY_START_YEAR = 1931
INDUSTRY_END_YEAR = 2026


def _industry_era_queries(language: str = None) -> list[str]:
    """
    Every industry shelf from the start of film songs to Aug 4 2026:
    decades, years, golden eras, Bollywood / Kollywood / Hollywood / etc.
    """
    head = None
    if language:
        term = LANGUAGE_TERMS.get(language, (language or "").lower()) or "songs"
        head = (term or "songs").split()[0]
    queries = [
        "early bollywood songs",
        "black and white film songs",
        "golden era bollywood",
        "classic bollywood songs",
        "evergreen hindi songs",
        "old hindi film songs",
        "retro bollywood songs",
        "old is gold hindi songs",
        "kollywood classic songs",
        "tollywood classic songs",
        "punjabi classic songs",
        "sandalwood classic songs",
        "mollywood classic songs",
        "hollywood hollywood songs",
        "classic english songs",
        "old english songs",
        "vintage pop songs",
        "film songs",
        "movie songs",
        "soundtrack songs",
        "ost songs",
        "all time hit songs",
        "superhit film songs",
        "radio hit songs",
        "gramophone era songs",
        "kishore kumar",
        "lata mangeshkar",
        "mohammed rafi",
        "asha bhosle",
        "mukesh",
        "rd burman",
        "sd burman",
        "naushad",
        "ilayaraja",
        "a r rahman",
    ]
    if head:
        queries.extend(
            [
                f"early {head} songs",
                f"old {head} songs",
                f"classic {head} songs",
                f"golden era {head} songs",
                f"vintage {head} songs",
                f"retro {head} songs",
                f"evergreen {head} songs",
                f"{head} film songs",
                f"{head} movie songs",
            ]
        )
    for decade in range(1930, 2030, 10):
        label = f"{decade}s"
        queries.extend(
            [
                f"songs {label}",
                f"film songs {label}",
                f"bollywood {label}",
                f"hindi songs {label}",
                f"tamil songs {label}",
                f"telugu songs {label}",
                f"english songs {label}",
                f"punjabi songs {label}",
            ]
        )
        if head:
            queries.append(f"{head} songs {label}")
            queries.append(f"{head} film songs {label}")
    # Year-by-year from industry start through 4 Aug 2026
    for y in range(INDUSTRY_START_YEAR, INDUSTRY_END_YEAR + 1):
        queries.append(f"hindi songs {y}")
        queries.append(f"english songs {y}")
        queries.append(f"film songs {y}")
        if head:
            queries.append(f"{head} songs {y}")
        if y % 2 == 0:
            queries.append(f"tamil songs {y}")
            queries.append(f"telugu songs {y}")
            queries.append(f"punjabi songs {y}")
    return list(dict.fromkeys(q for q in queries if q and str(q).strip()))


def get_industry_catalog_page(page: int = 1, per_page: int = 60, language: str = None) -> dict:
    """
    Full industry history catalog: 1931 → 4 Aug 2026.
    Each Load-more page walks the next era / year / industry shelf so no era is skipped.
    """
    page = max(1, int(page or 1))
    per_page = min(max(int(per_page or 60), 20), 50)
    queries = _industry_era_queries(language)
    slots = 10
    merged = []
    seen_ids = set()
    seen_fp = set()
    era_totals = 0
    eras_hit = []

    for slot in range(slots):
        idx = (page - 1) * slots + slot
        q = queries[idx % len(queries)]
        native_page = (idx // len(queries)) + 1
        songs, total = native_saavn_search(q, page=native_page, limit=max(12, per_page // 3))
        era_totals += int(total or 0)
        eras_hit.append(q)
        for s in songs:
            if language:
                if not s.get("language") or s.get("language") in ("Global", "Unknown", ""):
                    s["language"] = language
                if not _item_language_matches(s, language):
                    continue
            sid = s.get("id") or s.get("saavnId")
            fp = _song_fingerprint(s)
            if sid and sid in seen_ids:
                continue
            if fp and fp in seen_fp:
                continue
            if sid:
                seen_ids.add(sid)
            if fp:
                seen_fp.add(fp)
            merged.append(s)
            if len(merged) >= per_page:
                break
        if len(merged) >= per_page:
            break

    # Page 1: prepend famous industry openers / legends
    if page == 1:
        openers = []
        for fq in (
            "classic bollywood songs",
            "golden era bollywood",
            "lata mangeshkar",
            "kishore kumar",
            "mohammed rafi",
            "old english songs",
            "classic english songs",
            "ilayaraja",
            "a r rahman",
            "evergreen hindi songs",
            "film songs",
            "all time hit songs",
        ):
            songs, _ = native_saavn_search(fq, page=1, limit=12)
            openers.extend(songs)
        merged = _merge_unique_songs(openers, merged, limit=per_page)

    # Estimated full industry pool — keep Load more walking eras/years
    max_pages = max(2500, (len(queries) * 25) // slots)
    total = max(1_060_000, era_totals // max(slots, 1), per_page * max_pages)
    has_more = page < max_pages and bool(merged)

    label = f"{language} industry" if language else "Industry"
    items = _ensure_song_images(merged[:per_page])
    return {
        "items": items,
        "page": page,
        "perPage": per_page,
        "total": total,
        "hasMore": has_more,
        "unlimited": True,
        "language": language or "Industry",
        "title": f"Full industry songs · 1931→{INDUSTRY_END_YEAR}",
        "subtitle": (
            f"Industry start → {INDUSTRY_END_YEAR} · eras + years + film + famous · "
            f"page {page} · {total:,}+ online · keep loading for every shelf"
        ),
        "source": "saavn",
        "eras": eras_hit[:6],
        "industryFrom": INDUSTRY_START_YEAR,
        "industryTo": INDUSTRY_END_YEAR,
    }


def _deep_query_terms(language: str) -> list[str]:
    """Full industry discovery: famous + film + folk + every year from 1931 → 2026."""
    term = LANGUAGE_TERMS.get(language, (language or "").lower()) or "songs"
    head = (term or "songs").split()[0]
    year = min(datetime.now().year, INDUSTRY_END_YEAR)
    queries = [
        f"top {term} songs",
        f"best {term} songs",
        f"new {term} songs",
        f"trending {term} hits",
        f"latest {term} songs {year}",
        f"popular {term} hits",
        f"superhit {term} songs",
        f"evergreen {term} songs",
        f"old {term} songs",
        f"classic {term} songs",
        f"golden era {term} songs",
        f"vintage {term} songs",
        f"retro {term} songs",
        f"all time {term} hits",
        f"early {term} songs",
        f"{term} film songs",
        f"{term} movie songs",
        f"{term} album hits",
        f"{term} chartbusters",
        f"{term} romantic songs",
        f"{term} love songs",
        f"{term} sad songs",
        f"{term} party songs",
        f"{term} dance songs",
        f"{term} melody songs",
        f"{term} motivational songs",
        f"{term} remix songs",
        f"{term} radio hits",
        f"best of {term}",
        f"{term} indie songs",
        f"{term} wedding songs",
        f"{term} chill songs",
        f"{term} workout songs",
        f"{term} ghazal songs",
        f"{term} sufi songs",
        f"{term} folk songs",
        f"{term} classical songs",
        f"{term} item songs",
        f"{term} rainy songs",
        f"{term} night songs",
        f"{term} morning songs",
        f"{term} devotionals",
        f"{term} bhajan",
    ]
    for decade in range(1930, 2030, 10):
        queries.append(f"{head} songs {decade}s")
        queries.append(f"{head} film songs {decade}s")
    # Year-by-year from industry start through today
    for y in range(year, INDUSTRY_START_YEAR - 1, -1):
        queries.append(f"{head} songs {y}")
        if y % 5 == 0:
            queries.append(f"best {head} {y}")
            queries.append(f"{head} film songs {y}")
    for letter in "abcdefghijklmnopqrstuvwxyz":
        queries.append(f"{term} song {letter}")
    try:
        from music.browse_catalog import popular_artists_for_language

        for artist in popular_artists_for_language(language)[:28]:
            queries.append(f"{artist} songs")
            queries.append(f"best of {artist}")
            queries.append(artist)
    except Exception:
        pass
    # Full industry era pack for this language
    queries.extend(_industry_era_queries(language)[:180])
    return list(dict.fromkeys(q for q in queries if q and str(q).strip()))


def _absorb_formatted(pool: list, seen: set, formatted: list, language: str, max_size: int) -> int:
    grew = 0
    for item in formatted:
        sid = item.get("id") or item.get("saavnId")
        if not sid or sid in seen:
            continue
        seen.add(sid)
        stamped = dict(item)
        stamped["language"] = stamped.get("language") or language
        pool.append(stamped)
        grew += 1
        if len(pool) >= max_size:
            break
    return grew


def ensure_deep_language_pool(language: str, min_size: int = 120, max_size: int = None) -> list:
    """
    Grow a live unlimited-style online pool for one language.
    Each call can expand further via search + recommendation BFS.
    """
    lang = (language or "Hindi").strip()
    if lang.lower() in {"all", "global", "worldwide", "every"}:
        lang = "Hindi"
    max_size = min(max(max_size or DEEP_POOL_HARD_MAX, 200), DEEP_POOL_HARD_MAX)
    min_size = min(max(min_size, 40), max_size)
    cache_key = f"deep-pool:v3:{lang}"
    cached, _fresh = _search_cache_get(cache_key)
    pool = list(cached) if cached else []
    if len(pool) >= min_size:
        return pool[:max_size]

    seen = {i.get("id") or i.get("saavnId") for i in pool if i.get("id") or i.get("saavnId")}
    queries = _deep_query_terms(lang)
    # Rotate query start so later expands hit fresh terms
    offset = len(pool) % max(len(queries), 1)
    ordered = queries[offset:] + queries[:offset]

    for i in range(0, len(ordered), 10):
        if len(pool) >= min_size:
            break
        batch = ordered[i : i + 10]
        futures = [SEARCH_POOL.submit(_raw_search, q, None, 30) for q in batch]
        tracks = []
        for future in as_completed(futures):
            try:
                tracks.extend(future.result(timeout=RAW_SEARCH_TIMEOUT + 2) or [])
            except Exception:
                continue
        formatted = _rank_and_format(
            tracks,
            query="",
            language="Global",  # don't drop cross-tagged hits from the live graph
            limit=max_size,
            dedupe_titles=False,
            min_score_override=0,
        )
        _absorb_formatted(pool, seen, formatted, lang, max_size)

    # Recommendation BFS — this is what makes catalogs feel unlimited
    waves = 0
    stall = 0
    while len(pool) < min_size and waves < 24 and len(pool) < max_size:
        waves += 1
        seed_tracks = []
        # Rotate seeds across the pool so we don't only expand the tail
        start = (waves * 12) % max(len(pool), 1)
        window = pool[start : start + 20] or pool[-20:]
        for item in window:
            sid = item.get("saavnId") or (str(item.get("id") or "").replace("saavn-", ""))
            if not sid:
                continue

            class _T:
                pass

            t = _T()
            t.identifier = sid
            seed_tracks.append(t)
        related = _expand_via_recommendations(
            seed_tracks, limit=min(160, max_size - len(pool)), max_seeds=10
        )
        formatted = _rank_and_format(
            related,
            query="",
            language="Global",
            limit=max_size,
            dedupe_titles=False,
            min_score_override=0,
        )
        grew = _absorb_formatted(pool, seen, formatted, lang, max_size)
        if grew < 3:
            stall += 1
            if stall >= 3:
                break
        else:
            stall = 0

    if pool:
        _search_cache_set(cache_key, pool[:max_size], ttl=max(SEARCH_CACHE_TTL, 3600))
    return pool[:max_size]


def ensure_worldwide_pool(min_size: int = 300, per_language: int = 120) -> list:
    """Balanced worldwide pool — grows across every language as you keep loading."""
    min_size = min(max(min_size, 100), WORLD_POOL_HARD_MAX)
    per_language = min(max(per_language, 60), DEEP_POOL_HARD_MAX)
    cache_key = "world-pool:v3"
    cached, _fresh = _search_cache_get(cache_key)
    balanced = list(cached) if cached else []
    if len(balanced) >= min_size:
        return balanced[:WORLD_POOL_HARD_MAX]

    languages = list(LANGUAGE_TERMS.keys())
    # Each language grows a bit further every worldwide expand
    target_per = max(per_language, (min_size // max(len(languages), 1)) + 40)
    by_lang = {}

    def _pull(lang: str):
        try:
            return lang, ensure_deep_language_pool(
                lang, min_size=min(target_per, 300), max_size=max(target_per, 400)
            )
        except Exception:
            return lang, []

    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = [pool.submit(_pull, lang) for lang in languages]
        for future in as_completed(futures):
            try:
                lang, items = future.result(timeout=150)
                by_lang[lang] = items or []
            except Exception:
                continue

    seen = {i.get("id") or i.get("saavnId") for i in balanced if i.get("id") or i.get("saavnId")}
    max_rounds = max((len(v) for v in by_lang.values()), default=0)
    for i in range(max_rounds):
        for lang in languages:
            rows = by_lang.get(lang) or []
            if i >= len(rows):
                continue
            item = rows[i]
            sid = item.get("id") or item.get("saavnId")
            if sid and sid in seen:
                continue
            if sid:
                seen.add(sid)
            balanced.append(item)
            if len(balanced) >= min(min_size, WORLD_POOL_HARD_MAX):
                break
        if len(balanced) >= min(min_size, WORLD_POOL_HARD_MAX):
            break

    if balanced:
        _search_cache_set(cache_key, balanced[:WORLD_POOL_HARD_MAX], ttl=max(SEARCH_CACHE_TTL, 3600))
    return balanced[:WORLD_POOL_HARD_MAX]


# Scheduled / major + state-district regional languages used across India
INDIAN_LANGUAGES = (
    "Hindi",
    "Tamil",
    "Telugu",
    "Punjabi",
    "Kannada",
    "Malayalam",
    "Marathi",
    "Bengali",
    "Gujarati",
    "Bhojpuri",
    "Haryanvi",
    "Odia",
    "Assamese",
    "Rajasthani",
    "Urdu",
    "Sanskrit",
    "Nepali",
    "Dogri",
    "Chhattisgarhi",
    "Maithili",
    "Santali",
    "Bodo",
    "Konkani",
    "Kashmiri",
    "Sindhi",
    "Manipuri",
    "Tulu",
    "Garhwali",
    "Kumaoni",
    "Sambalpuri",
    "Pahari",
    "Khasi",
    "Kokborok",
    "Ladakhi",
    "Magahi",
)


def _mixed_catalog_page(
    languages: list[str],
    page: int,
    per_page: int,
    *,
    label: str,
    famous_queries: tuple[str, ...],
) -> dict:
    """Round-robin full catalogs across many languages + famous openers on page 1."""
    totals = {}
    per_lang_n = max(10, min(25, per_page))

    def _pull(lang: str):
        q = _catalog_query_for_language(lang)
        songs, total = native_saavn_search(q, page=page, limit=per_lang_n)
        cleaned = []
        for s in songs:
            if not s.get("language") or s.get("language") == "Global":
                s["language"] = lang
            if _item_language_matches(s, lang):
                cleaned.append(s)
        return lang, cleaned, total

    with ThreadPoolExecutor(max_workers=10) as pool:
        futures = [pool.submit(_pull, lang) for lang in languages]
        lang_rows = {}
        for future in as_completed(futures):
            try:
                lang, songs, total = future.result(timeout=25)
                lang_rows[lang] = songs
                totals[lang] = total
            except Exception:
                continue

    famous = []
    if page == 1:
        for fq in famous_queries:
            songs, _ = native_saavn_search(fq, page=1, limit=10)
            famous.extend(songs)

    merged = _merge_unique_songs(famous, limit=max(16, per_page // 2)) if page == 1 else []
    seen = {i.get("id") or i.get("saavnId") for i in merged if i.get("id") or i.get("saavnId")}
    seen_fp = {_song_fingerprint(i) for i in merged}

    max_len = max((len(v) for v in lang_rows.values()), default=0)
    for i in range(max_len):
        for lang in languages:
            rows = lang_rows.get(lang) or []
            if i >= len(rows):
                continue
            item = rows[i]
            sid = item.get("id") or item.get("saavnId")
            fp = _song_fingerprint(item)
            if sid and sid in seen:
                continue
            if fp and fp in seen_fp:
                continue
            if sid:
                seen.add(sid)
            if fp:
                seen_fp.add(fp)
            merged.append(item)
            if len(merged) >= per_page:
                break
        if len(merged) >= per_page:
            break

    grand_total = sum(totals.values())
    has_more = any((page * per_lang_n) < max(totals.get(lang, 0), 1) for lang in languages)
    if not merged:
        pool = ensure_worldwide_pool(min_size=page * per_page + 40, per_language=80)
        start = (page - 1) * per_page
        # Prefer only requested languages when possible
        filtered = [s for s in pool if (s.get("language") or "") in languages] or pool
        merged = filtered[start : start + per_page]
        has_more = start + len(merged) < len(filtered) or len(pool) < WORLD_POOL_HARD_MAX
        grand_total = max(grand_total, len(filtered))

    top_lang = max(totals.items(), key=lambda kv: kv[1])[0] if totals else ""
    top_n = totals.get(top_lang, 0) if top_lang else 0
    items = _ensure_song_images(merged[:per_page])
    return {
        "items": items,
        "page": page,
        "perPage": per_page,
        "total": grand_total or len(items),
        "hasMore": bool(has_more and items),
        "unlimited": True,
        "language": label,
        "counts": totals,
        "title": f"All {label} songs · online",
        "subtitle": (
            f"{grand_total:,} online songs · {top_lang} {top_n:,} · "
            f"{len(languages)} languages · famous + full catalog · page {page}"
        ),
        "source": "saavn",
    }


def get_catalog_page(language: str = None, page: int = 1, per_page: int = 60) -> dict:
    """
    Full online catalogs via JioSaavn paginated search.
    - One language → full shelf + famous hits + era coverage on page 1
    - Industry → 1931 → Aug 2026 full film/music industry history
    - Indian → all Indian languages mixed
    - Global → famous worldwide + every language mixed, page after page
    """
    page = max(1, int(page or 1))
    per_page = min(max(int(per_page or 60), 20), 50)
    lang_norm = (language or "Global").strip()
    key = lang_norm.lower()
    is_industry = key in {
        "industry",
        "all-eras",
        "all eras",
        "full-industry",
        "full industry",
        "history",
        "all-history",
        "1931",
        "from-start",
    }
    is_indian = key in {
        "indian",
        "india",
        "all-indian",
        "all indian",
        "all indian songs",
        "indian songs",
    }
    is_world = (not lang_norm) or key in {"all", "global", "worldwide", "every"}

    if is_industry:
        return get_industry_catalog_page(page=page, per_page=per_page)

    if is_indian:
        return _mixed_catalog_page(
            list(INDIAN_LANGUAGES),
            page,
            per_page,
            label="Indian",
            famous_queries=(
                "top hindi songs",
                "old hindi songs",
                "classic bollywood songs",
                "arijit singh",
                "shreya ghoshal",
                "tamil hit songs",
                "telugu hit songs",
                "punjabi hits",
                "diljit dosanjh",
                "anirudh ravichander",
                "sid sriram",
                "kannada hit songs",
                "malayalam hit songs",
                "marathi hit songs",
                "bengali hit songs",
                "gujarati hit songs",
                "garba songs",
                "bhojpuri hit songs",
                "haryanvi hit songs",
                "odia hit songs",
                "assamese hit songs",
                "rajasthani hit songs",
                "urdu ghazal",
                "sanskrit songs",
                "bollywood hits",
                "early bollywood songs",
                "golden era bollywood",
                "hindi songs 1950s",
                "hindi songs 1960s",
                "hindi songs 1970s",
                "hindi songs 1980s",
                "hindi songs 1990s",
                "hindi songs 2000s",
                "hindi songs 2010s",
                "hindi songs 2020s",
            ),
        )

    if is_world:
        return _mixed_catalog_page(
            list(LANGUAGE_TERMS.keys()),
            page,
            per_page,
            label="Global",
            famous_queries=(
                "english pop",
                "pop songs",
                "top english hits",
                "taylor swift",
                "ed sheeran",
                "the weeknd",
                "top hindi songs",
                "arijit singh",
                "diljit dosanjh",
                "kpop songs",
                "spanish latin hits",
                "tamil hit songs",
                "telugu hit songs",
                "punjabi hits",
                "malayalam hit songs",
                "japanese hits",
                "arabic hits",
                "brazilian hits",
            ),
        )

    # Single language: full deep catalog + famous + industry eras (1931→2026)
    query = _catalog_query_for_language(lang_norm)
    head = (LANGUAGE_TERMS.get(lang_norm, lang_norm.lower()) or lang_norm).split()[0]
    items, total = native_saavn_search(query, page=page, limit=per_page)
    for item in items:
        if not item.get("language") or item.get("language") == "Global":
            item["language"] = lang_norm
    items = [i for i in items if _item_language_matches(i, lang_norm)]

    if page == 1:
        famous = []
        era_seeds = [
            f"old {head} songs",
            f"classic {head} songs",
            f"evergreen {head} songs",
            f"early {head} songs",
            f"golden era {head} songs",
            f"{head} songs 1930s",
            f"{head} songs 1940s",
            f"{head} songs 1950s",
            f"{head} songs 1960s",
            f"{head} songs 1970s",
            f"{head} songs 1980s",
            f"{head} songs 1990s",
            f"{head} songs 2000s",
            f"{head} songs 2010s",
            f"{head} songs 2020s",
            f"{head} film songs",
        ]
        seeds = list(dict.fromkeys(_famous_queries_for_language(lang_norm)[:10] + era_seeds))
        for fq in seeds:
            songs, _ = native_saavn_search(fq, page=1, limit=12)
            for s in songs:
                if not s.get("language") or s.get("language") in ("Global", "Unknown", ""):
                    s["language"] = lang_norm
                if _item_language_matches(s, lang_norm):
                    famous.append(s)
        items = _merge_unique_songs(famous, items, limit=max(per_page, 50))
    else:
        # Deeper pages also walk industry years so old→new shelves aren't skipped
        era_queries = _industry_era_queries(lang_norm)
        slot = (page - 2) % max(len(era_queries), 1)
        era_page = ((page - 2) // max(len(era_queries), 1)) + 1
        era_songs, _ = native_saavn_search(era_queries[slot], page=era_page, limit=per_page)
        for s in era_songs:
            if not s.get("language") or s.get("language") in ("Global", "Unknown", ""):
                s["language"] = lang_norm
        era_songs = [s for s in era_songs if _item_language_matches(s, lang_norm)]
        items = _merge_unique_songs(items, era_songs, limit=per_page)

    if not items:
        # Fall back to full industry walker for this language
        ind = get_industry_catalog_page(page=page, per_page=per_page, language=lang_norm)
        items = ind.get("items") or []
        total = max(total, int(ind.get("total") or 0))

    if not items:
        pool = ensure_deep_language_pool(lang_norm, min_size=page * per_page, max_size=DEEP_POOL_HARD_MAX)
        start = (page - 1) * per_page
        items = [i for i in pool[start : start + per_page] if _item_language_matches(i, lang_norm)]
        total = max(len(pool), total)

    has_more = True if items else ((page * per_page) < max(total, 1) if total else False)
    items = _ensure_song_images(items[:per_page])
    return {
        "items": items,
        "page": page,
        "perPage": per_page,
        "total": total or len(items),
        "hasMore": has_more,
        "unlimited": True,
        "language": lang_norm,
        "title": f"All {lang_norm} songs · industry 1931→{INDUSTRY_END_YEAR}",
        "subtitle": (
            f"{total or len(items):,} online {lang_norm} songs · famous + eras "
            f"1931→{INDUSTRY_END_YEAR} · page {page}"
        ),
        "source": "saavn",
        "query": query,
        "industryFrom": INDUSTRY_START_YEAR,
        "industryTo": INDUSTRY_END_YEAR,
    }


MOOD_SEARCH_QUERIES = {
    "HAPPY": ["{lang} party songs", "{lang} dance hits", "{lang} upbeat romantic", "{lang} feel good songs"],
    "RELAXED": ["{lang} chill songs", "{lang} peaceful music", "{lang} calm acoustic", "{lang} soothing melody"],
    "NEUTRAL": ["top {lang} songs", "{lang} popular hits", "trending {lang} music"],
}

# Detected face mood → music style we play (therapeutic)
THERAPEUTIC_PLAYBACK_MAP = {
    "HAPPY": "HAPPY",       # happy face → happy songs
    "SAD": "HAPPY",         # sad face → uplifting happy songs to cheer up
    "ANGRY": "RELAXED",     # angry face → calm peaceful songs
    "RELAXED": "RELAXED",   # calm face → calm songs
    "NEUTRAL": "NEUTRAL",
}

THERAPEUTIC_MESSAGES = {
    ("HAPPY", "HAPPY"): "You're happy — playing upbeat feel-good songs to match your energy.",
    ("SAD", "HAPPY"): "You seem down — we're playing happy, uplifting songs to lift your mood.",
    ("ANGRY", "RELAXED"): "You seem tense — we're playing calm, peaceful songs to help you relax.",
    ("RELAXED", "RELAXED"): "You're calm — playing soft, mellow songs to keep you at ease.",
    ("NEUTRAL", "NEUTRAL"): "Steady mood — playing popular hits that fit your vibe.",
}


def playback_mood_for_detected(detected_mood: str) -> str:
    return THERAPEUTIC_PLAYBACK_MAP.get((detected_mood or "").upper(), "NEUTRAL")


def therapeutic_message(detected_mood: str) -> str:
    detected = (detected_mood or "NEUTRAL").upper()
    playback = playback_mood_for_detected(detected)
    return THERAPEUTIC_MESSAGES.get(
        (detected, playback),
        f"Playing {playback.lower()} music for your {detected.lower()} mood.",
    )

# Hindi Bollywood — primary mood-sync artists
HINDI_MOOD_ARTISTS = [
    "Arijit Singh",
    "Jubin Nautiyal",
    "Atif Aslam",
    "Armaan Malik",
    "Shreya Ghoshal",
    "Darshan Raval",
    "Sonu Nigam",
    "Neha Kakkar",
]

# Kannada film music artists
KANNADA_MOOD_ARTISTS = [
    "Sanjith Hegde",
    "Sid Sriram",
    "Vijay Prakash",
    "Armaan Malik",
    "Chinmayi",
    "Anirudh",
    "Shreya Ghoshal",
    "Sonu Nigam",
]

TOP_SINGERS = list(dict.fromkeys(HINDI_MOOD_ARTISTS + KANNADA_MOOD_ARTISTS + ["KK", "K.K."]))

# Established voices/composers across eras & languages. When several songs
# share the exact typed title, the famous artist's version is the original
# people mean (Neha's "Dilbar", Kailash Kher's "Dilruba") — rank it first.
FAMOUS_ARTISTS = [
    "Kishore Kumar", "Lata Mangeshkar", "Asha Bhosle", "Mohammed Rafi",
    "Mukesh", "Manna Dey", "Hemant Kumar", "Geeta Dutt", "Talat Mahmood",
    "Kumar Sanu", "Udit Narayan", "Alka Yagnik", "Kavita Krishnamurthy",
    "Hariharan", "Sonu Nigam", "Shreya Ghoshal", "Sunidhi Chauhan",
    "Arijit Singh", "Neha Kakkar", "Atif Aslam", "Rahat Fateh Ali Khan",
    "Nusrat Fateh Ali Khan", "Mohit Chauhan", "Shaan", "Kailash Kher",
    "Sukhwinder Singh", "Vishal Mishra", "Jubin Nautiyal", "Armaan Malik",
    "Darshan Raval", "Asees Kaur", "Dhvani Bhanushali", "Tulsi Kumar",
    "Palak Muchhal", "Monali Thakur", "Shankar Mahadevan", "Benny Dayal",
    "Jonita Gandhi", "Papon", "Amit Mishra", "Nakash Aziz", "Dev Negi",
    "Yasser Desai", "Stebin Ben", "Sachet Tandon", "Parampara Tandon",
    "Meet Bros", "Mika Singh", "Daler Mehndi", "Jagjit Singh",
    "Pankaj Udhas", "Anup Jalota", "Ghulam Ali", "Abhijeet Bhattacharya", "Vinod Rathod",
    "Sadhana Sargam", "Anuradha Paudwal",
    "S. P. Balasubrahmanyam", "SP Balasubrahmanyam", "K. S. Chithra",
    "Chithra", "Yesudas", "K. J. Yesudas", "P. Susheela", "S. Janaki",
    "Ilaiyaraaja", "A. R. Rahman", "AR Rahman", "Anirudh Ravichander",
    "Dhanush", "Dhee", "Silambarasan", "SPB",
    "Sid Sriram", "Karthik", "Haricharan", "Shweta Mohan", "Chinmayi",
    "Devi Sri Prasad", "Thaman", "M. M. Keeravani", "Harris Jayaraj",
    "Yuvan Shankar Raja", "G. V. Prakash", "D. Imman", "Santhosh Narayanan",
    "Vijay Prakash", "Rajesh Krishnan", "Sanjith Hegde", "Armaan Malik",
    "Guru Randhawa", "Badshah", "Yo Yo Honey Singh", "Honey Singh",
    "Diljit Dosanjh", "AP Dhillon", "Shubh", "Karan Aujla",
    "Sidhu Moose Wala", "Amrinder Gill", "B Praak", "Harrdy Sandhu",
    "Jassie Gill", "Parmish Verma", "Pritam", "Amit Trivedi",
    "Vishal-Shekhar", "Vishal Shekhar", "Shankar-Ehsaan-Loy",
    "Himesh Reshammiya", "Nadeem-Shravan", "Anand-Milind", "Jatin-Lalit",
    "R. D. Burman", "RD Burman", "Laxmikant-Pyarelal", "Kalyanji-Anandji",
    "Tanishk Bagchi", "Mithoon", "Amaal Mallik", "Anu Malik", "Bappi Lahiri",
    "KK", "Lucky Ali", "Adnan Sami",
    "Imagine Dragons", "Ed Sheeran", "Taylor Swift", "Ariana Grande",
    "Bruno Mars", "The Weeknd", "Dua Lipa", "Justin Bieber", "BTS",
    "BLACKPINK", "Coldplay", "Maroon 5", "Eminem", "Alan Walker",
    "Charlie Puth", "Shawn Mendes", "Camila Cabello", "Selena Gomez",
    "Billie Eilish", "Adele", "Beyonce", "Rihanna", "Drake",
    "Post Malone", "Halsey", "Sia", "David Guetta", "Marshmello",
    "Avicii", "Zayn", "Harry Styles", "Olivia Rodrigo", "Miley Cyrus",
    "Lady Gaga", "Katy Perry", "Sam Smith", "John Legend",
    "Michael Jackson", "Whitney Houston", "Backstreet Boys",
    "Linkin Park", "Queen", "ABBA", "One Direction", "Ellie Goulding",
    "The Chainsmokers", "DJ Snake", "Martin Garrix", "Shakira",
    "Enrique Iglesias", "Akon", "Pitbull", "Wiz Khalifa",
]


def _is_famous_artist(author: str) -> bool:
    if not author:
        return False
    lower = author.lower()
    # Word-boundary match: "KK" must not fire inside "Abhyankkar".
    return any(
        re.search(rf"\b{re.escape(name.lower())}\b", lower) for name in FAMOUS_ARTISTS
    )

MOOD_SINGER_SEARCH_KANNADA = {
    "HAPPY": [
        "sanju hegde belageddu kannada",
        "sid sriram kannada romantic happy",
        "vijay prakash kannada upbeat",
        "armaan malik kannada love",
        "kannada party dance songs",
        "anirudh kannada happy songs",
        "chinmayi kannada melody happy",
    ],
    "RELAXED": [
        "sid sriram kannada soft calm",
        "kannada peaceful melody songs",
        "sanju hegde slow kannada",
        "vijay prakash soulful kannada",
        "kannada acoustic chill songs",
        "chinmayi kannada lullaby soft",
    ],
    "NEUTRAL": [
        "kannada top hits 2024",
        "sanju hegde best kannada songs",
        "sid sriram kannada popular",
        "vijay prakash kannada hits",
    ],
}

MOOD_SINGER_SEARCH_HINDI = {
    "HAPPY": [
        "arijit singh romantic upbeat hindi",
        "jubin nautiyal happy love hindi",
        "atif aslam cheerful romantic hindi",
        "armaan malik happy hindi songs",
        "mohit chauhan fun hindi songs",
        "darshan raval romantic hindi",
        "shreya ghoshal happy hindi",
        "sonu nigam feel good hindi",
        "neha kakkar dance hindi",
        "badshah party hindi songs",
    ],
    "RELAXED": [
        "jubin nautiyal soft acoustic hindi",
        "atif aslam calm peaceful hindi",
        "arijit singh soothing slow hindi",
        "armaan malik soft romantic hindi",
        "rahat fateh ali khan soulful calm",
        "palak muchhal peaceful hindi",
        "javed ali pal calm hindi",
    ],
    "NEUTRAL": [
        "arijit singh top hindi hits",
        "jubin nautiyal best hindi songs",
        "atif aslam popular hindi",
        "armaan malik latest hindi",
        "shreya ghoshal hindi hits",
    ],
}

MOOD_SINGER_SEARCH = MOOD_SINGER_SEARCH_HINDI

# Playback playlists — many different songs, spread across singers (max 1–2 per artist enforced later)
PLAYBACK_HAPPY_HINDI = [
    ("Kesariya", "Arijit Singh"),
    ("Lut Gaye", "Jubin Nautiyal"),
    ("Pehla Nasha", "Atif Aslam"),
    ("O Saathi", "Armaan Malik"),
    ("Matargashti", "Mohit Chauhan"),
    ("Badtameez Dil", "Benny Dayal"),
    ("Love You Zindagi", "Amit Trivedi"),
    ("Senorita", "Vishal Dadlani"),
    ("Kar Gayi Chull", "Badshah"),
    ("London Thumakda", "Labh Janjua"),
    ("Galliyan Returns", "Ankit Tiwari"),
    ("O Mere Dil Ke Chain", "Jubin Nautiyal"),
    ("Tera Ban Jaunga", "Atif Aslam"),
    ("Ilahi", "Arijit Singh"),
    ("Gerua", "Arijit Singh"),
    ("Tera Fitoor", "Arijit Singh"),
    ("Hawayein", "Arijit Singh"),
    ("Raabta", "Arijit Singh"),
    ("Main Hoon Sath Tere", "Armaan Malik"),
    ("Dil Meri Na Sune", "Armaan Malik"),
    ("Ishare Tere", "Darshan Raval"),
    ("Tum Hi Aana", "Jubin Nautiyal"),
    ("Zinda", "Amit Trivedi"),
    ("Samjhawan", "Arijit Singh"),
    ("Bol Do Na Zara", "Armaan Malik"),
]

PLAYBACK_RELAXED_HINDI = [
    ("Humnava Mere", "Jubin Nautiyal"),
    ("Tum Se Hi", "Atif Aslam"),
    ("Raataan Lambiyan", "Arijit Singh"),
    ("Tera Yaar Hoon Main", "Arijit Singh"),
    ("Kaun Tujhe", "Palak Muchhal"),
    ("Pal", "Javed Ali"),
    ("Bol Do Na Zara", "Armaan Malik"),
    ("Chahun Main Ya Naa", "Arijit Singh"),
    ("Tujhe Kitna Chahne Lage", "Arijit Singh"),
    ("Afreen", "Rahat Fateh Ali Khan"),
    ("Sanu Ek Pal", "Rahat Fateh Ali Khan"),
    ("Phir Bhi Tumko Chaahunga", "Arijit Singh"),
    ("Tum Hi Aana", "Jubin Nautiyal"),
    ("Raabta", "Arijit Singh"),
    ("O Mere Dil Ke Chain", "Jubin Nautiyal"),
    ("Main Dhoondne Ko", "Armaan Malik"),
    ("Khairiyat", "Arijit Singh"),
    ("Tum Se Hi", "Atif Aslam"),
    ("Besabriyaan", "Armaan Malik"),
    ("Lag Ja Gale", "Hemant Kumar"),
]

PLAYBACK_NEUTRAL_HINDI = [
    ("Tum Hi Aana", "Jubin Nautiyal"),
    ("Raabta", "Arijit Singh"),
    ("Tera Ban Jaunga", "Atif Aslam"),
    ("Pehla Nasha", "Atif Aslam"),
    ("Main Rahoon Ya Na Rahoon", "Armaan Malik"),
    ("Gerua", "Arijit Singh"),
    ("Hawayein", "Arijit Singh"),
    ("Kesariya", "Arijit Singh"),
    ("Lut Gaye", "Jubin Nautiyal"),
    ("O Saathi", "Armaan Malik"),
    ("Samjhawan", "Arijit Singh"),
    ("Ishare Tere", "Darshan Raval"),
]

PLAYBACK_HAPPY_KANNADA = [
    ("Belageddu", "Sanjith Hegde"),
    ("Karabuu", "Sanjith Hegde"),
    ("Sundari", "Sid Sriram"),
    ("Naanu Neenu", "Sanjith Hegde"),
    ("Tagaru Banthu Tagaru", "Sanjith Hegde"),
    ("KGF Title Track", "Sanjith Hegde"),
    ("Kanasu", "Sid Sriram"),
    ("Ondu Malebillu", "Vijay Prakash"),
    ("Neene", "Sanjith Hegde"),
    ("Mayavi", "Sanjith Hegde"),
    ("Kannada party songs", "Vijay Prakash"),
    ("Anirudh kannada", "Anirudh"),
]

PLAYBACK_RELAXED_KANNADA = [
    ("Neene", "Sanjith Hegde"),
    ("Ninna Nenapu", "Sanjith Hegde"),
    ("Kanasu", "Sid Sriram"),
    ("Ondu Malebillu", "Vijay Prakash"),
    ("Innu Enna", "Sonu Nigam"),
    ("Endu Mareya", "Sanjith Hegde"),
    ("Sid Sriram kannada soft", "Sid Sriram"),
    ("Mayavi", "Sanjith Hegde"),
]

PLAYBACK_NEUTRAL_KANNADA = [
    ("Belageddu", "Sanjith Hegde"),
    ("Sundari", "Sid Sriram"),
    ("Neene", "Sanjith Hegde"),
    ("Kanasu", "Sid Sriram"),
    ("Karabuu", "Sanjith Hegde"),
    ("Ondu Malebillu", "Vijay Prakash"),
]

# Legacy aliases
MOOD_CURATED_HINDI = {
    "HAPPY": PLAYBACK_HAPPY_HINDI,
    "RELAXED": PLAYBACK_RELAXED_HINDI,
    "NEUTRAL": PLAYBACK_NEUTRAL_HINDI,
    "SAD": PLAYBACK_HAPPY_HINDI,
    "ANGRY": PLAYBACK_RELAXED_HINDI,
}

MOOD_CURATED_KANNADA = {
    "HAPPY": PLAYBACK_HAPPY_KANNADA,
    "RELAXED": PLAYBACK_RELAXED_KANNADA,
    "NEUTRAL": PLAYBACK_NEUTRAL_KANNADA,
    "SAD": PLAYBACK_HAPPY_KANNADA,
    "ANGRY": PLAYBACK_RELAXED_KANNADA,
}

MOOD_CURATED_HITS = MOOD_CURATED_HINDI

LANGUAGE_TERMS = {
    "English": "english",
    # Keep Hindi soft — "bollywood" poisons bhakti/ghazal/indie searches
    "Hindi": "hindi",
    "Tamil": "tamil",
    "Telugu": "telugu",
    "Punjabi": "punjabi",
    "Kannada": "kannada",
    "Malayalam": "malayalam",
    "Marathi": "marathi",
    "Bengali": "bengali",
    "Gujarati": "gujarati",
    "Bhojpuri": "bhojpuri",
    "Haryanvi": "haryanvi",
    # More Indian state / district languages
    "Odia": "odia",
    "Assamese": "assamese",
    "Rajasthani": "rajasthani",
    "Urdu": "urdu",
    "Sanskrit": "sanskrit",
    "Nepali": "nepali",
    "Dogri": "dogri",
    "Chhattisgarhi": "chhattisgarhi",
    "Maithili": "maithili",
    "Santali": "santali",
    "Bodo": "bodo",
    "Konkani": "konkani",
    "Kashmiri": "kashmiri",
    "Sindhi": "sindhi",
    "Manipuri": "manipuri",
    "Tulu": "tulu",
    "Garhwali": "garhwali",
    "Kumaoni": "kumaoni",
    "Sambalpuri": "sambalpuri",
    "Pahari": "pahari",
    "Khasi": "khasi",
    "Kokborok": "kokborok",
    "Ladakhi": "ladakhi",
    "Magahi": "magahi",
    # World languages
    "Spanish": "spanish latin",
    "Korean": "korean kpop",
    "Arabic": "arabic",
    "Japanese": "japanese jpop",
    "French": "french",
    "Portuguese": "portuguese brazilian",
    "German": "german",
    "Italian": "italian",
    "Turkish": "turkish",
    "Indonesian": "indonesian",
    "Mandarin": "mandarin",
    "Russian": "russian",
    "Thai": "thai",
    "Vietnamese": "vietnamese",
    "Latin": "latin",
}

# Genre / mood words users type in search (not singer names)
GENRE_GROUPS = {
    "bhakti": ("bhakti", "bhajan", "bhajans", "devotional", "devotionals"),
    "romantic": ("romantic", "romance"),
    "sad": ("sad", "heartbreak", "breakup"),
    "party": ("party", "dance", "club"),
    "ghazal": ("ghazal", "ghazals"),
    "sufi": ("sufi", "qawwali"),
    "workout": ("workout", "gym"),
    "chill": ("chill", "relaxing", "lofi", "lo-fi"),
    "motivational": ("motivational", "inspiration"),
    "wedding": ("wedding", "shaadi", "sangeet"),
    "retro": ("retro", "90s", "old is gold"),
    "indie": ("indie",),
    "classical": ("classical", "carnatic", "hindustani"),
}

SEARCH_FILLER_RE = re.compile(
    r"\b(songs?|music|tracks?|audio|official|full|video|lyrics|playlist|hits?|"
    r"play|please|some|any|the|a|an|ka|ke|ki|gaane|gana)\b",
    re.I,
)

# Markers used to detect a track's language from CDN / title / album text
LANGUAGE_MARKERS = {
    "Hindi": ("-hindi-", "/hindi", " hindi ", "bollywood"),
    "English": ("-english-", "/english", " english ", "angrezi"),
    "Tamil": ("-tamil-", "/tamil", " tamil ", "kollywood"),
    "Telugu": ("-telugu-", "/telugu", " telugu ", "tollywood"),
    "Punjabi": ("-punjabi-", "/punjabi", " punjabi "),
    "Kannada": ("-kannada-", "/kannada", " kannada ", "sandalwood"),
    "Malayalam": ("-malayalam-", "/malayalam", " malayalam ", "mollywood"),
    "Marathi": ("-marathi-", "/marathi", " marathi "),
    "Bengali": ("-bengali-", "/bengali", " bengali "),
    "Gujarati": ("-gujarati-", "/gujarati", " gujarati "),
    "Bhojpuri": ("-bhojpuri-", "/bhojpuri", " bhojpuri "),
    "Haryanvi": ("-haryanvi-", "/haryanvi", " haryanvi "),
    "Spanish": ("-spanish-", "/spanish", " spanish ", "latin"),
    "Korean": ("-korean-", "/korean", " korean ", "k-pop", "kpop"),
    "Arabic": ("-arabic-", "/arabic", " arabic "),
    "Japanese": ("-japanese-", "/japanese", " japanese ", "j-pop", "jpop"),
    "French": ("-french-", "/french", " french "),
    "Portuguese": ("-portuguese-", "/portuguese", " portuguese ", "brazilian"),
}

MOVIE_HINTS = ("movie", "film", "ost", "soundtrack", "songs from")
HERO_HINTS = ("hero", "actor", "actress", "star")
BAD_VERSION = re.compile(
    r"(?:\b(?:lofi|lo-fi|remix|re-mix|mashup|unplugged|karaoke|instrumental|"
    r"rendition|reprise|cover|flip|slowed|sped\s*up|8d\s*audio|ringtone|"
    r"teaser|promo|snippet|audio\s*teaser|preview|dialogue|jhankar|"
    r"tribute|nightcore|synthwave|dance\s*mix)\b)|(?:original(?:ly)?\s*perf\w*)",
    re.I,
)
COMPILATION = re.compile(
    r"\b(best\s+of|hits|collection|ultimate|moody|valentine|world\s+music|"
    r"loveholic|romantic\s+hits|evergreen\s+classics)\b",
    re.I,
)

SUMIT_API = "https://saavn.sumit.co/api"

# Tracks missing from JioSaavn search/album APIs but playable via direct link.
KNOWN_SONG_SUPPLEMENTS = [
    {
        "songName": "Jeene Laga Hoon",
        "artist": "Atif Aslam, Shreya Ghoshal",
        "movie": "Ramaiya Vastavaiya",
        "album": "Ramaiya Vastavaiya",
        "language": "Hindi",
        "saavnId": "AkL4O_5Z",
        "saavnUrl": "https://www.jiosaavn.com/song/jeene-laga-hoon/AkL4O_5Z",
        "aliases": [
            "jeene laga hoon",
            "jeena laga hun",
            "jeene laga hun",
            "jeene laga hoon pehle se zyada",
            "jeene laga hoon pehle se jyada",
            "jeena laga hun pehle se jada",
            "jeene laga hoon ramaiya vastavaiya",
            "ramaiya vastavaiya jeene laga hoon",
            "ramaiya vastavaiya",
        ],
    },
]


def _get_client():
    global _client
    if _client is None:
        _client = JioSaavnClient()
    return _client


def _clean(text):
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", "", text)
    return text.strip()


def _normalize_language_scope(language):
    """None/Global/All = search every language; otherwise soft-prefer that language."""
    if not language:
        return None
    key = str(language).strip()
    if key.lower() in ("global", "all", "any", "worldwide", ""):
        return None
    return key


def _with_language(term, language):
    lang = _normalize_language_scope(language)
    lang_term = LANGUAGE_TERMS.get(lang or "", "")
    if lang_term and lang_term.lower() not in term.lower():
        return f"{term} {lang_term}"
    return term


def _restore_case(original: str, lower_span: str) -> str:
    if not original or not lower_span:
        return lower_span or ""
    idx = original.lower().find(lower_span.lower())
    if idx >= 0:
        return original[idx : idx + len(lower_span)].strip()
    return lower_span.strip()


def _find_genre(q_lower: str):
    for genre, words in GENRE_GROUPS.items():
        for word in words:
            if re.search(rf"\b{re.escape(word)}\b", q_lower):
                return genre, word
    return None, None


def _is_genre_query(text: str) -> bool:
    genre, _ = _find_genre((text or "").lower())
    return bool(genre)


# Words that are almost never a singer name when split from a song title
_NOT_ARTIST_TOKENS = {
    "you", "me", "my", "mine", "love", "baby", "girl", "boy", "night", "day",
    "heart", "life", "world", "time", "one", "two", "her", "him", "his", "she",
    "and", "for", "from", "with", "your", "our", "all", "now", "why", "how",
    "what", "when", "mix", "remix", "dj", "feat", "ft", "version", "theme",
    "of", "to", "in", "on", "at", "is", "am", "are", "be", "we", "us", "it",
}


def _split_title_and_artist(raw: str, q_lower: str):
    """Detect 'Tum Hi Ho Arijit Singh' / 'Kesariya Arijit Singh' style queries."""
    # Keep title words like "of"/"the" — only strip trailing song filler
    cleaned = re.sub(
        r"\b(songs?|music|tracks?|audio|official|full|video|lyrics|playlist|hits?)\s*$",
        "",
        q_lower,
        flags=re.I,
    ).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    words = cleaned.split()
    if len(words) < 3:
        return None, None

    # Only last 2 tokens as artist (Arijit Singh, Shreya Ghoshal, Ed Sheeran)
    art_parts = words[-2:]
    tit_parts = words[:-2]
    if any(p in _NOT_ARTIST_TOKENS for p in art_parts):
        return None, None
    if len(art_parts[1]) < 3 or len(art_parts[0]) < 2:
        return None, None
    art = " ".join(art_parts)
    tit = " ".join(tit_parts)
    if len(tit) < 3:
        return None, None
    if any(h in art for h in MOVIE_HINTS + HERO_HINTS):
        return None, None
    if _is_genre_query(art) or _is_genre_query(tit):
        return None, None
    return _restore_case(raw, tit), _restore_case(raw, art)


def parse_search_intent(query: str) -> dict:
    """Pull genre + artist + song-title hints from free text."""
    raw = (query or "").strip()
    q = raw.lower().strip()
    genre, genre_word = _find_genre(q)

    artist = None
    title = None
    # "by X" / "songs of X" — never treat the "of" inside a song title (Shape of You)
    m = re.search(r"\b(?:songs?\s+(?:by|of)|(?:song\s+)?by)\s+(.+)$", q)
    if m:
        cand = SEARCH_FILLER_RE.sub(" ", m.group(1))
        cand = re.sub(r"\s+", " ", cand).strip()
        if cand and not _is_genre_query(cand) and 1 <= len(cand.split()) <= 5:
            artist = _restore_case(raw, cand)
            before = q[: m.start()].strip()
            before = SEARCH_FILLER_RE.sub(" ", before)
            before = re.sub(r"\s+", " ", before).strip()
            if before and not _is_genre_query(before):
                title = _restore_case(raw, before)

    if not artist and genre_word:
        m = re.search(rf"^(.+?)\s+{re.escape(genre_word)}\b", q)
        if m:
            cand = SEARCH_FILLER_RE.sub(" ", m.group(1))
            cand = re.sub(r"\s+", " ", cand).strip()
            if cand and not _is_genre_query(cand) and 1 <= len(cand.split()) <= 5:
                artist = _restore_case(raw, cand)
        if not artist:
            m = re.search(rf"\b{re.escape(genre_word)}\b(?:\s+songs?)?\s+(.+)$", q)
            if m:
                cand = SEARCH_FILLER_RE.sub(" ", m.group(1))
                cand = re.sub(r"^(by|of|from)\s+", "", cand).strip()
                cand = re.sub(r"\s+", " ", cand).strip()
                if cand and not _is_genre_query(cand) and 1 <= len(cand.split()) <= 5:
                    artist = _restore_case(raw, cand)

    if not artist and not genre_word:
        title, artist = _split_title_and_artist(raw, q)

    if artist and title:
        core = f"{title} {artist}"
    elif artist and genre_word:
        core = f"{genre_word} {artist}"
    elif title:
        core = title
    elif artist:
        core = artist
    elif genre_word:
        # Prefer bhajan-style queries for bhakti (better Saavn recall)
        if genre == "bhakti":
            core = "bhajan bhakti songs"
        else:
            core = f"{genre_word} songs"
    else:
        core = SEARCH_FILLER_RE.sub(" ", q)
        core = re.sub(r"\s+", " ", core).strip() or q

    return {
        "raw": raw,
        "genre": genre,
        "genre_word": genre_word,
        "artist": artist,
        "title": title,
        "core": core,
    }


def _blob_for_language_detect(*parts) -> str:
    return " ".join(str(p or "") for p in parts).lower()


def _detect_language_from_blob(blob: str):
    if not blob:
        return None
    # Prefer CDN-style markers like "-Hindi-" first (highest confidence)
    for lang, markers in LANGUAGE_MARKERS.items():
        for marker in markers:
            if marker.startswith("-") and marker in blob:
                return lang
    for lang, markers in LANGUAGE_MARKERS.items():
        for marker in markers:
            if marker in blob:
                return lang
    return None


def _track_matches_language(track, language) -> bool:
    """Drop tracks clearly tagged as a different language; keep selected-language only."""
    if not language or language == "Global":
        return True
    blob = _blob_for_language_detect(
        getattr(track, "artworkUrl", None),
        getattr(track, "albumName", None),
        getattr(track, "title", None),
        getattr(track, "uri", None),
        getattr(track, "author", None),
    )
    detected = _detect_language_from_blob(blob)
    if detected:
        return detected.lower() == language.lower()
    # No clear tag — keep (query was already scoped to the selected language)
    return True


def _item_matches_language(item: dict, language) -> bool:
    if not language or not item or language == "Global":
        return True
    blob = _blob_for_language_detect(
        item.get("imageUrl"),
        item.get("songName"),
        item.get("album"),
        item.get("movie"),
        item.get("artist"),
    )
    detected = _detect_language_from_blob(blob)
    if detected:
        return detected.lower() == language.lower()
    stamped = (item.get("language") or "").strip()
    if stamped and stamped.lower() not in ("global", "all", ""):
        return stamped.lower() == language.lower()
    return True


def _filter_items_by_language(items, language, limit=None):
    if not language:
        return items[:limit] if limit else list(items)
    out = [i for i in items if _item_matches_language(i, language)]
    if limit is not None:
        return out[:limit]
    return out


def _movie_from_album(album):
    if not album:
        return ""
    album = _clean(album)
    lower = album.lower()
    if "from \"" in lower or "from '" in lower or "from “" in lower:
        m = re.search(r'from ["\'“](.+?)["\'”]', album, re.I)
        if m:
            return m.group(1)
    if "original motion picture" in lower or "soundtrack" in lower:
        return album.split("(")[0].strip()
    return album


def _normalize_name(text):
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def _normalize_title(title):
    t = _clean(title).lower()
    t = re.sub(r"\s*\(from.*", "", t, flags=re.I)
    t = re.sub(r"\s*-\s*.*", "", t)
    return re.sub(r"[^a-z0-9]", "", t)


def _is_top_singer(author: str) -> bool:
    if not author:
        return False
    lower = author.lower()
    # Word-boundary match so "KK" doesn't fire inside names like Abhyankkar.
    return any(
        re.search(rf"\b{re.escape(name.lower())}\b", lower) for name in TOP_SINGERS
    )


def _mood_artists_for_language(language: str) -> list:
    if language == "Kannada":
        return KANNADA_MOOD_ARTISTS
    return HINDI_MOOD_ARTISTS


def _is_mood_artist(author: str, language: str) -> bool:
    if not author:
        return False
    lower = author.lower()
    return any(name.lower() in lower for name in _mood_artists_for_language(language))


def _curated_for_language(playback_mood: str, language: str) -> list:
    if language == "Kannada":
        return MOOD_CURATED_KANNADA.get(playback_mood, MOOD_CURATED_KANNADA["NEUTRAL"])
    return MOOD_CURATED_HINDI.get(playback_mood, MOOD_CURATED_HINDI["NEUTRAL"])


def _primary_artist(name: str) -> str:
    if not name:
        return ""
    clean = re.split(r"[,/&]| feat\.? | ft\.? | x ", name, flags=re.I)[0]
    return clean.strip().lower()


def _diversify_playlist(tracks: list, limit: int, max_per_artist: int = 2) -> list:
    """Spread songs across singers — avoid same artist repeating back-to-back."""
    seen_ids = set()
    seen_titles = set()
    artist_counts: dict = {}
    picked = []

    for item in tracks:
        tid = item.get("id")
        title = _normalize_title(item.get("songName", ""))
        artist = _primary_artist(item.get("artist", ""))

        if tid and tid in seen_ids:
            continue
        if title and title in seen_titles:
            continue
        if artist and artist_counts.get(artist, 0) >= max_per_artist:
            continue

        if tid:
            seen_ids.add(tid)
        if title:
            seen_titles.add(title)
        if artist:
            artist_counts[artist] = artist_counts.get(artist, 0) + 1
        picked.append(item)
        if len(picked) >= limit:
            break

    # Interleave so same singer doesn't cluster
    if len(picked) <= 2:
        return picked

    by_artist: dict = {}
    for item in picked:
        key = _primary_artist(item.get("artist", "")) or item.get("id", "")
        by_artist.setdefault(key, []).append(item)

    interleaved = []
    queues = list(by_artist.values())
    random.shuffle(queues)
    while queues and len(interleaved) < limit:
        next_queues = []
        for q in queues:
            if q:
                interleaved.append(q.pop(0))
            if q:
                next_queues.append(q)
        queues = next_queues

    return interleaved[:limit]


def _singer_search_for_language(mood: str, language: str) -> list:
    if language == "Kannada":
        return MOOD_SINGER_SEARCH_KANNADA.get(mood, MOOD_SINGER_SEARCH_KANNADA["NEUTRAL"])
    return MOOD_SINGER_SEARCH_HINDI.get(mood, MOOD_SINGER_SEARCH_HINDI["NEUTRAL"])


def _format_search_query(template: str, lang_term: str) -> str:
    try:
        return template.format(lang=lang_term)
    except (KeyError, ValueError):
        return template


def _artist_from_query(query: str):
    lower = query.lower()
    for name in TOP_SINGERS:
        if name.lower() in lower:
            return name
    return None


def _saavn_id_from_url(url):
    if not url:
        return None
    match = re.search(r"/song/[^/]+/([^/?]+)", url)
    return match.group(1) if match else None


def _supplement_matches(sup, query="", movie=None):
    qn = _normalize_name(query)
    if qn:
        for alias in sup.get("aliases", []):
            an = _normalize_name(alias)
            if an and (an in qn or qn in an or _score_match(query, alias) >= 72):
                return True
        song_key = _normalize_name(sup.get("songName", ""))
        if song_key and (song_key in qn or qn in song_key):
            return True

    if movie and _normalize_name(movie) == _normalize_name(sup.get("movie", "")):
        if not qn or any(token in qn for token in ("jeene", "jeena", "laga", "hoon", "hun")):
            return True
    return False


def _match_supplements(query="", movie=None):
    return [s for s in KNOWN_SONG_SUPPLEMENTS if _supplement_matches(s, query, movie)]


def _supplement_by_id(saavn_id):
    for sup in KNOWN_SONG_SUPPLEMENTS:
        if sup.get("saavnId") == saavn_id:
            return sup
    return None


def _fetch_sumit_song(link_url):
    try:
        response = requests.get(
            f"{SUMIT_API}/songs",
            params={"link": link_url},
            timeout=15,
        )
        response.raise_for_status()
        payload = response.json()
        songs = payload.get("data") or []
        return songs[0] if songs else None
    except Exception:
        return None


def _best_sumit_stream(sumit_song):
    for quality in ("320kbps", "160kbps", "96kbps", "48kbps"):
        for item in sumit_song.get("downloadUrl") or []:
            if item.get("quality") == quality and item.get("url"):
                return item["url"]
    return None


def _supplement_search_item(sup, mood="NEUTRAL"):
    return {
        "id": f"saavn-{sup['saavnId']}",
        "songName": sup["songName"],
        "artist": sup["artist"],
        "album": sup.get("album", ""),
        "movie": sup.get("movie", ""),
        "mood": mood,
        "language": sup.get("language", "Hindi"),
        "imageUrl": "https://c.saavncdn.com/637/Ramaiya-Vastavaiya-Hindi-2013-20240408213717-500x500.jpg",
        "source": "saavn",
        "saavnId": sup["saavnId"],
        "playUrl": f"/api/music/play/{sup['saavnId']}",
    }


def _merge_supplement_items(items, supplements, limit=None):
    if not supplements:
        return items

    merged = []
    pinned_titles = set()
    seen_ids = set()

    for sup in supplements:
        # Only pin supplements that actually resolve to a stream — never
        # replace a playable search hit with a dead hard-coded id.
        sid = (sup or {}).get("saavnId")
        playable = resolve_playback(sid) if sid else None
        if not playable or not playable.get("audioUrl"):
            continue
        item = _supplement_search_item(sup)
        item["audioUrl"] = playable.get("audioUrl")
        item["previewUrl"] = playable.get("previewUrl") or playable.get("audioUrl")
        if playable.get("imageUrl"):
            item["imageUrl"] = playable["imageUrl"]
        title = _normalize_title(item.get("songName", ""))
        merged.append(item)
        if sid:
            seen_ids.add(sid)
        if title:
            pinned_titles.add(title)

    for item in items:
        sid = item.get("saavnId") or item.get("id")
        title = _normalize_title(item.get("songName", ""))
        if sid and sid in seen_ids:
            continue
        if title and title in pinned_titles:
            continue
        merged.append(item)
        if sid:
            seen_ids.add(sid)

    return merged[:limit] if limit else merged


def _resolve_supplement_playback(sup):
    sumit = _fetch_sumit_song(sup.get("saavnUrl"))
    if not sumit:
        return None
    stream = _best_sumit_stream(sumit)
    if not stream:
        return None

    saavn_id = _saavn_id_from_url(sumit.get("url")) or sup.get("saavnId")
    images = sumit.get("image") or []
    image_url = images[-1].get("url") if images else None
    artists = sumit.get("artists", {}).get("primary") or []
    artist = ", ".join(a["name"] for a in artists if a.get("name")) or sup.get("artist", "")

    meta = _supplement_search_item(sup)
    meta.update({
        "saavnId": saavn_id,
        "id": f"saavn-{saavn_id}",
        "playUrl": f"/api/music/play/{saavn_id}",
        "artist": artist or meta["artist"],
        "album": sup.get("album") or (sumit.get("album") or {}).get("name", meta["album"]),
        "durationMs": int((sumit.get("duration") or 0) * 1000),
        "imageUrl": image_url or meta.get("imageUrl"),
        "audioUrl": stream,
        "previewUrl": stream,
    })
    return meta


def _score_match(query, candidate):
    q = _normalize_name(query)
    c = _normalize_name(candidate)
    if not q or not c:
        return 0
    if q == c:
        return 100
    if q in c or c in q:
        return 80
    q_words = set(re.findall(r"[a-z0-9]+", query.lower()))
    c_words = set(re.findall(r"[a-z0-9]+", candidate.lower()))
    if q_words and q_words <= c_words:
        return 70
    return len(q_words & c_words) * 15


_QUERY_STOP = {
    "of", "the", "a", "an", "and", "or", "to", "in", "on", "for", "with", "from",
    "by", "is", "it", "my", "your", "me", "we", "our",
}


def _query_tokens(query: str) -> set:
    cleaned = SEARCH_FILLER_RE.sub(" ", (query or "").lower())
    return {
        w for w in re.findall(r"[a-z0-9]+", cleaned)
        if len(w) > 1 and w not in _QUERY_STOP
    }


def _author_tokens(author: str) -> set:
    return {w for w in re.findall(r"[a-z0-9]+", (author or "").lower()) if len(w) > 1}


def _track_is_relevant(track, query="", artist=None, genre=None, title_hint=None) -> bool:
    """Hard gate: drop tracks that don't actually match the typed query."""
    if not query:
        return True
    title = _clean(getattr(track, "title", "") or "")
    author = _clean(getattr(track, "author", "") or "")
    album = _clean(getattr(track, "albumName", "") or "")
    base_title = re.sub(r"\s*\(.*", "", title).strip()
    blob = f"{title} {author} {album}".lower()
    blob_words = set(re.findall(r"[a-z0-9]+", blob))
    q_words = _query_tokens(query)

    if artist:
        a_words = _query_tokens(artist)
        author_words = _author_tokens(author)
        artist_in_credits = bool(a_words & author_words) or _score_match(artist, author) >= 35
        artist_in_blob = bool(a_words) and any(w in blob for w in a_words)
        exact_title = bool(title_hint) and _score_match(title_hint, base_title) >= 85

        if title_hint:
            # Song + singer: title must match; singer credit preferred (music-director credits OK)
            title_q = _query_tokens(title_hint)
            t_words = _query_tokens(base_title)
            need = max(1, (len(title_q) + 1) // 2)
            title_ok = (
                len(title_q & t_words) >= need
                or _score_match(title_hint, base_title) >= 50
            )
            if not title_ok:
                return False
            if not (artist_in_credits or artist_in_blob or exact_title):
                return False
            return True

        # Artist / genre+artist — require singer to appear in credits or metadata
        if not (artist_in_credits or artist_in_blob):
            return False
        return True

    # Genre-only browse (e.g. "bhakti songs") — don't require the word "bhakti" in every title
    if genre and not title_hint:
        synonyms = GENRE_GROUPS.get(genre, (genre,))
        if any(re.search(rf"\b{re.escape(s)}\b", blob) for s in synonyms):
            return True
        if genre == "bhakti" and any(
            w in blob for w in ("hanuman", "krishna", "ram ", "shiv", "aarti", "chalisa", "bhagwan", "bhajan")
        ):
            return True
        # Still allow strong title hits from the broadened search
        if _score_match(query, base_title) >= 50 or _score_match(query, author) >= 50:
            return True

    if not q_words:
        return True

    # Strong title hit — exact normalized title only (not "Kesariya…" folk lookalikes)
    norm_q = _normalize_name(query)
    norm_base = _normalize_name(base_title)
    if norm_q and norm_base and norm_q == norm_base:
        return True
    if re.match(rf"^{re.escape(query.strip())}\s*\(", title.strip(), re.I):
        return True
    if _score_match(query, author) >= 70 and len(q_words) >= 2:
        return True

    overlap = q_words & blob_words
    if len(q_words) == 1:
        w = next(iter(q_words))
        base_l = base_title.lower().strip()
        # Exact title (or "Title (From …)") — plus titles that start with the
        # typed word ("Dilbar Mere", "Dilbar Dilbar"): real songs people may
        # mean. Ranking keeps exact matches on top, so junk stays at the end.
        if base_l == w or base_l.startswith(w + " (") or base_l.startswith(w + " "):
            return True
        if _normalize_name(w) == _normalize_name(base_title):
            return True
        return w in author.lower()

    # Multi-word free text: prefer exact titles, not "Tum Hi Ho Bandhu" for "Tum Hi Ho"
    title_score = max(_score_match(query, base_title), _score_match(query, title))
    title_tokens = _query_tokens(base_title)
    ratio = len(overlap) / len(q_words)
    q_l = re.sub(r"\s+", " ", SEARCH_FILLER_RE.sub(" ", query.lower())).strip()
    base_l = base_title.lower().strip()
    if base_l == q_l or base_l.startswith(q_l + " ("):
        return True
    # Official longer titles that begin with the typed phrase
    # ("Arabic Kuthu - Halamithi Habibo", "Lag Ja Gale Se Phir") are the
    # song itself — ranking sorts them, the gate must not delete them.
    if base_l.startswith(q_l + " ") and title_score >= 55:
        return True
    if _squash_title(base_title).startswith(_squash_title(q_l)) and title_score >= 55:
        return True
    if title_score >= 90:
        return True
    # All query tokens in title, title isn't longer, and fuzzy title score is strong
    if q_words <= title_tokens and len(title_tokens) <= len(q_words) and title_score >= 70:
        return True
    if _score_match(query, author) >= 80 and ratio >= 0.7 and title_score >= 60:
        return True
    return False


def _item_is_relevant(item: dict, query="", artist=None, genre=None, title_hint=None) -> bool:
    """Same relevance gate for already-formatted song dicts."""
    class _T:
        pass

    t = _T()
    t.title = item.get("songName") or ""
    t.author = item.get("artist") or ""
    t.albumName = item.get("album") or item.get("movie") or ""
    return _track_is_relevant(t, query=query, artist=artist, genre=genre, title_hint=title_hint)


def _squash_title(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def _tokens_fuzzy_eq(a: str, b: str) -> bool:
    if a == b:
        return True
    # One-char spelling wobble only: "ja" ~ "jaa" (not "dil" ~ "dilbar")
    return (
        abs(len(a) - len(b)) <= 1
        and min(len(a), len(b)) >= 2
        and (a.startswith(b) or b.startswith(a))
    )


def _title_match_tier(base_title: str, rank_core: str) -> int:
    """2 = exact title (incl. one-word spellings like "Buttabomma" and
    dash-suffix titles), 1 = longer official title that starts with the
    typed multi-word title ("Lag Ja Gale Se Phir"), 0 = no title match."""
    if not base_title or not rank_core:
        return 0
    if _normalize_title(base_title) == _normalize_title(rank_core):
        return 2
    btoks = re.findall(r"[a-z0-9]+", base_title.lower())
    ctoks = re.findall(r"[a-z0-9]+", rank_core.lower())
    if not btoks or not ctoks:
        return 0
    if len(btoks) == len(ctoks) and all(
        _tokens_fuzzy_eq(a, b) for a, b in zip(btoks, ctoks)
    ):
        return 2
    # Extended titles only count for multi-word queries — for one word,
    # "Dilbar Mere" is a different song from "Dilbar", not the original.
    if len(ctoks) >= 2 and len(btoks) > len(ctoks) and all(
        _tokens_fuzzy_eq(a, b) for a, b in zip(btoks, ctoks)
    ):
        return 1
    sq_b, sq_c = _squash_title(base_title), _squash_title(rank_core)
    if len(ctoks) >= 2 and sq_c and len(sq_b) > len(sq_c) and sq_b.startswith(sq_c):
        return 1
    return 0


def _rank_track(track, query="", artist=None, movie=None, genre=None, title_hint=None):
    title = _clean(track.title)
    author = _clean(track.author)
    album = _clean(track.albumName)
    base_title = re.sub(r"\s*\(.*", "", title).strip()
    blob = f"{title} {author} {album}".lower()
    rank_query = title_hint or query

    score = 0
    score += _score_match(rank_query, base_title) * 3
    score += _score_match(rank_query, title) * 2
    score += _score_match(query, author)
    album_match = _score_match(query, album)
    if album_match and _normalize_title(album) == _normalize_title(base_title):
        # Self-titled single (album repeats the song name): not extra proof —
        # it used to outrank the famous movie/original version of the song.
        album_match = int(album_match * 0.35)
    score += int(album_match * 0.4)

    # Exact-title tier (Spotify behaviour): the exact song the user typed
    # beats partial/lookalike titles, and among exact matches the famous,
    # official original recording beats obscure same-name singles.
    rank_core = _clean(SEARCH_FILLER_RE.sub(" ", rank_query or "")).strip()
    # Alt takes ("Punjabi Version", "Female Version"…) are not the original,
    # even though their base title matches — no exact-tier boost for them.
    # Any lofi/remix/sped-up/unplugged/cover take loses the exact tier —
    # "(Sped Up)" must not ride the original's title match to the top.
    is_alt_version = bool(BAD_VERSION.search(title)) and "taylor" not in title.lower()
    tier = _title_match_tier(base_title, rank_core) if not is_alt_version else 0
    if tier:
        score += 120
        if tier == 1:
            # Longer official title ("Lag Ja Gale Se Phir") loses fuzzy
            # title points to the short typed name — hand them back for
            # the canonical famous recording so the original wins.
            if _is_famous_artist(author):
                dilution = (100 - _score_match(rank_query, base_title)) * 3 + (
                    100 - _score_match(rank_query, title)
                ) * 2
                score += max(0, min(dilution, 120))
            else:
                score += 30
        if re.search(r"\(from\b", title, re.I):
            score += 30  # "Title (From <Movie>)" = the official film version
        if _is_famous_artist(author):
            score += 60

    q_words = _query_tokens(query)
    blob_words = set(re.findall(r"[a-z0-9]+", blob))
    if q_words:
        # One-word spellings ("Buttabomma") must still count both typed
        # words as title hits, or junk spaced titles outscore the original.
        title_squash = _squash_title(base_title)
        hits = {
            w
            for w in q_words
            if w in blob_words or (len(w) >= 4 and w in title_squash)
        }
        overlap = len(hits) / len(q_words)
        score += int(overlap * 100)
        if hits == q_words:
            score += 50

    artist_hit = False
    if artist:
        artist_score = _score_match(artist, author)
        if artist_score >= 40:
            score += 100
            artist_hit = True
        elif artist_score >= 20:
            score += 40
            artist_hit = True
        else:
            score -= 80
    elif not genre and _is_top_singer(author):
        score += 8

    if title_hint:
        score += _score_match(title_hint, base_title) * 2

    if genre:
        synonyms = GENRE_GROUPS.get(genre, (genre,))
        if any(re.search(rf"\b{re.escape(s)}\b", blob) for s in synonyms):
            score += 55
        elif genre == "bhakti" and any(
            w in blob for w in ("hanuman", "krishna", "ram ", "shiv", "aarti", "chalisa", "bhagwan", "god ")
        ):
            score += 35

    if movie:
        score += max(
            _score_match(movie, album),
            _score_match(movie, _movie_from_album(album)),
        )

    if BAD_VERSION.search(title):
        score -= 120
    # Recreation albums announce themselves ("Pehla Nasha Once Again") —
    # the original movie OST recording should outrank the remake.
    if re.search(r"\b(once again|recreated|revisited)\b", album, re.I):
        score -= 30
    if COMPILATION.search(album):
        score -= 35

    movie_name = _movie_from_album(album)
    if movie_name and not COMPILATION.search(album) and not genre and not title_hint:
        score += 15
    if album and _score_match(base_title, album) < 30 and not COMPILATION.search(album):
        score += 10
    if "aashiqui" in album.lower() or album.lower() == movie.lower() if movie else False:
        score += 20

    if track.duration_ms and track.duration_ms >= 150000:
        score += 15
    elif track.duration_ms and track.duration_ms < 60000:
        score -= 40

    if author and not COMPILATION.search(album):
        score += 5
    if artist_hit:
        score += 15

    return score


def _probe_stream_url(url: str) -> bool:
    """Quick check that a CDN stream URL is reachable (not a dead 320/404)."""
    if not url:
        return False
    try:
        resp = requests.head(url, timeout=4, allow_redirects=True)
        if resp.status_code < 400:
            return True
        # Some CDNs reject HEAD — try a tiny ranged GET
        resp = requests.get(url, headers={"Range": "bytes=0-1"}, timeout=5, stream=True)
        ok = resp.status_code < 400
        resp.close()
        return ok
    except Exception:
        return False


def _stream_url(track):
    if not track.encryptedMediaUrl:
        return None
    candidates = []
    for quality in ("320kbps", "160kbps", "96kbps", "48kbps"):
        url = get_direct_url(track.encryptedMediaUrl, quality=quality)
        if url and url not in candidates:
            candidates.append(url)
    if not candidates:
        return None
    for url in candidates:
        if _probe_stream_url(url):
            return url
    # Last resort: return best decrypt even if probe failed (CDN may block HEAD)
    return candidates[0]


def _format_track_meta(track, mood="NEUTRAL", language="English", movie=""):
    album = _clean(track.albumName)
    movie_name = movie or _movie_from_album(album)
    detected = _detect_language_from_blob(
        _blob_for_language_detect(
            getattr(track, "artworkUrl", None),
            album,
            getattr(track, "title", None),
            getattr(track, "author", None),
            getattr(track, "uri", None),
        )
    )
    return {
        "id": f"saavn-{track.identifier}",
        "songName": _clean(track.title),
        "artist": _clean(track.author),
        "album": album,
        "movie": movie_name,
        "mood": mood,
        # Prefer detected language so cross-language search isn't stamped as home language
        "language": detected or _normalize_language_scope(language) or "Global",
        "imageUrl": _upgrade_image_url(track.artworkUrl or track.artistArtworkUrl or ""),
        "source": "saavn",
        "durationMs": track.duration_ms,
        "saavnId": track.identifier,
        "albumUrl": track.albumUrl,
        "artistUrl": track.artistUrl,
        "playUrl": f"/api/music/play/{track.identifier}",
    }


def _resolve_via_search_fallback(saavn_id, song_name="", artist=""):
    """When a track id fails, find another playable recording of the SAME song only."""
    if not song_name:
        return None
    queries = []
    if song_name and artist:
        queries.append(f"{song_name} {artist}")
    queries.append(song_name)
    if artist and song_name:
        queries.append(f"{artist} {song_name}")
    for q in queries:
        try:
            tracks = _raw_search(q, language=None, limit=12)
        except Exception:
            continue
        for track in tracks:
            tid = getattr(track, "identifier", None)
            if tid == saavn_id:
                continue
            title = _clean(getattr(track, "title", "") or "")
            if not _titles_match_same_song(song_name, title):
                continue
            stream = _stream_url(track)
            if not stream:
                continue
            meta = _format_track_meta(track)
            meta["audioUrl"] = stream
            meta["previewUrl"] = stream
            meta["imageUrl"] = _upgrade_image_url(meta.get("imageUrl") or "")
            return meta
    return None


def resolve_playback(saavn_id, expected_title: str = None):
    """Resolve stream for this exact saavn id. Never swap in an unrelated song."""
    if not saavn_id:
        return None

    cache_key = f"{saavn_id}|{(expected_title or '').lower()}"
    cached = _playback_cache.get(cache_key) or _playback_cache.get(saavn_id)
    if cached and cached[0] > time.time():
        meta = dict(cached[1])
        if expected_title and meta.get("songName"):
            if not _titles_match_same_song(expected_title, meta.get("songName") or ""):
                pass  # fall through to re-resolve
            else:
                return meta
        else:
            return meta

    meta = None
    track_title = ""
    track_artist = ""
    try:
        track = _get_client().get_track_by_id(saavn_id)
        track_title = _clean(getattr(track, "title", "") or "")
        track_artist = _clean(getattr(track, "author", "") or "")
        # If caller said which song they clicked, refuse mismatched ids
        if expected_title and track_title and not _titles_match_same_song(expected_title, track_title):
            meta = _resolve_via_search_fallback(
                saavn_id, song_name=expected_title, artist=track_artist
            )
        else:
            stream = _stream_url(track)
            if stream:
                meta = _format_track_meta(track)
                meta["audioUrl"] = stream
                meta["previewUrl"] = stream
                # Always prefer official album art for this exact id
                official = _fetch_official_song_meta([saavn_id]).get(saavn_id)
                if official and official.get("imageUrl"):
                    meta["imageUrl"] = official["imageUrl"]
                    if official.get("album"):
                        meta["album"] = official["album"]
                    if official.get("movie"):
                        meta["movie"] = official["movie"]
                else:
                    meta["imageUrl"] = _upgrade_image_url(meta.get("imageUrl") or "")
    except Exception:
        pass

    if not meta:
        sup = _supplement_by_id(saavn_id)
        if sup:
            # Only use supplement if title matches what user selected
            if not expected_title or _titles_match_same_song(
                expected_title, sup.get("songName") or ""
            ):
                meta = _resolve_supplement_playback(sup)
            if not meta:
                meta = _resolve_via_search_fallback(
                    saavn_id,
                    song_name=expected_title or sup.get("songName", ""),
                    artist=sup.get("artist", ""),
                )

    if not meta:
        meta = _resolve_via_search_fallback(
            saavn_id,
            song_name=expected_title or track_title,
            artist=track_artist,
        )

    if meta:
        # Final safety: never return a different song than requested
        if expected_title and meta.get("songName"):
            if not _titles_match_same_song(expected_title, meta.get("songName") or ""):
                return None
        meta["imageUrl"] = _upgrade_image_url(meta.get("imageUrl") or "")
        _playback_cache[cache_key] = (time.time() + PLAYBACK_CACHE_TTL, meta)
        _playback_cache[saavn_id] = (time.time() + PLAYBACK_CACHE_TTL, meta)
    return meta


def prefill_playlist_streams(playlist, count=3):
    """Resolve stream URLs for the first tracks so playback starts instantly."""
    if not playlist:
        return playlist

    out = [dict(item) for item in playlist]
    jobs = []
    for idx, item in enumerate(out[:count]):
        if item.get("audioUrl"):
            continue
        sid = item.get("saavnId")
        if sid:
            jobs.append((idx, sid))

    if not jobs:
        return out

    with ThreadPoolExecutor(max_workers=min(len(jobs), 4)) as pool:
        futures = {pool.submit(resolve_playback, sid): idx for idx, sid in jobs}
        for future in as_completed(futures):
            idx = futures[future]
            try:
                resolved = future.result()
            except Exception:
                continue
            if resolved and resolved.get("audioUrl"):
                out[idx]["audioUrl"] = resolved["audioUrl"]
                out[idx]["previewUrl"] = resolved["audioUrl"]
    return out


def _rank_and_format(
    tracks,
    query="",
    language="English",
    mood="NEUTRAL",
    movie="",
    artist=None,
    genre=None,
    title_hint=None,
    limit=50,
    strict_language=False,
    strict_match=False,
    dedupe_titles=True,
    min_score_override=None,
):
    scored = []
    # Prefer real matches over padding with weak popular tracks
    if min_score_override is not None:
        min_score = min_score_override
    elif strict_match:
        min_score = 35 if (artist or title_hint) else (25 if len(_query_tokens(query)) >= 2 else 28)
    else:
        min_score = 8 if artist else (12 if (genre or len(_query_tokens(query)) >= 2) else 16)
    for pool_idx, track in enumerate(tracks):
        lang_ok = True
        if language and language != "Global":
            lang_ok = _track_matches_language(track, language)
            if strict_language and not lang_ok:
                continue
        if strict_match and query and not _track_is_relevant(
            track, query=query, artist=artist, genre=genre, title_hint=title_hint
        ):
            continue
        score = _rank_track(
            track,
            query=query,
            artist=artist,
            movie=movie,
            genre=genre,
            title_hint=title_hint,
        )
        if lang_ok and language and language != "Global":
            score += 20  # soft prefer home language, don't hide correct matches
        # JioSaavn returns popular/original recordings first — keep a gentle
        # trace of that upstream order as a tiebreaker among near-equal scores.
        score += max(0, 36 - pool_idx)
        if score < min_score and query:
            continue
        scored.append((score, track))

    scored.sort(key=lambda x: x[0], reverse=True)

    out = []
    seen_ids = set()
    seen_titles = set()

    for _, track in scored:
        title = _clean(track.title)
        # Lofi/remix/unplugged versions are NOT deleted (Spotify lists every
        # version) — _rank_track's BAD_VERSION penalty sinks them below the
        # original recording instead.
        sid = track.identifier
        stitle = _normalize_title(track.title)
        if sid in seen_ids:
            continue
        # Same song name by different singers are different songs (Spotify
        # shows them all) — collapse only true duplicates: same title AND
        # same lead singer (e.g. one recording listed on two albums).
        dedupe_key = (
            f"{stitle}|{_primary_artist(_clean(track.author))}" if stitle else ""
        )
        if dedupe_titles and dedupe_key and dedupe_key in seen_titles:
            continue
        formatted = _format_track_meta(track, mood=mood, language=language, movie=movie)
        seen_ids.add(sid)
        if dedupe_key:
            seen_titles.add(dedupe_key)
        out.append(formatted)
        if len(out) >= limit:
            break
    return out


def _expand_via_recommendations(seed_tracks, limit=80, max_seeds=8):
    """Grow thin search pages into fuller dynamic lists via related tracks."""
    if not seed_tracks or limit <= 0:
        return []
    client = _get_client()
    seeds = []
    seen_seeds = set()
    for track in seed_tracks:
        sid = getattr(track, "identifier", None)
        if not sid or sid in seen_seeds:
            continue
        seen_seeds.add(sid)
        seeds.append(sid)
        if len(seeds) >= max_seeds:
            break

    expanded = []
    seen = set(seen_seeds)

    def _pull(sid):
        try:
            return list(client.get_recommendations(sid, limit=min(50, max(limit // 2, 20))) or [])
        except Exception:
            return []

    with ThreadPoolExecutor(max_workers=min(len(seeds), 6) or 1) as pool:
        for future in as_completed([pool.submit(_pull, sid) for sid in seeds]):
            try:
                recs = future.result(timeout=RAW_SEARCH_TIMEOUT)
            except Exception:
                continue
            for track in recs:
                tid = getattr(track, "identifier", None)
                if not tid or tid in seen:
                    continue
                seen.add(tid)
                expanded.append(track)
                if len(expanded) >= limit:
                    return expanded
    return expanded


def _language_from_query(query: str):
    """Map 'hindi songs' / 'tamil' → Language key for catalog browse."""
    raw = (query or "").strip()
    if not raw:
        return None
    name = re.sub(r"\s+songs?$", "", raw, flags=re.I).strip()
    name = SEARCH_FILLER_RE.sub(" ", name)
    name = re.sub(r"\s+", " ", name).strip()
    if not name:
        return None
    lower = name.lower()
    for key, term in LANGUAGE_TERMS.items():
        if lower == key.lower() or lower == term.lower() or lower == term.split()[0].lower():
            return key
    return None


def _raw_search(term, language=None, limit=50):
    lang = _normalize_language_scope(language)
    cache_key = f"raw:v2:{lang or 'global'}:{limit}:{term.strip().lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        return list(cached)

    def _run():
        client = _get_client()
        items = []
        seen = set()

        def absorb(search_term):
            if not search_term or not str(search_term).strip():
                return
            try:
                for track in client.search(str(search_term).strip()):
                    if track.identifier in seen:
                        continue
                    seen.add(track.identifier)
                    items.append(track)
                    if len(items) >= limit:
                        return
            except Exception:
                pass

        # Global-first: any-language matches for the typed query
        absorb(term)
        # Soft prefer home language as extra candidates (never the only pool)
        if lang:
            scoped = _with_language(term, lang)
            if scoped.strip().lower() != term.strip().lower():
                absorb(scoped)
        return items

    # Run inline — never nest SEARCH_POOL submits (deadlocks under parallel search).
    try:
        with ThreadPoolExecutor(max_workers=1) as solo:
            items = solo.submit(_run).result(timeout=RAW_SEARCH_TIMEOUT)
    except Exception:
        stale = _search_cache_get_stale(cache_key)
        return list(stale) if stale is not None else []

    _search_cache_set(cache_key, items)
    return items


def _collect_search_tracks(query, language=None, artist=None, movie=None, genre=None, limit=60):
    q = query.strip()
    intent = parse_search_intent(q)
    artist = artist or intent.get("artist")
    genre = genre or intent.get("genre")
    genre_word = intent.get("genre_word")

    variants = [
        q,
        intent.get("core") or q,
        f"{q} song",
        f"{q} full song",
        f"{q} official",
    ]
    if artist and genre_word:
        variants = [
            f"{artist} {genre_word}",
            f"{genre_word} {artist}",
            f"{artist} {genre_word} songs",
            f"{artist} bhajan" if genre == "bhakti" else f"{artist} {genre_word}",
            artist,
            q,
        ] + variants
    elif artist:
        variants.extend([f"{artist} songs", f"{q} {artist}", f"{artist} {q}", artist])
    elif genre_word:
        variants.extend([
            f"{genre_word} songs",
            f"{genre_word} hindi songs" if (language or "").lower() == "hindi" else f"{genre_word} music",
        ])
        if genre == "bhakti":
            variants.extend(["bhajan songs", "devotional bhajan", "bhakti bhajan"])
    if movie:
        variants.extend([f"{q} {movie}", f"{movie} {q} songs", f"{q} movie song"])
    if "song" not in q.lower():
        variants.append(f"{q} songs")
    if language:
        lang = LANGUAGE_TERMS.get(language, language.lower())
        variants.append(f"{q} {lang}")
    else:
        variants.extend([
            f"{q} songs",
            f"{q} music",
            f"{q} official audio",
        ])

    # Dedupe variants while preserving order
    seen_terms = set()
    ordered = []
    for term in variants:
        key = (term or "").strip().lower()
        if not key or key in seen_terms:
            continue
        seen_terms.add(key)
        ordered.append(term.strip())

    merged = []
    seen = set()
    for term in ordered:
        for track in _raw_search(term, language=language, limit=limit):
            if track.identifier not in seen:
                seen.add(track.identifier)
                merged.append(track)
            if len(merged) >= limit:
                return merged
    return merged


def _best_album_url(query, tracks):
    if not tracks:
        return None, None

    best_url = None
    best_name = None
    best_score = 0
    seen = set()

    for track in tracks:
        url = track.albumUrl
        name = _clean(track.albumName)
        if not url or url in seen:
            continue
        seen.add(url)
        score = _score_match(query, name)
        movie = _movie_from_album(name)
        if movie:
            score = max(score, _score_match(query, movie))
        if COMPILATION.search(name):
            score -= 20
        if score > best_score:
            best_score = score
            best_url = url
            best_name = movie or name

    if best_score < 40:
        return None, None
    return best_url, best_name


def _native_search_albums(query: str, limit: int = 12) -> list:
    """Live Saavn album/film soundtrack search."""
    q = (query or "").strip()
    if not q:
        return []
    try:
        resp = requests.get(
            SAAVN_NATIVE_API,
            params={
                "__call": "search.getAlbumResults",
                "q": q,
                "p": 1,
                "n": min(max(limit, 5), 20),
                "api_version": 4,
                "_format": "json",
                "_marker": 0,
            },
            headers=_NATIVE_HEADERS,
            timeout=RAW_SEARCH_TIMEOUT,
        )
        data = resp.json() or {}
        rows = data.get("results") or data.get("data") or []
        if isinstance(rows, dict):
            rows = rows.get("results") or []
        return [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []
    except Exception:
        return []


def _score_movie_album_row(query: str, row: dict, language=None) -> int:
    title = _clean(row.get("title") or row.get("album") or "")
    if not title:
        return -999
    lang = (row.get("language") or "").strip().lower()
    mi = row.get("more_info") or {}
    try:
        song_count = int(mi.get("song_count") or row.get("song_count") or 0)
    except (TypeError, ValueError):
        song_count = 0
    movie = _movie_from_album(title) or title
    score = max(_score_match(query, title), _score_match(query, movie))
    qn = _normalize_name(query)
    tn = _normalize_name(movie)
    an = _normalize_name(title)
    if qn and tn == qn:
        score += 45
    elif qn and (tn.startswith(qn) or qn.startswith(tn)):
        score += 25
    if qn and an.startswith(qn):
        score += 10
    if song_count >= 8:
        score += 40
    elif song_count >= 4:
        score += 25
    elif song_count <= 1:
        score -= 35
    tl = title.lower()
    if "original motion picture" in tl or "soundtrack" in tl or "deluxe" in tl:
        score += 18
    if re.search(r"\bfrom\b", tl) and song_count <= 2:
        score -= 40
    if COMPILATION.search(title):
        score -= 45
    want = (language or "").strip().lower()
    indian = {x.lower() for x in INDIAN_LANGUAGES}
    if want in ("", "global", "indian") or want in indian or want == "hindi":
        if lang in indian or lang == "hindi":
            score += 35
        elif lang == "english" and (want in indian or want in ("", "hindi", "indian")):
            score -= 45
    elif want and lang == want:
        score += 30
    return score


def _best_native_movie_album(query: str, language=None):
    """Pick the real film OST album (not a random English single)."""
    terms = [query]
    want = (language or "").strip().lower()
    indian = {x.lower() for x in INDIAN_LANGUAGES}
    if want in indian or want in ("", "hindi", "indian", "global"):
        terms.extend([f"{query} hindi", f"{query} movie"])
    elif want:
        terms.append(f"{query} {want}")

    best = None
    best_score = 0
    seen = set()
    for term in terms:
        for row in _native_search_albums(term, limit=12):
            url = row.get("perma_url") or row.get("url") or ""
            if not url or url in seen:
                continue
            seen.add(url)
            score = _score_movie_album_row(query, row, language=language)
            if score > best_score:
                best_score = score
                title = _clean(row.get("title") or "")
                best = (url, _movie_from_album(title) or title, best_score)

    if not best or best_score < 50:
        return None, None
    return best[0], best[1]


def get_album_songs(album_url, language=None, movie="", limit=50):
    if not album_url:
        return []
    try:
        album = _get_client().get_album_by_url(album_url)
        movie_name = movie or _clean(album.name)
        items = _rank_and_format(
            album.tracks,
            query=movie_name,
            language=language,
            movie=movie_name,
            limit=limit,
        )
        # Official per-track album art for every soundtrack song
        items = _ensure_song_images(items)
        for song in items:
            song["movie"] = song.get("movie") or movie_name
            if not song.get("album"):
                song["album"] = movie_name
        return items
    except Exception:
        return []


def get_movie_songs(movie_name, language=None, limit=50):
    """Full movie / film soundtrack with each track's correct album photo."""
    query = movie_name.strip()
    cache_key = f"movie:v4:{language}:{limit}:{query.lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        songs, name = cached
        return _ensure_song_images(list(songs)), name

    album_name = query
    songs = []

    # 1) Native album search — prefers full Indian film OSTs over English singles
    album_url, found_name = _best_native_movie_album(query, language=language)
    if album_url:
        songs = get_album_songs(
            album_url, language=language, movie=found_name or query, limit=limit
        )
        if songs:
            album_name = found_name or query

    # 2) Plugin track search → album URL (older path)
    if not songs:
        for term in [f"{query} movie songs", f"{query} songs", query]:
            tracks = _raw_search(term, language=language, limit=25)
            album_url, found_name = _best_album_url(query, tracks)
            if album_url:
                songs = get_album_songs(
                    album_url, language=language, movie=found_name or query, limit=limit
                )
                if songs:
                    album_name = found_name or query
                    break

    # 3) Native song search — keep only rows that belong to this movie/album
    if not songs:
        native_items, _ = native_saavn_search(
            f"{query} songs", page=1, limit=min(limit, 50), resolve_images=False
        )
        qn = _normalize_title(query)
        filtered = []
        for item in native_items:
            alb = item.get("album") or ""
            movie = item.get("movie") or ""
            if qn and (
                qn in _normalize_title(alb)
                or qn in _normalize_title(movie)
                or _normalize_title(_movie_from_album(alb)) == qn
            ):
                filtered.append(item)
        songs = filtered
        if songs:
            album_name = query

    if not songs:
        tracks = _collect_search_tracks(query, language=language, movie=query, limit=min(limit, 30))
        songs = _rank_and_format(
            tracks, query=query, language=language or "English", movie=query, limit=limit
        )

    supplements = _match_supplements(movie=album_name)
    songs = _merge_supplement_items(songs, supplements, limit=limit)
    songs = _ensure_song_images(songs[:limit])
    for song in songs:
        song["movie"] = song.get("movie") or album_name
        if not song.get("album"):
            song["album"] = album_name
        sid = song.get("saavnId")
        if sid:
            song["id"] = f"saavn-{sid}"
            song["playUrl"] = f"/api/music/play/{sid}"

    result = (songs, album_name)
    if songs:
        _search_cache_set(cache_key, result, ttl=max(SEARCH_CACHE_TTL, 1800))
    return songs, album_name


def get_artist_songs(artist_name, language=None, limit=50, hero=False):
    name = artist_name.strip()
    cache_key = f"artist:v8:{hero}:{language}:{limit}:{name.lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        songs, artist = cached
        return list(songs), artist

    if hero:
        songs, artist = _get_hero_songs(name, language=language, limit=limit)
    else:
        songs, artist = _get_artist_songs_fast(name, language=language, limit=limit)

    if songs:
        _search_cache_set(cache_key, (songs, artist))
    return songs, artist


def _get_artist_songs_fast(artist_name, language=None, limit=50):
    """Full-ish artist catalog without hanging the API (plugin search pages are tiny)."""
    name = artist_name.strip()
    want = max(limit, 80)
    all_tracks = []
    seen = set()
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")

    def absorb(tracks, require_artist=True, min_author_score=25):
        for track in tracks:
            tid = getattr(track, "identifier", None)
            if not tid or tid in seen:
                continue
            if require_artist:
                author = _clean(getattr(track, "author", "") or "")
                url = (getattr(track, "artistUrl", None) or getattr(track, "uri", "") or "").lower()
                credited = (
                    (author and (_score_match(name, author) >= min_author_score or name.lower() in author.lower()))
                    or (slug and slug in url)
                )
                if not credited:
                    continue
            seen.add(tid)
            all_tracks.append(track)

    query_terms = [
        f"{name} songs",
        f"{name} hits",
        name,
        f"best of {name}",
        f"{name} top songs",
        f"{name} romantic songs",
        f"{name} new songs",
    ]
    raw_hits = []
    futures = [SEARCH_POOL.submit(_raw_search, term, None, 30) for term in query_terms if term]
    for future in as_completed(futures):
        try:
            batch = future.result(timeout=RAW_SEARCH_TIMEOUT + 2) or []
            raw_hits.extend(batch)
            absorb(batch, require_artist=True)
        except Exception:
            continue

    # Find artist page from any search hit (author field is often the composer)
    best_url = None
    best_score = 0
    for track in raw_hits:
        url = getattr(track, "artistUrl", None) or ""
        if not url:
            continue
        score = _score_match(name, _clean(getattr(track, "author", "") or ""))
        if slug and slug in url.lower():
            score += 100
        if score > best_score:
            best_score = score
            best_url = url

    if best_url and best_score >= 30:
        try:
            artist = _get_client().get_artist_by_url(best_url)
            absorb(list(getattr(artist, "tracks", None) or []), require_artist=False)
        except Exception:
            pass

    # Grow to fuller dynamic lists — capped so the UI stays snappy
    if all_tracks and len(seen) < want:
        absorb(
            _expand_via_recommendations(all_tracks, limit=min(want, 100), max_seeds=6),
            require_artist=True,
            min_author_score=18,
        )
        title_terms = []
        for track in all_tracks[:16]:
            title = _clean(getattr(track, "title", "") or "")
            title = re.sub(r"\s*\(from.*", "", title, flags=re.I).strip()
            if title and len(title) >= 3:
                title_terms.append(f"{title} {name}")
        terms = list(dict.fromkeys(title_terms))[:12]
        title_futures = [SEARCH_POOL.submit(_raw_search, term, None, 20) for term in terms]
        for future in as_completed(title_futures):
            try:
                absorb(future.result(timeout=RAW_SEARCH_TIMEOUT + 2), require_artist=True, min_author_score=15)
            except Exception:
                continue

    # Artist-page rows often list composer as author — don't drop them on -80 penalty
    songs = _rank_and_format(
        all_tracks,
        query=name,
        language=language or "Global",
        artist=name,
        limit=want,
        strict_match=False,
        dedupe_titles=True,
        min_score_override=-200,
    )
    return songs, name


def _get_hero_songs(hero_name, language=None, limit=50):
    name = hero_name.strip()
    want = max(limit, 60)
    all_tracks = []
    seen = set()
    for term in [f"{name} movie songs", f"{name} songs", f"{name} hits", name]:
        for track in _raw_search(term, language=language, limit=50):
            if track.identifier not in seen:
                seen.add(track.identifier)
                all_tracks.append(track)

    songs = _rank_and_format(
        all_tracks, query=name, language=language or "Global", limit=want, strict_match=False
    )
    return songs, name


def search_saavn(
    query,
    language=None,
    limit=50,
    artist=None,
    genre=None,
    title_hint=None,
    prefer_language=None,
):
    q = query.strip()
    intent = parse_search_intent(q)
    artist = artist or intent.get("artist")
    genre = genre or intent.get("genre")
    title_hint = title_hint or intent.get("title")
    # Fetch worldwide; soft-rank with prefer_language (home language)
    fetch_lang = _normalize_language_scope(language)
    rank_lang = _normalize_language_scope(prefer_language) or fetch_lang or "Global"
    want = max(limit, 40)
    tracks = _collect_search_tracks(
        q, language=fetch_lang, artist=artist, genre=genre, limit=max(want * 4, 120)
    )
    extra_terms = [
        f"{q} audio",
        f"{q} original",
        f"{q} video song",
        f"{q} songs",
        f"{q} hits",
        f"best {q}",
    ]
    if artist and title_hint:
        extra_terms = [
            f"{title_hint} {artist}",
            f"{artist} {title_hint}",
            title_hint,
            f"{title_hint} song",
        ] + extra_terms
    elif artist and genre:
        gw = intent.get("genre_word") or genre
        extra_terms.extend([f"{artist} {gw}", f"{gw} {artist} songs"])
    seen = {t.identifier for t in tracks}
    # Widen the pool with JioSaavn's own paginated search so the original
    # recording is always a candidate (plugin search alone returns ~10).
    for track in _native_pool_tracks(q):
        if track.identifier not in seen:
            seen.add(track.identifier)
            tracks.append(track)
    for term in extra_terms:
        for track in _raw_search(term, language=fetch_lang, limit=40):
            if track.identifier not in seen:
                seen.add(track.identifier)
                tracks.append(track)
    # Exact song+artist stays picky; broad searches return full dynamic lists
    use_strict = bool(title_hint and artist)
    if not use_strict and tracks and len(tracks) < want:
        for track in _expand_via_recommendations(tracks, limit=want, max_seeds=4):
            if track.identifier not in seen:
                seen.add(track.identifier)
                tracks.append(track)
    return _rank_and_format(
        tracks,
        query=q,
        language=rank_lang,
        artist=artist,
        genre=genre,
        title_hint=title_hint,
        limit=want,
        strict_language=False,
        strict_match=use_strict,
        dedupe_titles=True,
    )


def _comprehensive_search(query, language=None, limit=80):
    """Merge movie OST, singer catalog, and song matches for maximum coverage."""
    q = query.strip()
    merged = []
    seen_ids = set()

    def absorb(items):
        for item in items:
            if item["id"] in seen_ids:
                continue
            seen_ids.add(item["id"])
            merged.append(item)

    movie_items, _ = get_movie_songs(q, language=language, limit=limit)
    absorb(movie_items)

    singer_items, _ = get_artist_songs(q, language=language, limit=limit)
    absorb(singer_items)

    hero_items, _ = _get_hero_songs(q, language=language, limit=limit)
    absorb(hero_items)

    absorb(search_saavn(q, language=language, limit=limit))

    return merged[:limit]


def _fallback_browse_songs(language=None, limit=30):
    """Curated fallback when live JioSaavn browse/search returns too few tracks."""
    lang = language or "Hindi"
    curated = list(_curated_for_language("NEUTRAL", lang))[: min(limit, 14)]
    items = []
    seen = set()

    def _resolve_pair(pair):
        song_name, artist = pair
        tracks = _raw_search(f"{song_name} {artist}", language=lang, limit=10)
        ranked = _rank_and_format(
            tracks,
            query=song_name,
            language=lang,
            artist=artist,
            limit=2,
        )
        for item in ranked:
            title_norm = _normalize_title(item.get("songName", ""))
            want_norm = _normalize_title(song_name)
            if want_norm in title_norm or title_norm in want_norm:
                return item
        return ranked[0] if ranked else None

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(_resolve_pair, pair) for pair in curated]
        for future in as_completed(futures):
            try:
                item = future.result(timeout=RAW_SEARCH_TIMEOUT)
            except Exception:
                continue
            if not item:
                continue
            sid = item.get("id")
            if sid and sid not in seen:
                seen.add(sid)
                items.append(item)
            if len(items) >= limit:
                break

    if not items:
        for sup in KNOWN_SONG_SUPPLEMENTS:
            item = _supplement_search_item(sup)
            if item["id"] not in seen:
                items.append(item)
                seen.add(item["id"])
            if len(items) >= limit:
                break

    return items[:limit]


def get_new_releases(language=None, limit=30):
    cache_key = f"new:v4:{language or 'global'}:{limit}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        return list(cached)

    year = datetime.now().year
    want = max(limit, 100)
    if language:
        lang = LANGUAGE_TERMS.get(language, language.lower())
        queries = [
            f"trending {lang} hits",
            f"top {lang} songs",
            f"latest {lang} songs {year}",
            f"new {lang} songs",
            f"popular {lang} hits",
            f"best {lang} songs {year}",
            f"{lang} chartbusters",
            f"{lang} romantic hits",
            f"{lang} party songs",
            f"{lang} sad songs",
            f"{lang} dance songs",
            f"{lang} melody songs",
            f"evergreen {lang} songs",
            f"{lang} film songs",
            f"superhit {lang} songs",
        ]
    else:
        # Worldwide / multi-language discovery — no single-language lock-in
        queries = [
            f"trending songs {year}",
            "top global hits",
            "latest bollywood songs",
            "top tamil telugu hits",
            "trending english pop",
            "top korean songs",
            "trending spanish latin songs",
            "top arabic songs",
            "latest punjabi hits",
            "top japanese jpop songs",
            "trending french songs",
            "top portuguese brazilian songs",
            "latest kannada tamil hits",
            "top afrobeats songs",
            "trending chinese mandarin songs",
            "top hindi songs",
            "new english hits",
            "top malayalam songs",
            "top marathi songs",
            "top bengali songs",
        ]

    merged = []
    seen = set()

    futures = [SEARCH_POOL.submit(_raw_search, q, None, 40) for q in queries]
    for future in as_completed(futures):
        try:
            for track in future.result(timeout=RAW_SEARCH_TIMEOUT):
                if track.identifier in seen:
                    continue
                seen.add(track.identifier)
                merged.append(track)
        except Exception:
            continue

    # Related tracks grow short plugin pages into fuller dynamic shelves
    if merged and len(merged) < want:
        for track in _expand_via_recommendations(merged, limit=max(want, 120), max_seeds=8):
            if track.identifier in seen:
                continue
            seen.add(track.identifier)
            merged.append(track)

    items = _rank_and_format(
        merged,
        language=language or "Global",
        limit=max(want * 2, limit * 2),
        dedupe_titles=True,
        min_score_override=0,
    )
    if language:
        filtered = _filter_items_by_language(items, language, limit=want)
        # Soft language filter — don't shrink a full shelf to a handful of tagged rows
        items = filtered if len(filtered) >= max(16, want // 4) else items[:want]

    if len(items) < max(6, limit // 3):
        fallback = _fallback_browse_songs(language, limit)
        seen_ids = {i["id"] for i in items}
        for item in fallback:
            if language and not _item_matches_language(item, language):
                continue
            if item["id"] not in seen_ids:
                items.append(item)
                seen_ids.add(item["id"])
            if len(items) >= limit:
                break

    if not items:
        stale = _search_cache_get_stale(cache_key)
        if stale:
            filtered = _filter_items_by_language(list(stale), language, limit=limit) if language else list(stale)
            if filtered:
                return _ensure_song_images(filtered[:limit])
        return _ensure_song_images(_instant_browse_songs(language, limit))

    _search_cache_set(cache_key, items)
    return _ensure_song_images(items[:limit])


def get_search_suggestions(query, language=None, limit=20):
    if not query or len(query.strip()) < 2:
        return []

    q = query.strip()
    cache_key = f"suggest:{language or 'all'}:{q.lower()}"
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached:
        return list(cached)[:limit]

    tracks = _raw_search(q, language=language, limit=25)
    if len(tracks) < 8:
        tracks.extend(_raw_search(f"{q} songs", language=language, limit=15))
    suggestions = []
    seen = set()

    def add(item, prepend=False):
        key = (item["type"], item["query"].lower())
        if key in seen or len(suggestions) >= limit:
            return
        seen.add(key)
        if prepend:
            suggestions.insert(0, item)
        else:
            suggestions.append(item)

    for sup in _match_supplements(q):
        add({
            "type": "song",
            "label": sup["songName"],
            "subtitle": f"{sup['artist']} · {sup.get('movie', '')}",
            "query": sup["songName"],
            "imageUrl": "https://c.saavncdn.com/637/Ramaiya-Vastavaiya-Hindi-2013-20240408213717-500x500.jpg",
        }, prepend=True)
        if sup.get("movie"):
            add({
                "type": "movie",
                "label": sup["movie"],
                "subtitle": "All songs from this movie",
                "query": sup["movie"],
                "imageUrl": "https://c.saavncdn.com/637/Ramaiya-Vastavaiya-Hindi-2013-20240408213717-500x500.jpg",
            }, prepend=True)

    for track in tracks:
        title = _clean(track.title)
        artist = _clean(track.author)
        album = _clean(track.albumName)
        movie = _movie_from_album(album)
        clean_title = re.sub(r"\s*\(from.*", "", title, flags=re.I).strip()

        add({
            "type": "song",
            "label": clean_title,
            "subtitle": artist or "Song",
            "query": clean_title,
            "imageUrl": track.artworkUrl,
        })

        if movie and len(movie) > 2:
            add({
                "type": "movie",
                "label": movie,
                "subtitle": "All songs from this movie",
                "query": movie,
                "imageUrl": track.artworkUrl,
            })
        elif album and not COMPILATION.search(album) and len(album) > 2:
            add({
                "type": "movie",
                "label": album,
                "subtitle": "All album / movie songs",
                "query": album,
                "imageUrl": track.artworkUrl,
            })

        if artist:
            add({
                "type": "singer",
                "label": artist,
                "subtitle": "All songs by this singer",
                "query": artist,
                "imageUrl": track.artistArtworkUrl or track.artworkUrl,
            })
            if _looks_like_star(artist) or any(h in artist.lower() for h in STAR_NAME_HINTS):
                add({
                    "type": "hero",
                    "label": artist,
                    "subtitle": "Hero / actor songs",
                    "query": artist,
                    "imageUrl": track.artistArtworkUrl or track.artworkUrl,
                })

    _search_cache_set(cache_key, suggestions, ttl=300)
    return suggestions


STAR_NAME_HINTS = ("khan", "kapoor", "bachchan", "devgn", "roshan", "kaif", "ranaut", "dhawan")


def _looks_like_person(query):
    words = query.strip().split()
    if len(words) != 2:
        return False
    lower = query.lower()
    if any(h in lower for h in MOVIE_HINTS + HERO_HINTS):
        return False
    if lower.endswith(" songs") or lower.endswith(" song"):
        return False
    return True


def _looks_like_star(query):
    lower = query.lower()
    if any(h in lower for h in HERO_HINTS):
        return True
    return any(h in lower for h in STAR_NAME_HINTS) and len(query.split()) >= 2


def _looks_like_movie(query):
    words = query.strip().split()
    lower = query.lower()
    if any(h in lower for h in MOVIE_HINTS):
        return True
    return len(words) == 1 and len(lower) >= 3


def _is_language_name(text: str) -> bool:
    t = (text or "").strip().lower()
    if not t:
        return False
    if t in {k.lower() for k in LANGUAGE_TERMS}:
        return True
    if t in {v.lower() for v in LANGUAGE_TERMS.values()}:
        return True
    # "hindi bollywood" style tokens
    return any(t == v.split()[0].lower() for v in LANGUAGE_TERMS.values() if v)


def _detect_search_type(query, search_type):
    if search_type and search_type != "auto":
        return search_type
    q = query.lower().strip()
    intent = parse_search_intent(query)
    # Genre (+ optional artist) should stay in song/auto search — not "singer = bhakti"
    if intent.get("genre"):
        return "auto"
    if any(h in q for h in HERO_HINTS):
        return "hero"
    if any(h in q for h in MOVIE_HINTS):
        return "movie"
    if q.endswith(" songs") or q.endswith(" song"):
        name = re.sub(r"\s+songs?$", "", q, flags=re.I).strip()
        name = SEARCH_FILLER_RE.sub(" ", name)
        name = re.sub(r"\s+", " ", name).strip()
        # "hindi songs" / "tamil songs" → full language catalog browse
        if name and _is_language_name(name):
            return "new"
        if name and len(name.split()) <= 4 and not _is_genre_query(name):
            return "singer"
    return "auto"


def _cache_smart_result(cache_key, result, query="", language=None, limit=50, prefer_language=None):
    items = list(result.get("items") or [])
    if not items and query:
        fallback = search_saavn(
            query, language=language, limit=limit, prefer_language=prefer_language
        )
        fallback = _merge_supplement_items(fallback, _match_supplements(query), limit=limit)
        if fallback:
            result = {
                **result,
                "items": fallback,
                "total": len(fallback),
                "subtitle": result.get("subtitle") or f"{len(fallback)} songs",
            }
    if result.get("items"):
        _search_cache_set(cache_key, result)
        return result
    stale = _search_cache_get_stale(cache_key)
    if stale:
        return dict(stale)
    return result


def _browse_score(item: dict, query: str, idx: int) -> float:
    """Spotify-style ranking for browse/native results: the exact, famous
    original recording first; lofi/remix/cover noise sunk to the bottom.
    Upstream JioSaavn order (idx) breaks ties — it tracks popularity."""
    q = (query or "").lower()
    allow_alt = any(
        w in q
        for w in (
            "remix", "lofi", "lo-fi", "mashup", "unplugged", "cover",
            "karaoke", "instrumental", "slowed", "nightcore", "dj",
        )
    )
    name = item.get("songName") or ""
    artist = item.get("artist") or ""
    album = item.get("album") or item.get("movie") or ""
    base = re.sub(r"\s*\(.*", "", name).strip()
    core = _clean(SEARCH_FILLER_RE.sub(" ", q)).strip()
    score = _score_match(core, base) * 3 + _score_match(core, name) * 2
    tier = _title_match_tier(base, core) if core else 0
    if tier:
        score += 120
        if tier == 1:
            if _is_famous_artist(artist):
                dilution = (100 - _score_match(core, base)) * 3 + (
                    100 - _score_match(core, name)
                ) * 2
                score += max(0, min(dilution, 120))
            else:
                score += 30
        if re.search(r"\(from\b", name, re.I):
            score += 30
        if _is_famous_artist(artist):
            score += 60
    if not allow_alt and (BAD_VERSION.search(name) or "pocket cinema" in name.lower()):
        score -= 160
    if re.search(r"\b(once again|recreated|revisited)\b", album, re.I):
        score -= 30
    if COMPILATION.search(album):
        score -= 35
    if not artist.strip():
        score -= 25
    score += max(0, 36 - idx)
    return score


def get_browse_page(query: str, page: int = 1, per_page: int = 50, title: str = None) -> dict:
    """Live Saavn page for browse tiles (vibes / festivals / movie vibes)."""
    q = (query or "").strip()
    page = max(1, int(page or 1))
    per_page = min(max(int(per_page or 50), 10), 50)
    if not q:
        return {
            "items": [],
            "total": 0,
            "page": page,
            "hasMore": False,
            "searchType": "browse",
            "title": title or "Browse",
            "subtitle": "No query",
            "source": "saavn",
        }
    # Over-fetch then de-noise so original singers/songs surface first
    fetch_n = min(50, max(per_page * 2, per_page + 10))
    items, total = native_saavn_search(q, page=page, limit=fetch_n, resolve_images=True)
    # Same recording listed on several albums shows once (Spotify-style)
    seen_keys = set()
    unique_items = []
    for it in items or []:
        key = (
            f"{_normalize_title(it.get('songName') or '')}|"
            f"{(it.get('artist') or '').strip().lower()}"
        )
        if key in seen_keys:
            continue
        seen_keys.add(key)
        unique_items.append(it)
    items = unique_items
    ranked = sorted(
        enumerate(items or []),
        key=lambda pair: _browse_score(pair[1], q, pair[0]),
        reverse=True,
    )
    items = [item for _, item in ranked][:per_page]
    has_more = bool(items) and (page * per_page < total or len(items) >= max(8, per_page // 2))
    return {
        "items": items,
        "total": total or ((page - 1) * per_page + len(items)),
        "page": page,
        "hasMore": has_more,
        "searchType": "browse",
        "title": title or f'“{q}”',
        "subtitle": f"{total or len(items)} live songs online · keep loading",
        "source": "saavn",
        "query": q,
    }


def smart_search(query, search_type="auto", language=None, limit=50, prefer_language=None, page=1):
    q = (query or "").strip()
    stype = search_type or "auto"
    page = max(1, int(page or 1))
    fetch_lang = _normalize_language_scope(language)
    prefer = _normalize_language_scope(prefer_language) or fetch_lang
    cache_key = (
        f"smart:v10:{stype}:{fetch_lang or 'global'}:{prefer or '-'}:"
        f"{page}:{limit}:{q.lower()}"
    )
    cached, fresh = _search_cache_get(cache_key)
    if fresh and cached is not None:
        return dict(cached)

    # Browse / multi-word vibe queries: stream Saavn pages (skip brittle intent parsing)
    if stype in ("song", "auto", "browse") and page >= 1:
        words = q.split()
        intent_probe = parse_search_intent(q) if q else {}
        looks_like_browse = (
            stype == "browse"
            or len(words) >= 3
            or any(
                w in q.lower()
                for w in (
                    "podcast",
                    "horror",
                    "holi",
                    "diwali",
                    "concert",
                    "festival",
                    "remix",
                    "mashup",
                    "workout",
                    "romantic",
                    "ghazal",
                    "bhajan",
                    "unplugged",
                    "garba",
                    "navratri",
                )
            )
        )
        # If intent wrongly pairs title+artist on a vibe phrase, prefer native browse
        bad_pair = bool(intent_probe.get("artist") and intent_probe.get("title")) and (
            "song" in (intent_probe.get("artist") or "").lower()
            or "hindi" in (intent_probe.get("artist") or "").lower()
            or "shows" in (intent_probe.get("artist") or "").lower()
            or "audio" in (intent_probe.get("artist") or "").lower()
        )
        if looks_like_browse or bad_pair or page > 1:
            pack = get_browse_page(q, page=page, per_page=min(limit, 50))
            if pack.get("items") or page > 1 or bad_pair or stype == "browse":
                # Page 2+ must stay honest — do not refill with page-1 fallbacks
                if page > 1:
                    if pack.get("items"):
                        _search_cache_set(cache_key, pack)
                    return pack
                return _cache_smart_result(cache_key, pack, q, language, limit)

    if not q:
        result = {
            "items": get_new_releases(language=prefer or language, limit=limit),
            "total": 0,
            "searchType": "new",
            "title": "New & trending songs",
            "subtitle": "Latest releases updated live",
            "source": "saavn",
        }
        result["total"] = len(result["items"])
        _search_cache_set(cache_key, result)
        return result

    stype = _detect_search_type(q, stype)
    catalog_limit = min(max(limit, 100), 200)
    intent = parse_search_intent(q)
    # Typed search uses Global fetch; home language only soft-ranks
    language = fetch_lang
    rank_lang = prefer or "Global"

    # "Tum Hi Ho Arijit Singh" → exact song + singer
    if stype == "auto" and intent.get("artist") and intent.get("title") and not intent.get("genre"):
        artist = intent["artist"]
        title_hint = intent["title"]
        items = search_saavn(
            q,
            language=language,
            limit=limit,
            artist=artist,
            title_hint=title_hint,
            prefer_language=prefer,
        )
        if len(items) < 3:
            more = search_saavn(
                title_hint,
                language=language,
                limit=limit,
                artist=artist,
                title_hint=title_hint,
                prefer_language=prefer,
            )
            seen = {i["id"] for i in items}
            for item in more:
                if item["id"] not in seen:
                    items.append(item)
                    seen.add(item["id"])
                if len(items) >= limit:
                    break
        items = [
            i for i in items
            if _item_is_relevant(i, query=q, artist=artist, title_hint=title_hint)
        ][:limit]
        return _cache_smart_result(cache_key, {
            "items": items,
            "total": len(items),
            "searchType": "song",
            "title": f"“{title_hint}” · {artist}",
            "subtitle": f"{len(items)} matching songs",
            "source": "saavn",
        }, q, language, limit)

    # "bhakti songs Anup Jalota" / "Anup Jalota bhajan" → artist + genre match
    if stype == "auto" and intent.get("artist") and intent.get("genre"):
        artist = intent["artist"]
        gw = intent.get("genre_word") or intent["genre"]
        tracks = _collect_search_tracks(
            q, language=language, artist=artist, genre=intent["genre"], limit=limit * 3
        )
        ranked = _rank_and_format(
            tracks,
            query=q,
            language=rank_lang,
            artist=artist,
            genre=intent["genre"],
            limit=limit,
            strict_match=True,
        )
        artist_items, name = get_artist_songs(
            artist, language=language, limit=catalog_limit
        )
        # Only keep genre-matching tracks from the artist — never dump their whole catalog
        synonyms = GENRE_GROUPS.get(intent["genre"], (gw,))
        genre_from_artist = []
        for item in artist_items:
            blob = f"{item.get('songName', '')} {item.get('album', '')} {item.get('movie', '')}".lower()
            if any(re.search(rf"\b{re.escape(s)}\b", blob) for s in synonyms) or (
                intent["genre"] == "bhakti"
                and any(w in blob for w in ("bhajan", "aarti", "chalisa", "krishna", "ram", "hanuman", "shiv"))
            ):
                if _item_is_relevant(item, query=q, artist=artist, genre=intent["genre"]):
                    genre_from_artist.append(item)
        merged = []
        seen = set()
        for item in ranked + genre_from_artist:
            iid = item.get("id")
            if not iid or iid in seen:
                continue
            seen.add(iid)
            merged.append(item)
            if len(merged) >= limit:
                break
        # Last resort: a few artist tracks if genre filter was too strict
        if len(merged) < 3:
            for item in artist_items:
                if item.get("id") in seen:
                    continue
                if not _item_is_relevant(item, query=artist, artist=artist):
                    continue
                seen.add(item["id"])
                merged.append(item)
                if len(merged) >= min(8, limit):
                    break
        return _cache_smart_result(cache_key, {
            "items": merged,
            "total": len(merged),
            "searchType": "auto",
            "title": f"{gw.title()} songs · {name}",
            "subtitle": f"{len(merged)} matches for your search",
            "source": "saavn",
        }, q, language, limit)

    if stype == "auto" and intent.get("genre") and not intent.get("artist"):
        items = search_saavn(
            intent.get("core") or q,
            language=language,
            limit=limit,
            genre=intent["genre"],
            prefer_language=prefer,
        )
        items = _merge_supplement_items(items, _match_supplements(q), limit=limit)
        label = (intent.get("genre_word") or intent["genre"]).title()
        return _cache_smart_result(cache_key, {
            "items": items,
            "total": len(items),
            "searchType": "song",
            "title": f"{label} songs",
            "subtitle": f"{len(items)} songs matching \"{q}\"",
            "source": "saavn",
        }, q, language, limit)

    if stype == "auto":
        for sup in KNOWN_SONG_SUPPLEMENTS:
            movie_name = sup.get("movie")
            if movie_name and _normalize_name(movie_name) == _normalize_name(q):
                items, name = get_movie_songs(movie_name, language=language, limit=catalog_limit)
                return _cache_smart_result(cache_key, {
                    "items": items,
                    "total": len(items),
                    "searchType": "movie",
                    "title": f"All songs from {name}",
                    "subtitle": f"{len(items)} full tracks",
                    "source": "saavn",
                }, q, language, limit)

    if stype == "new":
        browse_lang = _language_from_query(q) or prefer or language
        items = get_new_releases(language=browse_lang, limit=catalog_limit)
        lang_label = browse_lang or "Global"
        return _cache_smart_result(cache_key, {
            "items": items[:catalog_limit],
            "total": len(items[:catalog_limit]),
            "searchType": "new",
            "title": f"All {lang_label} songs" if browse_lang else "New & trending songs",
            "subtitle": f"{len(items[:catalog_limit])} full tracks",
            "source": "saavn",
        }, q, language, limit)

    if stype == "movie":
        clean = re.sub(r"\b(movie|film|ost|soundtrack|songs?|from)\b", "", q, flags=re.I).strip()
        items, name = get_movie_songs(clean or q, language=language, limit=catalog_limit)
        items = _ensure_song_images(items)
        return _cache_smart_result(cache_key, {
            "items": items,
            "total": len(items),
            "searchType": "movie",
            "title": f"All songs from {name}",
            "subtitle": f"{len(items)} full soundtrack tracks · correct album art",
            "source": "saavn",
        }, q, language, limit)

    if stype in ("singer", "hero"):
        clean = re.sub(r"\b(songs?|singer|hero|actor|actress|star)\b", "", q, flags=re.I).strip()
        items, name = get_artist_songs(clean or q, language=language, limit=catalog_limit, hero=(stype == "hero"))
        label = "Hero" if stype == "hero" else "Singer"
        return _cache_smart_result(cache_key, {
            "items": items,
            "total": len(items),
            "searchType": stype,
            "title": f"All songs by {name}",
            "subtitle": f"{label} · {len(items)} full tracks",
            "source": "saavn",
        }, clean or q, language, limit)

    if stype == "song":
        items = search_saavn(q, language=language, limit=limit, prefer_language=prefer)
        items = _merge_supplement_items(items, _match_supplements(q), limit=limit)
        return _cache_smart_result(cache_key, {
            "items": items,
            "total": len(items),
            "searchType": "song",
            "title": f"Results for \"{q}\"",
            "subtitle": f"{len(items)} full songs",
            "source": "saavn",
        }, q, language, limit)

    if stype == "auto" and _looks_like_star(q):
        items, name = _get_hero_songs(q, language=language, limit=catalog_limit)
        if len(items) >= 3:
            return _cache_smart_result(cache_key, {
                "items": items,
                "total": len(items),
                "searchType": "hero",
                "title": f"All songs by {name}",
                "subtitle": "Auto-matched hero / actor",
                "source": "saavn",
            }, q, language, limit)

    if stype == "auto" and _looks_like_person(q):
        items, name = get_artist_songs(q, language=language, limit=catalog_limit)
        if len(items) >= 3:
            return _cache_smart_result(cache_key, {
                "items": items,
                "total": len(items),
                "searchType": "singer",
                "title": f"All songs by {name}",
                "subtitle": "Auto-matched singer",
                "source": "saavn",
            }, q, language, limit)

    tracks = _collect_search_tracks(q, language=language, limit=30)
    album_url, album_name = _best_album_url(q, tracks)
    if album_url and len(q.split()) == 1 and _score_match(q, album_name or "") >= 70:
        album_songs = get_album_songs(album_url, language=language, movie=album_name or q, limit=limit)
        if len(album_songs) >= 2:
            song_matches = _rank_and_format(
                tracks, query=q, language=rank_lang, limit=limit, strict_match=True
            )
            merged = []
            seen = set()
            for t in album_songs + song_matches:
                if t["id"] not in seen:
                    seen.add(t["id"])
                    merged.append(t)
            return _cache_smart_result(cache_key, {
                "items": merged[:limit],
                "total": len(merged[:limit]),
                "searchType": "movie",
                "title": f"All songs from {album_name or q}",
                "subtitle": "Auto-matched movie / album",
                "source": "saavn",
            }, q, language, limit)

    items = search_saavn(
        q,
        language=language,
        limit=limit,
        artist=intent.get("artist"),
        genre=intent.get("genre"),
        title_hint=intent.get("title"),
        prefer_language=prefer,
    )
    # Avoid movie/hero dump that mixes unrelated songs into the results
    if stype == "auto" and len(items) < 3 and intent.get("artist"):
        extra, _ = get_artist_songs(intent["artist"], language=language, limit=catalog_limit)
        seen = {i["id"] for i in items}
        for item in extra:
            if item["id"] in seen:
                continue
            if not _item_is_relevant(
                item,
                query=q,
                artist=intent.get("artist"),
                title_hint=intent.get("title"),
                genre=intent.get("genre"),
            ):
                continue
            items.append(item)
            seen.add(item["id"])
            if len(items) >= limit:
                break
    items = [
        i for i in items
        if _item_is_relevant(
            i,
            query=q,
            artist=intent.get("artist"),
            title_hint=intent.get("title"),
            genre=intent.get("genre"),
        )
    ][:limit]
    items = _merge_supplement_items(items, _match_supplements(q), limit=limit)
    return _cache_smart_result(cache_key, {
        "items": items,
        "total": len(items),
        "searchType": "song" if stype != "auto" else "auto",
        "title": f"Results for \"{q}\"",
        "subtitle": f"{len(items)} songs matching your search",
        "source": "saavn",
    }, q, language, limit)


def _mood_playlist_fast(detected_mood, language, limit=12):
    """Parallel mood playlist — optimized for Mood Sync latency."""
    detected_mood = (detected_mood or "NEUTRAL").upper()
    playback_mood = playback_mood_for_detected(detected_mood)
    lang_term = LANGUAGE_TERMS.get(language, language.lower())
    singer_queries = _singer_search_for_language(playback_mood, language)[:8]

    merged = []
    seen = set()

    def _tag(item):
        item = dict(item)
        item["mood"] = detected_mood
        item["playbackMood"] = playback_mood
        return item

    def _fetch_singer(template):
        q = _format_search_query(template, lang_term)
        artist_hint = _artist_from_query(q)
        tracks = _raw_search(q, language=language, limit=15)
        ranked = _rank_and_format(
            tracks,
            query=q,
            language=language,
            mood=playback_mood,
            artist=artist_hint,
            limit=1,
        )
        for item in ranked:
            if _is_mood_artist(item.get("artist", ""), language):
                return item
        return ranked[0] if ranked else None

    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(_fetch_singer, template) for template in singer_queries]
        for future in as_completed(futures):
            if len(merged) >= limit:
                break
            try:
                item = future.result()
            except Exception:
                continue
            if not item or item["id"] in seen:
                continue
            seen.add(item["id"])
            merged.append(_tag(item))

    if len(merged) < max(4, limit // 2):
        curated = list(_curated_for_language(playback_mood, language))
        random.shuffle(curated)

        def _fetch_curated(pair):
            song_name, artist = pair
            tracks = _raw_search(f"{song_name} {artist}", language=language, limit=12)
            ranked = _rank_and_format(
                tracks,
                query=song_name,
                language=language,
                mood=playback_mood,
                artist=artist,
                limit=1,
            )
            return ranked[0] if ranked else None

        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(_fetch_curated, pair) for pair in curated[:6]]
            for future in as_completed(futures):
                if len(merged) >= limit:
                    break
                try:
                    item = future.result()
                except Exception:
                    continue
                if not item or item["id"] in seen:
                    continue
                seen.add(item["id"])
                merged.append(_tag(item))

    return _diversify_playlist(merged, limit, max_per_artist=1)


def mood_playlist_saavn(detected_mood, language, limit=20, fast=False):
    """
    Build a varied playlist for the user's DETECTED mood.
    Sad → happy songs | Angry → calm songs | Happy → happy songs.
    """
    limit = max(1, min(int(limit or 20), 30))
    if fast:
        return _mood_playlist_fast(detected_mood, language, limit=limit)

    detected_mood = (detected_mood or "NEUTRAL").upper()
    playback_mood = playback_mood_for_detected(detected_mood)
    lang_term = LANGUAGE_TERMS.get(language, language.lower())
    singer_queries = _singer_search_for_language(playback_mood, language)
    fallback_queries = MOOD_SEARCH_QUERIES.get(playback_mood, MOOD_SEARCH_QUERIES["NEUTRAL"])

    merged = []
    seen = set()

    def _tag(item):
        item = dict(item)
        item["mood"] = detected_mood
        item["playbackMood"] = playback_mood
        return item

    def _append_items(items):
        for item in items:
            if item["id"] in seen:
                continue
            seen.add(item["id"])
            merged.append(_tag(item))
            if len(merged) >= limit * 2:
                return True
        return False

    curated = list(_curated_for_language(playback_mood, language))
    random.shuffle(curated)

    for song_name, artist in curated:
        if len(merged) >= limit * 2:
            break
        tracks = _collect_search_tracks(song_name, language=language, artist=artist, limit=12)
        ranked = _rank_and_format(
            tracks,
            query=song_name,
            language=language,
            mood=playback_mood,
            artist=artist,
            limit=3,
        )
        for item in ranked:
            artist_name = item.get("artist", "")
            title_norm = _normalize_title(item.get("songName", ""))
            want_norm = _normalize_title(song_name)
            if want_norm not in title_norm and title_norm not in want_norm:
                continue
            if artist.lower() not in artist_name.lower() and not _is_mood_artist(artist_name, language):
                continue
            if _append_items([item]):
                break

    def _add_from_query(template: str, take: int, require_mood_artist: bool = False):
        if len(merged) >= limit * 2:
            return
        q = _format_search_query(template, lang_term)
        artist_hint = _artist_from_query(q)
        tracks = _raw_search(q, language=language, limit=25)
        ranked = _rank_and_format(
            tracks,
            query=q,
            language=language,
            mood=playback_mood,
            artist=artist_hint,
            limit=take + 6,
        )
        added = 0
        for item in ranked:
            if require_mood_artist and not _is_mood_artist(item.get("artist", ""), language):
                continue
            if item["id"] in seen:
                continue
            seen.add(item["id"])
            merged.append(_tag(item))
            added += 1
            if added >= take or len(merged) >= limit * 2:
                break

    # One fresh song per singer search — maximum variety
    for template in singer_queries:
        if len(merged) >= limit * 2:
            break
        _add_from_query(template, 1, require_mood_artist=True)

    if len(merged) < limit:
        for template in singer_queries:
            if len(merged) >= limit * 2:
                break
            _add_from_query(template, 1, require_mood_artist=False)

    if len(merged) < limit:
        for template in fallback_queries:
            if len(merged) >= limit * 2:
                break
            _add_from_query(template, 2, require_mood_artist=False)

    return _diversify_playlist(merged, limit, max_per_artist=1)


def resolve_track(song_name, artist=None, movie=None, language=None):
    for sup in _match_supplements(song_name or "", movie):
        if song_name and _normalize_title(song_name) not in _normalize_title(sup["songName"]):
            if _score_match(song_name, sup["songName"]) < 70:
                continue
        playback = _resolve_supplement_playback(sup)
        if playback:
            return playback

    if movie:
        songs, _ = get_movie_songs(movie, language=language, limit=20)
        for s in songs:
            if song_name and _normalize_title(song_name) in _normalize_title(s["songName"]):
                playback = resolve_playback(s.get("saavnId"))
                if playback and playback.get("audioUrl"):
                    return playback

    tracks = _collect_search_tracks(song_name or "", language=language, artist=artist, movie=movie, limit=20)
    ranked = _rank_and_format(
        tracks,
        query=song_name or "",
        language=language or "English",
        artist=artist,
        movie=movie,
        limit=8,
    )
    for top in ranked:
        playback = resolve_playback(top.get("saavnId"))
        if playback and playback.get("audioUrl"):
            return playback
    return None


def enrich_track_metadata(track):
    if track.get("saavnId"):
        track = dict(track)
        track["playUrl"] = f"/api/music/play/{track['saavnId']}"
        return track

    resolved = resolve_track(
        track.get("songName"),
        artist=track.get("artist"),
        movie=track.get("movie") or track.get("album"),
        language=track.get("language"),
    )
    if not resolved:
        return track

    merged = dict(track)
    merged.update({
        "saavnId": resolved.get("saavnId"),
        "playUrl": resolved.get("playUrl"),
        "imageUrl": resolved.get("imageUrl") or track.get("imageUrl"),
        "album": track.get("album") or resolved.get("album"),
        "movie": track.get("movie") or resolved.get("movie"),
        "source": "saavn",
    })
    return merged
