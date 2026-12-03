import json
import os
import re
import urllib.error
import urllib.request

from models import MoodEnum

MOOD_KEYWORDS = {
    MoodEnum.HAPPY: ["happy", "joy", "excited", "great", "wonderful", "amazing", "love", "glad", "cheerful"],
    MoodEnum.SAD: ["sad", "depressed", "lonely", "cry", "unhappy", "miserable", "grief", "down", "hurt"],
    MoodEnum.ANGRY: ["angry", "furious", "mad", "rage", "annoyed", "frustrated", "hate", "irritated"],
    MoodEnum.RELAXED: ["relaxed", "calm", "peaceful", "chill", "serene", "tranquil", "easy", "rested"],
    MoodEnum.NEUTRAL: ["okay", "fine", "normal", "neutral", "alright", "meh", "average"],
}

_VALID = {m.value for m in MoodEnum}


def detect_mood_from_text(text: str, fallback: str = "NEUTRAL"):
    if not text or not text.strip():
        return fallback, 1.0

    lowered = text.lower()
    scores = {mood: 0 for mood in MoodEnum}
    for mood, keywords in MOOD_KEYWORDS.items():
        for kw in keywords:
            if kw in lowered:
                scores[mood] += 1

    best = max(scores, key=scores.get)
    total = sum(scores.values())
    if total == 0:
        return fallback, 0.6

    confidence = min(0.95, 0.5 + (scores[best] / max(total, 1)) * 0.45)
    return best.value, round(confidence, 2)


def _parse_mood_json(content: str, fallback: str):
    match = re.search(r"\{.*\}", content or "", re.DOTALL)
    if not match:
        return None
    try:
        data = json.loads(match.group())
    except json.JSONDecodeError:
        return None
    mood = str(data.get("mood", fallback)).upper()
    if mood not in _VALID:
        return None
    try:
        conf = float(data.get("confidence", 0.8))
    except (TypeError, ValueError):
        conf = 0.8
    return mood, conf


def _gemini_key() -> str:
    return (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_AI_API_KEY") or "").strip()


def detect_mood_with_gemini(text: str, api_key: str = "", fallback: str = "NEUTRAL"):
    key = (api_key or _gemini_key()).strip()
    if not key or not text.strip():
        return detect_mood_from_text(text, fallback)

    body = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            "Classify mood as one of: HAPPY, SAD, ANGRY, RELAXED, NEUTRAL. "
                            'Return JSON only: {"mood": "...", "confidence": 0.0-1.0}\n\n'
                            f"Text: {text}"
                        )
                    }
                ]
            }
        ],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 80},
    }
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={key}"
    )
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        content = (
            payload.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        parsed = _parse_mood_json(content, fallback)
        if parsed:
            return parsed
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError, KeyError, IndexError):
        pass

    return detect_mood_from_text(text, fallback)


def detect_mood_with_openai(text: str, api_key: str, fallback: str = "NEUTRAL"):
    if api_key:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=api_key)
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Classify mood as one of: HAPPY, SAD, ANGRY, RELAXED, NEUTRAL. "
                            'Return JSON only: {"mood": "...", "confidence": 0.0-1.0}'
                        ),
                    },
                    {"role": "user", "content": text},
                ],
                max_tokens=50,
            )
            content = response.choices[0].message.content or ""
            parsed = _parse_mood_json(content, fallback)
            if parsed:
                return parsed
        except Exception:
            pass

    # Cloud AI fallback (Gemini) when OpenAI missing/fails
    if _gemini_key():
        return detect_mood_with_gemini(text, fallback=fallback)

    return detect_mood_from_text(text, fallback)


def detect_mood_from_image_gemini(image_path: str, api_key: str = ""):
    key = (api_key or _gemini_key()).strip()
    if not key:
        return None, 0.0

    try:
        import base64

        with open(image_path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        ext = image_path.rsplit(".", 1)[-1].lower()
        mime = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext}"

        body = {
            "contents": [
                {
                    "parts": [
                        {
                            "text": (
                                "Classify the person's facial emotion/mood as one of: "
                                "HAPPY, SAD, ANGRY, RELAXED, NEUTRAL. "
                                'Return JSON only: {"mood": "...", "confidence": 0.0-1.0}'
                            )
                        },
                        {"inline_data": {"mime_type": mime, "data": b64}},
                    ]
                }
            ],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 80},
        }
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.0-flash:generateContent?key={key}"
        )
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        content = (
            payload.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        parsed = _parse_mood_json(content, "NEUTRAL")
        if parsed:
            return parsed
    except Exception:
        pass
    return None, 0.0


def detect_mood_from_image(image_path: str, api_key: str):
    if api_key:
        try:
            import base64

            from openai import OpenAI

            with open(image_path, "rb") as f:
                b64 = base64.b64encode(f.read()).decode()

            ext = image_path.rsplit(".", 1)[-1].lower()
            mime = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext}"

            client = OpenAI(api_key=api_key)
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": (
                                    "Classify the person's facial emotion/mood from this face photo as one of: "
                                    "HAPPY, SAD, ANGRY, RELAXED, NEUTRAL. "
                                    "Look at facial expression: smile=HAPPY, tears/downcast=SAD, "
                                    "frown/tension=ANGRY, calm/peaceful=RELAXED, flat=NEUTRAL. "
                                    'Return JSON: {"mood": "...", "confidence": 0.0-1.0}'
                                ),
                            },
                            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                        ],
                    }
                ],
                max_tokens=50,
            )
            content = response.choices[0].message.content or ""
            parsed = _parse_mood_json(content, "NEUTRAL")
            if parsed:
                return parsed
        except Exception:
            pass

    return detect_mood_from_image_gemini(image_path)
