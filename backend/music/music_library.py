from __future__ import annotations

from models import MoodEnum, Song, SUPPORTED_LANGUAGES
from music.jiosaavn_service import (
    enrich_track_metadata,
    get_new_releases,
    get_search_suggestions,
    mood_playlist_saavn,
    playback_mood_for_detected,
    prefill_playlist_streams,
    smart_search,
    therapeutic_message,
    _instant_browse_songs,
)


def get_songs_by_mood(mood: str, language: str = None, limit: int = 10) -> list[dict]:
    return mood_playlist_saavn(mood, language or "Hindi", limit=limit)


def _local_offline_mood_songs(mood: str, language: str | None, limit: int) -> list[dict]:
    """Fallback pack from seeded offline catalog (always playable locally)."""
    try:
        from models import MoodEnum, Song

        detected = (mood or "NEUTRAL").upper()
        try:
            mood_enum = MoodEnum(detected)
        except ValueError:
            mood_enum = MoodEnum.NEUTRAL
        q = Song.query.filter_by(source="local", mood=mood_enum)
        if language and language.lower() not in ("global", "all", "any"):
            q = q.filter(Song.language.ilike(language))
        rows = q.order_by(Song.song_name).limit(max(limit, 8)).all()
        if not rows:
            rows = (
                Song.query.filter_by(source="local", mood=mood_enum)
                .order_by(Song.song_name)
                .limit(max(limit, 8))
                .all()
            )
        items = []
        for song in rows:
            payload = song.to_dict()
            if song.audio_file:
                payload["audioUrl"] = f"/api/songs/{song.id}/audio"
                payload["playUrl"] = f"/api/songs/{song.id}/stream"
                payload["offline"] = True
            items.append(payload)
        return items
    except Exception:
        return []


def get_mood_playlist(mood: str, language: str, limit: int = 20, fast: bool = False, prefill: bool = True) -> list[dict]:
    detected = (mood or "NEUTRAL").upper()
    playback = playback_mood_for_detected(detected)
    playlist = mood_playlist_saavn(detected, language, limit=limit, fast=fast)
    if not playlist:
        playlist = _local_offline_mood_songs(detected, language, limit)
    note = therapeutic_message(detected)
    for track in playlist:
        track.setdefault("detectedMood", detected)
        track.setdefault("playbackMood", playback)
        track.setdefault("therapeuticNote", note)
    if fast and prefill:
        playlist = prefill_playlist_streams(playlist, count=3)
    return playlist


def get_mood_song(mood: str, language: str):
    playlist = get_mood_playlist(mood, language, limit=1)
    return playlist[0] if playlist else None


def search_songs(
    query: str = "",
    language: str = None,
    mood: str = None,
    page: int = 1,
    per_page: int = 60,
    search_type: str = "auto",
    prefer: str = None,
) -> dict:
    page = max(1, int(page or 1))
    per_page = min(max(int(per_page or 60), 10), 100)

    if not query or not query.strip():
        # Empty browse stays on home/preferred language
        home_lang = prefer or language
        items = get_new_releases(language=home_lang, limit=max(per_page, 80))
        if not items:
            items = _instant_browse_songs(home_lang, per_page)
        return {
            "items": items,
            "total": len(items),
            "page": 1,
            "pages": 1,
            "hasMore": False,
            "searchType": "new",
            "title": "New & trending songs",
            "subtitle": "Latest releases · updated live",
            "source": "moodsync",
        }

    # Provider-backed page (native Saavn for browse/vibe queries + Load more)
    result = smart_search(
        query.strip(),
        search_type=search_type or "auto",
        language=language,
        limit=per_page,
        prefer_language=prefer,
        page=page,
    )

    page_items = list(result.get("items") or [])
    if mood and mood != "All":
        page_items = [{**t, "mood": mood} for t in page_items]

    try:
        from music.jiosaavn_service import _ensure_song_images

        page_items = _ensure_song_images(page_items)
    except Exception:
        pass

    total = int(result.get("total") or 0)
    has_more = bool(result.get("hasMore")) if "hasMore" in result else len(page_items) >= per_page

    result["items"] = page_items
    result["page"] = page
    result["hasMore"] = has_more
    result["total"] = max(total, (page - 1) * per_page + len(page_items))
    result["pages"] = (
        max(1, (result["total"] + per_page - 1) // per_page) if result["total"] else page
    )
    return result


def get_suggestions(query: str, language: str = None) -> list[dict]:
    return get_search_suggestions(query, language=language)


def _entity_key(name: str) -> str:
    return (name or "").strip().lower()


def grouped_search(
    query: str,
    language: str = None,
    song_limit: int = 40,
    prefer: str = None,
) -> dict:
    """Spotify-style search: artists, actors, movies, and songs in one response."""
    q = (query or "").strip()
    if not q:
        return {
            "query": "",
            "artists": [],
            "actors": [],
            "movies": [],
            "songs": [],
            "totalSongs": 0,
            "title": "Search",
            "subtitle": "",
        }

    # Suggestions + songs are global when language=Global; prefer only soft-ranks
    suggestions = get_search_suggestions(q, language=language, limit=48)
    song_pack = search_songs(
        q,
        language=language,
        page=1,
        per_page=min(max(song_limit, 120), 200),
        search_type="auto",
        prefer=prefer,
    )
    songs = song_pack.get("items") or []

    artists: list[dict] = []
    actors: list[dict] = []
    movies: list[dict] = []
    seen_artists: set[str] = set()
    seen_actors: set[str] = set()
    seen_movies: set[str] = set()

    def add_artist(name: str, image_url: str | None = None, subtitle: str = "Artist"):
        key = _entity_key(name)
        if not key or key in seen_artists or len(artists) >= 14:
            return
        # Prefer singer over actor slot when same name appears as both
        seen_artists.add(key)
        artists.append(
            {
                "name": name.strip(),
                "imageUrl": image_url,
                "subtitle": subtitle,
                "type": "singer",
            }
        )

    def add_actor(name: str, image_url: str | None = None, subtitle: str = "Actor"):
        key = _entity_key(name)
        if not key or key in seen_actors or key in seen_artists or len(actors) >= 12:
            return
        seen_actors.add(key)
        actors.append(
            {
                "name": name.strip(),
                "imageUrl": image_url,
                "subtitle": subtitle,
                "type": "hero",
            }
        )

    def add_movie(name: str, image_url: str | None = None, subtitle: str = "Movie / album"):
        key = _entity_key(name)
        if not key or key in seen_movies or len(movies) >= 14:
            return
        seen_movies.add(key)
        movies.append(
            {
                "name": name.strip(),
                "imageUrl": image_url,
                "subtitle": subtitle,
                "type": "movie",
            }
        )

    for s in suggestions:
        stype = s.get("type")
        label = (s.get("label") or s.get("query") or "").strip()
        if not label:
            continue
        image = s.get("imageUrl")
        if stype == "singer":
            add_artist(label, image, s.get("subtitle") or "Artist")
        elif stype == "hero":
            add_actor(label, image, s.get("subtitle") or "Actor")
        elif stype == "movie":
            add_movie(label, image, s.get("subtitle") or "Movie / album")

    # Fill gaps from song metadata
    for song in songs:
        artist = (song.get("artist") or "").strip()
        if artist:
            # Take first credited name for profile cards
            primary = artist.split(",")[0].strip()
            add_artist(primary, song.get("imageUrl"), "Artist")
        movie = (song.get("movie") or song.get("album") or "").strip()
        if movie and movie.lower() not in {"unknown", "various artists", "single"}:
            add_movie(movie, song.get("imageUrl"), "Movie / album")

    return {
        "query": q,
        "artists": artists,
        "actors": actors,
        "movies": movies,
        "songs": songs,
        "totalSongs": song_pack.get("total") or len(songs),
        "hasMore": bool(song_pack.get("hasMore")),
        "title": song_pack.get("title") or f'Results for "{q}"',
        "subtitle": song_pack.get("subtitle") or "Grouped by artists, actors, movies & songs",
        "source": song_pack.get("source") or "saavn",
    }


def get_languages() -> list[str]:
    return list(SUPPORTED_LANGUAGES)
