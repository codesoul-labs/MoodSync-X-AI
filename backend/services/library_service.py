from __future__ import annotations

import json
from datetime import datetime
from typing import Optional

from collections import Counter

from music.browse_catalog import (
    MOVIES,
    genres_by_group,
    genres_for_home,
    popular_artists_for_language,
)

from models import FollowedArtist, LikedSong, RecentlyPlayed, User, db
from music.jiosaavn_service import get_artist_songs, get_new_releases, search_saavn, TOP_SINGERS
from music.music_library import get_mood_playlist, search_songs


def _artist_key(name: str) -> str:
    return (name or "").strip().lower()


def _song_payload(data: dict) -> dict:
    saavn_id = data.get("saavnId") or data.get("externalId") or ""
    image = data.get("imageUrl") or ""
    if image:
        image = (
            str(image)
            .replace("http://", "https://")
            .replace("50x50", "500x500")
            .replace("150x150", "500x500")
            .replace("250x250", "500x500")
        )
    return {
        "id": data.get("id") or (f"saavn-{saavn_id}" if saavn_id else data.get("songName", "unknown")),
        "songName": data.get("songName") or data.get("title") or "Unknown",
        "artist": data.get("artist") or "Unknown",
        "mood": data.get("mood") or "NEUTRAL",
        "language": data.get("language") or "Hindi",
        "album": data.get("album"),
        "movie": data.get("movie"),
        "audioUrl": data.get("audioUrl") or data.get("previewUrl"),
        "previewUrl": data.get("previewUrl") or data.get("audioUrl"),
        "imageUrl": image or None,
        "source": data.get("source") or "saavn",
        "saavnId": saavn_id or None,
        "playUrl": data.get("playUrl") or (f"/api/music/play/{saavn_id}" if saavn_id else None),
    }


def like_song(user_id: str, song: dict) -> dict:
    payload = _song_payload(song)
    key = payload.get("saavnId") or payload["id"]
    existing = LikedSong.query.filter_by(user_id=user_id, track_key=key).first()
    if existing:
        existing.song_name = payload["songName"]
        existing.artist = payload["artist"]
        existing.meta_json = json.dumps(payload)
        existing.created_at = datetime.utcnow()
    else:
        existing = LikedSong(
            user_id=user_id,
            track_key=key,
            saavn_id=payload.get("saavnId"),
            song_name=payload["songName"],
            artist=payload["artist"],
            meta_json=json.dumps(payload),
        )
        db.session.add(existing)
    db.session.commit()
    return payload


def unlike_song(user_id: str, track_key: str) -> bool:
    row = LikedSong.query.filter_by(user_id=user_id, track_key=track_key).first()
    if not row and track_key.startswith("saavn-"):
        row = LikedSong.query.filter_by(user_id=user_id, saavn_id=track_key.replace("saavn-", "", 1)).first()
    if not row:
        return False
    db.session.delete(row)
    db.session.commit()
    return True


def list_liked_songs(user_id: str, limit: int = 100) -> list[dict]:
    rows = (
        LikedSong.query.filter_by(user_id=user_id)
        .order_by(LikedSong.created_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for row in rows:
        try:
            data = json.loads(row.meta_json or "{}")
        except Exception:
            data = {
                "id": f"saavn-{row.saavn_id}" if row.saavn_id else row.track_key,
                "songName": row.song_name,
                "artist": row.artist,
                "saavnId": row.saavn_id,
                "mood": "NEUTRAL",
                "language": "Hindi",
            }
        item = _song_payload(data)
        item["liked"] = True
        out.append(item)
    return out


def is_liked(user_id: str, track_key: Optional[str], saavn_id: Optional[str] = None) -> bool:
    if track_key and LikedSong.query.filter_by(user_id=user_id, track_key=track_key).first():
        return True
    if saavn_id and LikedSong.query.filter_by(user_id=user_id, saavn_id=saavn_id).first():
        return True
    return False


def record_play(user_id: str, song: dict) -> dict:
    payload = _song_payload(song)
    key = payload.get("saavnId") or payload["id"]
    existing = RecentlyPlayed.query.filter_by(user_id=user_id, track_key=key).first()
    if existing:
        existing.song_name = payload["songName"]
        existing.artist = payload["artist"]
        existing.meta_json = json.dumps(payload)
        existing.played_at = datetime.utcnow()
    else:
        db.session.add(
            RecentlyPlayed(
                user_id=user_id,
                track_key=key,
                saavn_id=payload.get("saavnId"),
                song_name=payload["songName"],
                artist=payload["artist"],
                meta_json=json.dumps(payload),
            )
        )
    db.session.commit()

    # Keep last 80 plays
    extras = (
        RecentlyPlayed.query.filter_by(user_id=user_id)
        .order_by(RecentlyPlayed.played_at.desc())
        .offset(80)
        .all()
    )
    for row in extras:
        db.session.delete(row)
    if extras:
        db.session.commit()

    return payload


def list_recent_plays(user_id: str, limit: int = 30) -> list[dict]:
    rows = (
        RecentlyPlayed.query.filter_by(user_id=user_id)
        .order_by(RecentlyPlayed.played_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for row in rows:
        try:
            data = json.loads(row.meta_json or "{}")
        except Exception:
            data = {
                "id": f"saavn-{row.saavn_id}" if row.saavn_id else row.track_key,
                "songName": row.song_name,
                "artist": row.artist,
                "saavnId": row.saavn_id,
                "mood": "NEUTRAL",
                "language": "Hindi",
            }
        out.append(_song_payload(data))
    return out


def follow_artist(user_id: str, artist_name: str, language: Optional[str] = None) -> dict:
    name = (artist_name or "").strip()
    if not name:
        raise ValueError("artist name required")
    key = _artist_key(name)
    row = FollowedArtist.query.filter_by(user_id=user_id, artist_key=key).first()
    if row:
        row.artist_name = name
        row.language = language or row.language
    else:
        row = FollowedArtist(
            user_id=user_id,
            artist_name=name,
            artist_key=key,
            language=language,
        )
        db.session.add(row)
    db.session.commit()
    return {
        "name": row.artist_name,
        "language": row.language,
        "followed": True,
        "followedAt": row.created_at.isoformat() if row.created_at else None,
    }


def unfollow_artist(user_id: str, artist_name: str) -> bool:
    key = _artist_key(artist_name)
    row = FollowedArtist.query.filter_by(user_id=user_id, artist_key=key).first()
    if not row:
        return False
    db.session.delete(row)
    db.session.commit()
    return True


def list_followed_artists(user_id: str, limit: int = 40) -> list[dict]:
    rows = (
        FollowedArtist.query.filter_by(user_id=user_id)
        .order_by(FollowedArtist.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "name": r.artist_name,
            "language": r.language,
            "followed": True,
            "followedAt": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


def is_following_artist(user_id: str, artist_name: str) -> bool:
    return (
        FollowedArtist.query.filter_by(user_id=user_id, artist_key=_artist_key(artist_name)).first()
        is not None
    )


def _top_artists_from_taste(user_id: str, limit: int = 6) -> list[str]:
    artists: list[str] = []
    for song in list_liked_songs(user_id, limit=40) + list_recent_plays(user_id, limit=40):
        a = (song.get("artist") or "").strip()
        if a and a.lower() not in {"unknown", "various artists"}:
            artists.append(a.split(",")[0].strip())
    counts = Counter(artists)
    return [name for name, _ in counts.most_common(limit)]


def _build_mix_tracks(artist: str, language: Optional[str] = None, limit: int = 70) -> list[dict]:
    """Fill a Daily Mix with a long Spotify-style tracklist."""
    pool: list[dict] = []
    try:
        songs, _ = get_artist_songs(artist, language=language, limit=100)
        pool.extend([_song_payload(s) for s in (songs or [])])
    except Exception:
        pass
    try:
        result = search_songs(artist, language=language, search_type="singer", per_page=100)
        pool.extend([_song_payload(s) for s in (result.get("items") or [])])
    except Exception:
        pass
    try:
        pool.extend(get_radio_station(artist=artist, language=language, limit=40))
    except Exception:
        pass
    try:
        pool.extend(search_saavn(f"{artist} hits", language=language, limit=30) or [])
    except Exception:
        pass
    if len(pool) < 24:
        try:
            pool.extend(get_new_releases(language=language, limit=30) or [])
        except Exception:
            pass
    return _dedupe_songs(pool, limit=limit)


def get_daily_mixes(user_id: str, language: Optional[str] = None) -> list[dict]:
    """Build Spotify-style Daily Mix / Discover Weekly playlists with full tracklists."""
    user = User.query.get(user_id)
    lang = language or (user.preferred_language if user else None) or "Hindi"
    seeds = _top_artists_from_taste(user_id, limit=5)
    followed = [a["name"] for a in list_followed_artists(user_id, limit=5)]
    for name in followed:
        if name not in seeds:
            seeds.append(name)
    if not seeds:
        seeds = list(TOP_SINGERS[:4])

    mixes: list[dict] = []
    for i, artist in enumerate(seeds[:4], start=1):
        tracks = _build_mix_tracks(artist, lang, limit=70)
        if not tracks:
            continue
        mixes.append(
            {
                "id": f"daily-mix-{i}",
                "title": f"Daily Mix {i}",
                "subtitle": f"Based on {artist}",
                "coverArtist": artist,
                "items": tracks,
            }
        )

    # Discover Weekly — long mixed playlist
    discover: list[dict] = []
    for artist in seeds[:4]:
        try:
            discover.extend(get_radio_station(artist=artist, language=lang, limit=24))
        except Exception:
            pass
        try:
            songs, _ = get_artist_songs(artist, language=lang, limit=16)
            discover.extend([_song_payload(s) for s in (songs or [])])
        except Exception:
            pass
    discover = _dedupe_songs(discover, limit=70)
    if len(discover) < 40:
        discover = _dedupe_songs(
            discover + _expand_catalog(lang, [f"top {lang} songs", f"new {lang} hits"], limit=50),
            limit=70,
        )
    if discover:
        mixes.append(
            {
                "id": "discover-weekly",
                "title": "Discover Weekly",
                "subtitle": "Fresh picks from your taste",
                "coverArtist": seeds[0] if seeds else "For you",
                "items": discover,
            }
        )
    return mixes


def get_followed_fresh(user_id: str, language: Optional[str] = None, limit: int = 18) -> list[dict]:
    user = User.query.get(user_id)
    lang = language or (user.preferred_language if user else None) or "Hindi"
    followed = list_followed_artists(user_id, limit=8)
    if not followed:
        return []
    items: list[dict] = []
    seen = set()
    for artist in followed:
        try:
            artist_lang = artist.get("language") if artist.get("language") not in (None, "", "Global") else lang
            songs, _ = get_artist_songs(artist["name"], language=artist_lang, limit=6)
            for s in songs or []:
                p = _song_payload(s)
                tid = p.get("saavnId") or p.get("id")
                if tid and tid not in seen:
                    seen.add(tid)
                    items.append(p)
                if len(items) >= limit:
                    return items
        except Exception:
            continue
    return items[:limit]


def get_smart_mood_playlists(user_id: str, language: Optional[str] = None) -> list[dict]:
    """Auto mood playlists from recent check-in pattern + library taste."""
    from models import MoodHistory

    user = User.query.get(user_id)
    lang = language or (user.preferred_language if user else None) or "Hindi"
    recent_moods = (
        MoodHistory.query.filter_by(user_id=user_id)
        .order_by(MoodHistory.date.desc())
        .limit(20)
        .all()
    )
    mood_counts = Counter([(m.mood.value if hasattr(m.mood, "value") else str(m.mood)) for m in recent_moods])
    ordered = [m for m, _ in mood_counts.most_common()] or ["HAPPY", "RELAXED", "NEUTRAL"]
    labels = {
        "HAPPY": ("Bright Boost", "Feel-good energy from your week"),
        "SAD": ("Gentle Lift", "Soft songs when you need care"),
        "ANGRY": ("Release & Reset", "Channel intensity into motion"),
        "RELAXED": ("Deep Calm", "Unwind with soft textures"),
        "NEUTRAL": ("Everyday Hits", "Balanced daily soundtrack"),
    }
    playlists = []
    for mood in ordered[:4]:
        try:
            tracks = get_mood_playlist(mood, lang, limit=14, fast=True, prefill=False)
        except Exception:
            tracks = []
        title, subtitle = labels.get(mood, (mood.title(), "Mood-matched mix"))
        playlists.append(
            {
                "id": f"smart-{mood.lower()}",
                "mood": mood,
                "title": title,
                "subtitle": subtitle,
                "items": [_song_payload(t) for t in (tracks or [])[:14]],
            }
        )
    return playlists


def _dedupe_songs(tracks: list[dict], limit: int = 100) -> list[dict]:
    out: list[dict] = []
    seen = set()
    for t in tracks or []:
        p = _song_payload(t) if "songName" in t or "saavnId" in t else t
        tid = p.get("saavnId") or p.get("id")
        if not tid or tid in seen:
            continue
        seen.add(tid)
        out.append(p)
        if len(out) >= limit:
            break
    return out


def _expand_catalog(language: Optional[str], queries: list[str], limit: int = 80) -> list[dict]:
    items: list[dict] = []
    try:
        items.extend(get_new_releases(language=language, limit=min(limit, 50)) or [])
    except Exception:
        pass
    for q in queries:
        if len(items) >= limit:
            break
        try:
            items.extend(search_saavn(q, language=language, limit=30) or [])
        except Exception:
            try:
                result = search_songs(q, language=language, search_type="song", per_page=30)
                items.extend(result.get("items") or [])
            except Exception:
                pass
    return _dedupe_songs(items, limit=limit)


def get_music_collection(
    user_id: str,
    slug: str,
    language: Optional[str] = None,
) -> dict:
    """Full song list for a Music Home rail / Daily Mix (Show all pages)."""
    user = User.query.get(user_id)
    lang = language or (user.preferred_language if user else None) or "Hindi"
    key = (slug or "").strip().lower()

    meta = {
        "continue": ("Continue listening", "Pick up where you left off"),
        "continue-listening": ("Continue listening", "Pick up where you left off"),
        "recent": ("Recently played", "Your latest listens"),
        "made-for-you": ("Made for you", "Personalized from your taste"),
        "from-followed": ("New from artists you follow", "Fresh picks from followed artists"),
        "trending": ("New & trending", "Latest releases"),
        "charts": ("Charts / Top hits", "What's popular now"),
        "liked": ("Liked songs", "Tracks you loved"),
        "discover-weekly": ("Discover", "Fresh finds · based on your taste"),
        "discover": ("Discover", "Fresh finds · based on your taste"),
    }

    def _pack(title: str, subtitle: str, items: list[dict]) -> dict:
        covers = [s.get("imageUrl") for s in items[:4] if s.get("imageUrl")]
        return {
            "slug": key,
            "title": title,
            "subtitle": subtitle,
            "items": items,
            "total": len(items),
            "covers": covers,
            "type": "playlist",
        }

    if key in ("continue", "continue-listening", "recent"):
        items = list_recent_plays(user_id, limit=100)
        # Fill remaining slots so the page feels full like Spotify
        if len(items) < 40:
            extra = _expand_catalog(lang, [f"top {lang} songs", f"popular {lang} hits"], limit=60)
            items = _dedupe_songs(items + extra, limit=80)
        title, subtitle = meta.get(key, meta["continue"])
        return _pack(title, subtitle, items)

    if key == "liked":
        items = list_liked_songs(user_id, limit=200)
        if len(items) < 30:
            extra = _expand_catalog(lang, [f"best {lang} songs"], limit=50)
            items = _dedupe_songs(items + extra, limit=80)
        title, subtitle = meta["liked"]
        return _pack(title, subtitle, items)

    if key.startswith("lang-") or key.startswith("language-"):
        lang_name = key.split("-", 1)[-1].replace("_", " ").strip().title()
        if lang_name.lower() == "hindi":
            lang_name = "Hindi"
        items = _expand_catalog(
            lang_name,
            [
                f"top {lang_name} songs",
                f"best {lang_name} hits",
                f"latest {lang_name} songs",
                f"popular {lang_name} songs",
            ],
            limit=80,
        )
        return _pack(lang_name, f"Top songs in {lang_name}", items)

    if key == "from-followed":
        items = get_followed_fresh(user_id, language=lang, limit=80)
        if len(items) < 30:
            followed = list_followed_artists(user_id, limit=10)
            for artist in followed:
                try:
                    a_lang = artist.get("language")
                    if a_lang in (None, "", "Global"):
                        a_lang = lang
                    songs, _ = get_artist_songs(artist["name"], language=a_lang, limit=24)
                    items = _dedupe_songs(items + [_song_payload(s) for s in (songs or [])], limit=80)
                except Exception:
                    continue
                if len(items) >= 60:
                    break
        if len(items) < 24:
            items = _dedupe_songs(items + _expand_catalog(lang, [f"{lang} hits"], limit=50), limit=70)
        title, subtitle = meta["from-followed"]
        return _pack(title, subtitle, items)

    if key in ("trending", "charts"):
        queries = (
            [f"latest {lang} songs", f"new {lang} hits", f"trending {lang} songs"]
            if key == "trending"
            else [f"top {lang} songs", f"{lang} chart hits", f"popular {lang} songs"]
        )
        items = _expand_catalog(lang, queries, limit=80)
        title, subtitle = meta[key]
        return _pack(title, subtitle, items)

    if key == "made-for-you":
        items: list[dict] = []
        seeds = _top_artists_from_taste(user_id, limit=5) or popular_artists_for_language(lang)[:5]
        for artist in seeds:
            try:
                songs, _ = get_artist_songs(artist, language=lang, limit=28)
                items = _dedupe_songs(items + [_song_payload(s) for s in (songs or [])], limit=90)
            except Exception:
                try:
                    result = search_songs(artist, language=lang, search_type="singer", per_page=28)
                    items = _dedupe_songs(items + [_song_payload(s) for s in (result.get("items") or [])], limit=90)
                except Exception:
                    continue
            if len(items) >= 70:
                break
        if len(items) < 40:
            items = _dedupe_songs(items + _expand_catalog(lang, [f"{lang} hits"], limit=50), limit=80)
        title, subtitle = meta["made-for-you"]
        return _pack(title, subtitle, items)

    if key in ("discover-weekly", "discover"):
        items = _expand_catalog(
            lang,
            [
                f"top {lang} songs",
                f"best {lang} hits",
                f"new {lang} songs",
                f"popular {lang} songs",
            ],
            limit=90,
        )
        seeds = _top_artists_from_taste(user_id, limit=3)
        for artist in seeds:
            try:
                songs, _ = get_artist_songs(artist, language=lang, limit=20)
                items = _dedupe_songs(items + [_song_payload(s) for s in (songs or [])], limit=100)
            except Exception:
                continue
        title, subtitle = meta["discover-weekly"]
        return _pack(title, subtitle, items)

    # Daily Mix / Discover Weekly — always return a long filled playlist
    try:
        mixes = get_daily_mixes(user_id, language=lang)
    except Exception:
        mixes = []
    for mix in mixes:
        if str(mix.get("id", "")).lower() != key:
            continue
        items = list(mix.get("items") or [])
        cover_artist = mix.get("coverArtist") or ""
        if cover_artist and len(items) < 60:
            items = _dedupe_songs(items + _build_mix_tracks(cover_artist, lang, limit=80), limit=90)
        if len(items) < 50:
            items = _dedupe_songs(
                items
                + _expand_catalog(
                    lang,
                    [
                        f"{cover_artist} songs" if cover_artist else f"{lang} hits",
                        f"top {lang} songs",
                        f"best of {cover_artist}" if cover_artist else f"popular {lang}",
                    ],
                    limit=60,
                ),
                limit=90,
            )
        return _pack(
            mix.get("title") or "Daily Mix",
            mix.get("subtitle") or "Based on your taste",
            items,
        )

    # Unknown slug — still try a live Saavn browse so Search tiles never dead-end
    label = key.replace("-", " ").title() or "Collection"
    items = _expand_catalog(lang, [f"{label} songs", f"top {lang} songs"], limit=80)
    if items:
        return _pack(label, "Live online catalog", items)

    return {"slug": key, "title": "Collection", "subtitle": "Not found", "items": [], "total": 0, "covers": [], "error": "not_found"}


def get_music_home(user_id: str, language: Optional[str] = None) -> dict:
    user = User.query.get(user_id)
    # Song icons / rails follow the language chosen at signup (or profile)
    lang = language or (user.preferred_language if user else None) or "Hindi"

    recent = list_recent_plays(user_id, limit=12)
    liked = list_liked_songs(user_id, limit=12)

    from music.jiosaavn_service import _filter_items_by_language

    trending = []
    try:
        trending = _filter_items_by_language(get_new_releases(language=lang, limit=80) or [], lang, limit=48)
    except Exception:
        trending = []

    # Worldwide online shelf — every language, not only preferred
    world_songs = []
    language_shelves = []
    try:
        from music.jiosaavn_service import get_all_languages_catalog

        world = get_all_languages_catalog(per_language=40, total_limit=280)
        world_songs = [_song_payload(s) for s in (world.get("items") or [])][:100]
        counts = world.get("counts") or {}
        by_lang = world.get("byLanguage") or {}
        for lang_name in world.get("languages") or []:
            rows = [_song_payload(s) for s in (by_lang.get(lang_name) or [])][:40]
            if not rows:
                continue
            language_shelves.append(
                {
                    "language": lang_name,
                    "title": f"{lang_name} songs",
                    "subtitle": f"{counts.get(lang_name, len(rows))} online tracks",
                    "count": counts.get(lang_name, len(rows)),
                    "items": rows,
                }
            )
    except Exception:
        world_songs = []
        language_shelves = []

    made_for_you = []
    try:
        # Pure music personalization — no mood-tagged playlists in Only Music home
        seeds = _top_artists_from_taste(user_id, limit=2) or popular_artists_for_language(lang)[:2]
        if seeds:
            songs, _ = get_artist_songs(seeds[0], language=lang, limit=16)
            made_for_you = _filter_items_by_language(
                [_song_payload(s) for s in (songs or [])],
                lang,
                limit=12,
            )
        if not made_for_you:
            made_for_you = trending[:12]
    except Exception:
        made_for_you = trending[:12]

    charts = []
    try:
        charts = world_songs[:24] or _filter_items_by_language(
            get_new_releases(language=lang, limit=24) or [], lang, limit=12
        )
    except Exception:
        charts = []

    # Artists across all languages (preferred first)
    artists = [{"name": name, "language": lang} for name in popular_artists_for_language(lang)[:6]]
    for other in ("Hindi", "English", "Tamil", "Telugu", "Punjabi", "Kannada", "Korean", "Spanish"):
        if other == lang:
            continue
        for name in popular_artists_for_language(other)[:2]:
            artists.append({"name": name, "language": other})
        if len(artists) >= 16:
            break
    artists = artists[:16]

    movies = [m for m in MOVIES if (m.get("language") or "").lower() == lang.lower()]
    if not movies:
        # International languages may not have film tiles — keep empty or soft fallback
        movies = []
    genres = genres_for_home()
    festivals = [
        {"slug": g["slug"], "title": g["title"], "hint": g["hint"]}
        for g in genres_by_group("festivals")
    ]
    remixes = [
        {"slug": g["slug"], "title": g["title"], "hint": g["hint"]}
        for g in genres_by_group("remix")
    ]
    movie_vibes = [
        {"slug": g["slug"], "title": g["title"], "hint": g["hint"]}
        for g in genres_by_group("movies")
    ]
    vibes = [
        {"slug": g["slug"], "title": g["title"], "hint": g["hint"]}
        for g in genres_by_group("vibes")
    ]
    daily_mixes = []
    try:
        daily_mixes = get_daily_mixes(user_id, language=lang)
    except Exception:
        daily_mixes = []

    followed = list_followed_artists(user_id, limit=12)
    from_followed = []
    try:
        from_followed = get_followed_fresh(user_id, language=lang, limit=16)
    except Exception:
        from_followed = []

    return {
        "language": lang,
        "continueListening": recent[:8],
        "recentlyPlayed": recent,
        "likedSongs": liked,
        "madeForYou": made_for_you,
        "dailyMixes": daily_mixes,
        "fromFollowed": from_followed,
        "followedArtists": followed,
        "trending": trending,
        "charts": charts,
        "worldSongs": world_songs,
        "languageShelves": language_shelves,
        "popularArtists": artists,
        "movies": movies,
        "genres": genres,
        "vibes": vibes,
        "festivals": festivals,
        "remixes": remixes,
        "movieVibes": movie_vibes,
    }


def get_radio_station(
    artist: Optional[str] = None,
    song_name: Optional[str] = None,
    language: Optional[str] = None,
    limit: int = 24,
) -> list[dict]:
    """Build a radio-style queue from artist / song seed."""
    lang = language or "Hindi"
    items: list[dict] = []
    seen = set()

    def _add(tracks: list):
        for t in tracks or []:
            tid = t.get("id") or t.get("saavnId")
            if not tid or tid in seen:
                continue
            seen.add(tid)
            items.append(_song_payload(t))
            if len(items) >= limit:
                return True
        return False

    if artist:
        try:
            songs, _ = get_artist_songs(artist, language=lang, limit=limit)
            if _add(songs):
                return items
        except Exception:
            pass
        try:
            result = search_songs(artist, language=lang, search_type="singer", per_page=limit)
            if _add(result.get("items") or []):
                return items
        except Exception:
            pass

    seed = song_name or artist or f"top {lang} songs"
    try:
        tracks = search_saavn(seed, language=lang, limit=limit)
        _add(tracks)
    except Exception:
        pass

    if len(items) < 8:
        try:
            _add(get_new_releases(language=lang, limit=limit))
        except Exception:
            pass

    return items[:limit]
