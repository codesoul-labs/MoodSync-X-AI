"""Local offline catalog — every row gets a playable mood audio file."""

from models import MoodEnum, Song, db
from services.audio_service import pick_audio_for_mood

# (song_name, artist, mood, language, movie, album)
SONGS_DATA = [
    # English
    ("Happy", "Pharrell Williams", MoodEnum.HAPPY, "English", "", "Happy"),
    ("Shape of You", "Ed Sheeran", MoodEnum.HAPPY, "English", "", "Divide"),
    ("Blinding Lights", "The Weeknd", MoodEnum.NEUTRAL, "English", "", "After Hours"),
    ("Someone Like You", "Adele", MoodEnum.SAD, "English", "", "21"),
    ("Perfect", "Ed Sheeran", MoodEnum.RELAXED, "English", "", "Divide"),
    ("Levitating", "Dua Lipa", MoodEnum.HAPPY, "English", "", "Future Nostalgia"),
    ("Stay", "The Kid LAROI", MoodEnum.SAD, "English", "", "F*CK LOVE 3"),
    ("As It Was", "Harry Styles", MoodEnum.NEUTRAL, "English", "", "Harry's House"),
    ("Heat Waves", "Glass Animals", MoodEnum.RELAXED, "English", "", "Dreamland"),
    ("Believer", "Imagine Dragons", MoodEnum.ANGRY, "English", "", "Evolve"),
    ("Enemy", "Imagine Dragons", MoodEnum.ANGRY, "English", "", "Mercury"),
    ("Flowers", "Miley Cyrus", MoodEnum.HAPPY, "English", "", "Endless Summer Vacation"),
    ("Drivers License", "Olivia Rodrigo", MoodEnum.SAD, "English", "", "SOUR"),
    ("Night Changes", "One Direction", MoodEnum.RELAXED, "English", "", "Four"),
    ("Senorita", "Shawn Mendes", MoodEnum.HAPPY, "English", "", "Shawn Mendes"),
    ("Starboy", "The Weeknd", MoodEnum.NEUTRAL, "English", "", "Starboy"),
    ("Counting Stars", "OneRepublic", MoodEnum.HAPPY, "English", "", "Native"),
    ("Demons", "Imagine Dragons", MoodEnum.ANGRY, "English", "", "Night Visions"),
    ("Photograph", "Ed Sheeran", MoodEnum.SAD, "English", "", "x"),
    ("Lovely", "Billie Eilish", MoodEnum.SAD, "English", "", "Lovely"),

    # Hindi / Bollywood
    ("Tum Hi Ho", "Arijit Singh", MoodEnum.SAD, "Hindi", "Aashiqui 2", "Aashiqui 2"),
    ("Kal Ho Naa Ho", "Sonu Nigam", MoodEnum.SAD, "Hindi", "Kal Ho Naa Ho", "Kal Ho Naa Ho"),
    ("Kesariya", "Arijit Singh", MoodEnum.NEUTRAL, "Hindi", "Brahmastra", "Brahmastra"),
    ("Apna Time Aayega", "Ranveer Singh", MoodEnum.HAPPY, "Hindi", "Gully Boy", "Gully Boy"),
    ("Balam Pichkari", "Vishal Dadlani", MoodEnum.HAPPY, "Hindi", "Yeh Jawaani Hai Deewani", "Yeh Jawaani Hai Deewani"),
    ("Channa Mereya", "Arijit Singh", MoodEnum.SAD, "Hindi", "Ae Dil Hai Mushkil", "Ae Dil Hai Mushkil"),
    ("Kabira", "Tochi Raina", MoodEnum.RELAXED, "Hindi", "Yeh Jawaani Hai Deewani", "Yeh Jawaani Hai Deewani"),
    ("Jhoome Jo Pathaan", "Vishal & Shekhar", MoodEnum.HAPPY, "Hindi", "Pathaan", "Pathaan"),
    ("Raabta", "Arijit Singh", MoodEnum.RELAXED, "Hindi", "Agent Vinod", "Agent Vinod"),
    ("Tera Ban Jaunga", "Akhil Sachdeva", MoodEnum.SAD, "Hindi", "Kabir Singh", "Kabir Singh"),
    ("Besharam Rang", "Shilpa Rao", MoodEnum.HAPPY, "Hindi", "Pathaan", "Pathaan"),
    ("What Jhumka", "Arijit Singh", MoodEnum.HAPPY, "Hindi", "Rocky Aur Rani", "Rocky Aur Rani"),
    ("Satranga", "Arijit Singh", MoodEnum.SAD, "Hindi", "Animal", "Animal"),
    ("Arjan Vailly", "Bhupinder Babbal", MoodEnum.ANGRY, "Hindi", "Animal", "Animal"),
    ("Hua Main", "Raghav Chaitanya", MoodEnum.NEUTRAL, "Hindi", "Animal", "Animal"),
    ("Tere Hawale", "Arijit Singh", MoodEnum.RELAXED, "Hindi", "Laal Singh Chaddha", "Laal Singh Chaddha"),
    ("Kesariya Dance Mix", "Pritam", MoodEnum.HAPPY, "Hindi", "Brahmastra", "Brahmastra"),
    ("Illuminati", "Sushin Shyam", MoodEnum.ANGRY, "Hindi", "Aavesham", "Aavesham"),
    ("Agar Tum Saath Ho", "Arijit Singh", MoodEnum.SAD, "Hindi", "Tamasha", "Tamasha"),
    ("Gerua", "Arijit Singh", MoodEnum.RELAXED, "Hindi", "Dilwale", "Dilwale"),
    ("Galliyan", "Ankit Tiwari", MoodEnum.SAD, "Hindi", "Ek Villain", "Ek Villain"),
    ("Zaalima", "Arijit Singh", MoodEnum.NEUTRAL, "Hindi", "Raees", "Raees"),
    ("Nashe Si Chadh Gayi", "Arijit Singh", MoodEnum.HAPPY, "Hindi", "Befikre", "Befikre"),
    ("Dil Diyan Gallan", "Atif Aslam", MoodEnum.RELAXED, "Hindi", "Tiger Zinda Hai", "Tiger Zinda Hai"),
    ("Jeene Laga Hoon", "Atif Aslam", MoodEnum.SAD, "Hindi", "Ramaiya Vastavaiya", "Ramaiya Vastavaiya"),
    ("Pee Loon", "Mohit Chauhan", MoodEnum.RELAXED, "Hindi", "Once Upon A Time in Mumbaai", "Once Upon A Time in Mumbaai"),
    ("Kun Faya Kun", "A.R. Rahman", MoodEnum.RELAXED, "Hindi", "Rockstar", "Rockstar"),
    ("Nadaan Parinde", "Mohit Chauhan", MoodEnum.ANGRY, "Hindi", "Rockstar", "Rockstar"),
    ("Sunn Raha Hai", "Arijit Singh", MoodEnum.SAD, "Hindi", "Aashiqui 2", "Aashiqui 2"),
    ("Phir Le Aya Dil", "Arijit Singh", MoodEnum.SAD, "Hindi", "Barfi", "Barfi"),

    # Punjabi
    ("Filhall", "B Praak", MoodEnum.SAD, "Punjabi", "Filhall", "Filhall"),
    ("Excuses", "AP Dhillon", MoodEnum.NEUTRAL, "Punjabi", "", "Excuses"),
    ("Brown Munde", "AP Dhillon", MoodEnum.HAPPY, "Punjabi", "", "Brown Munde"),
    ("Lover", "Diljit Dosanjh", MoodEnum.HAPPY, "Punjabi", "", "Lover"),
    ("Born to Shine", "Diljit Dosanjh", MoodEnum.ANGRY, "Punjabi", "", "G.O.A.T."),
    ("Proper Patola", "Diljit Dosanjh", MoodEnum.HAPPY, "Punjabi", "Namaste England", "Namaste England"),
    ("Softly", "Karan Aujla", MoodEnum.NEUTRAL, "Punjabi", "", "Softly"),
    ("52 Bars", "Karan Aujla", MoodEnum.ANGRY, "Punjabi", "", "Making Memories"),

    # Tamil / Telugu / Kannada / Malayalam
    ("Why This Kolaveri", "Dhanush", MoodEnum.HAPPY, "Tamil", "3", "3"),
    ("Rowdy Baby", "Dhanush", MoodEnum.HAPPY, "Tamil", "Maari 2", "Maari 2"),
    ("Vaathi Coming", "Anirudh Ravichander", MoodEnum.HAPPY, "Tamil", "Master", "Master"),
    ("Arabic Kuthu", "Anirudh Ravichander", MoodEnum.HAPPY, "Tamil", "Beast", "Beast"),
    ("Kaavaalaa", "Shilpa Rao", MoodEnum.HAPPY, "Tamil", "Jailer", "Jailer"),
    ("Inkem Inkem", "Sid Sriram", MoodEnum.SAD, "Telugu", "Geetha Govindam", "Geetha Govindam"),
    ("Butta Bomma", "Armaan Malik", MoodEnum.HAPPY, "Telugu", "Ala Vaikunthapurramuloo", "Ala Vaikunthapurramuloo"),
    ("Samajavaragamana", "Sid Sriram", MoodEnum.RELAXED, "Telugu", "Ala Vaikunthapurramuloo", "Ala Vaikunthapurramuloo"),
    ("Oo Antava", "Indravathi Chauhan", MoodEnum.HAPPY, "Telugu", "Pushpa", "Pushpa"),
    ("Srivalli", "Sid Sriram", MoodEnum.RELAXED, "Telugu", "Pushpa", "Pushpa"),
    ("Belageddu", "Vijay Prakash", MoodEnum.HAPPY, "Kannada", "Kirik Party", "Kirik Party"),
    ("Belakina Kavithe", "Sonu Nigam", MoodEnum.SAD, "Kannada", "Mungaru Male", "Mungaru Male"),
    ("Malare", "Vijay Yesudas", MoodEnum.SAD, "Malayalam", "Premam", "Premam"),
    ("Jimikki Kammal", "Vineeth Sreenivasan", MoodEnum.HAPPY, "Malayalam", "Velipadinte Pusthakam", "Velipadinte Pusthakam"),

    # More Indian languages
    ("Zingaat", "Ajay-Atul", MoodEnum.HAPPY, "Marathi", "Sairat", "Sairat"),
    ("Yad Lagla", "Ajay-Atul", MoodEnum.SAD, "Marathi", "Sairat", "Sairat"),
    ("Ami Je Tomar", "Arijit Singh", MoodEnum.SAD, "Bengali", "Bhool Bhulaiyaa 2", "Bhool Bhulaiyaa 2"),
    ("Bojhena Shey Bojhena", "Arijit Singh", MoodEnum.SAD, "Bengali", "Bojhena Shey Bojhena", "Bojhena Shey Bojhena"),
    ("Dholida", "Navraj Hans", MoodEnum.HAPPY, "Gujarati", "LoveYatri", "LoveYatri"),
    ("Chogada", "Darshan Raval", MoodEnum.HAPPY, "Gujarati", "Loveratri", "Loveratri"),
    ("Lollipop Lagelu", "Pawan Singh", MoodEnum.HAPPY, "Bhojpuri", "", "Lollipop Lagelu"),
    ("2 Number", "Pawan Singh", MoodEnum.HAPPY, "Bhojpuri", "", "2 Number"),
    ("52 Gaj Ka Daman", "Renuka Panwar", MoodEnum.HAPPY, "Haryanvi", "", "52 Gaj Ka Daman"),
    ("Teri Aankhya Ka Yo Kajal", "DC Madana", MoodEnum.HAPPY, "Haryanvi", "", "Teri Aankhya"),

    # Global
    ("Despacito", "Luis Fonsi", MoodEnum.HAPPY, "Spanish", "", "Despacito"),
    ("Bailando", "Enrique Iglesias", MoodEnum.HAPPY, "Spanish", "", "Sex and Love"),
    ("Dynamite", "BTS", MoodEnum.HAPPY, "Korean", "", "Dynamite"),
    ("Butter", "BTS", MoodEnum.HAPPY, "Korean", "", "Butter"),
    ("Pink Venom", "BLACKPINK", MoodEnum.ANGRY, "Korean", "", "Born Pink"),
    ("How You Like That", "BLACKPINK", MoodEnum.HAPPY, "Korean", "", "The Album"),
    ("Suzume", "RADWIMPS", MoodEnum.SAD, "Japanese", "Suzume", "Suzume"),
    ("Shinunoga E-Wa", "Fujii Kaze", MoodEnum.RELAXED, "Japanese", "", "Help Ever Hurt Never"),
    ("La Vie En Rose", "Édith Piaf", MoodEnum.RELAXED, "French", "", "La Vie En Rose"),
    ("Dernière Danse", "Indila", MoodEnum.SAD, "French", "", "Mini World"),
]


def _parse_row(row):
    name, artist, mood, language = row[:4]
    movie = row[4] if len(row) > 4 else ""
    album = row[5] if len(row) > 5 else movie or name
    return name, artist, mood, language, movie, album


def _backfill_audio_files() -> int:
    """Ensure every local song has a mood-matched offline audio file."""
    updated = 0
    locals_ = Song.query.filter_by(source="local").order_by(Song.song_name).all()
    for idx, song in enumerate(locals_):
        mood_val = song.mood.value if hasattr(song.mood, "value") else str(song.mood)
        wanted = pick_audio_for_mood(mood_val, idx)
        if song.audio_file != wanted:
            song.audio_file = wanted
            updated += 1
    if updated:
        db.session.commit()
    return updated


def seed_songs():
    """Seed / expand full offline catalog and attach playable local audio."""
    existing = {
        (s.song_name.lower(), s.artist.lower()): s
        for s in Song.query.filter_by(source="local").all()
    }

    added = 0
    for idx, row in enumerate(SONGS_DATA):
        name, artist, mood, language, movie, album = _parse_row(row)
        key = (name.lower(), artist.lower())
        audio = pick_audio_for_mood(mood.value, idx)
        if key in existing:
            song = existing[key]
            dirty = False
            if not song.audio_file:
                song.audio_file = audio
                dirty = True
            if (song.movie or "") != (movie or ""):
                song.movie = movie
                dirty = True
            if (song.album or "") != (album or ""):
                song.album = album
                dirty = True
            if dirty:
                added += 1
            continue
        db.session.add(
            Song(
                song_name=name,
                artist=artist,
                mood=mood,
                language=language,
                movie=movie,
                album=album,
                source="local",
                audio_file=audio,
            )
        )
        added += 1

    if added:
        db.session.commit()

    _backfill_audio_files()
