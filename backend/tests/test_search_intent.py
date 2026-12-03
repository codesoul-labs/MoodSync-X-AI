from music.jiosaavn_service import _detect_search_type, parse_search_intent


def test_parse_bhakti_with_artist_suffix():
    intent = parse_search_intent("bhakti songs Anup Jalota")
    assert intent["genre"] == "bhakti"
    assert intent["artist"]
    assert "jalota" in intent["artist"].lower()


def test_parse_artist_then_bhajan():
    intent = parse_search_intent("Anup Jalota bhajan songs")
    assert intent["genre"] == "bhakti"
    assert "jalota" in (intent["artist"] or "").lower()


def test_parse_by_artist():
    intent = parse_search_intent("romantic songs by Arijit Singh")
    assert intent["genre"] == "romantic"
    assert "arijit" in (intent["artist"] or "").lower()


def test_parse_song_and_singer():
    intent = parse_search_intent("Tum Hi Ho Arijit Singh")
    assert intent["title"]
    assert "tum hi ho" in intent["title"].lower()
    assert intent["artist"]
    assert "arijit" in intent["artist"].lower()
    assert "singh" in intent["artist"].lower()


def test_shape_of_you_not_split_as_artist():
    intent = parse_search_intent("Shape of You")
    assert intent["artist"] is None
    assert intent["title"] is None


def test_parse_song_by_singer():
    intent = parse_search_intent("Kesariya by Arijit Singh")
    assert "kesariya" in (intent["title"] or "").lower()
    assert "arijit" in (intent["artist"] or "").lower()


def test_bhakti_songs_not_treated_as_singer():
    assert _detect_search_type("bhakti songs", "auto") == "auto"
    assert _detect_search_type("devotional songs", "auto") == "auto"


def test_real_singer_songs_still_singer():
    assert _detect_search_type("Arijit Singh songs", "auto") == "singer"


def test_plain_song_title_stays_auto():
    assert _detect_search_type("Kesariya", "auto") == "auto"
    intent = parse_search_intent("Kesariya")
    assert intent["genre"] is None
    assert intent["artist"] is None
