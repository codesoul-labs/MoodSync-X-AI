"""Google Sign-In — verify ID tokens from Google Identity Services."""

from __future__ import annotations

import logging
import os
import secrets
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

import bcrypt

from models import User, db

logger = logging.getLogger(__name__)

TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"


def google_client_ids() -> list[str]:
    raw = (
        os.getenv("GOOGLE_CLIENT_ID", "").strip()
        or os.getenv("VITE_GOOGLE_CLIENT_ID", "").strip()
    )
    extras = os.getenv("GOOGLE_CLIENT_IDS", "").strip()
    ids = [raw] if raw else []
    if extras:
        ids.extend(x.strip() for x in extras.split(",") if x.strip())
    seen: set[str] = set()
    out: list[str] = []
    for i in ids:
        if i not in seen:
            seen.add(i)
            out.append(i)
    return out


def google_sign_in_configured() -> bool:
    return bool(google_client_ids())


def verify_google_id_token(credential: str) -> dict[str, Any]:
    """Validate Google ID token via Google's tokeninfo endpoint (no extra pip deps)."""
    client_ids = google_client_ids()
    if not client_ids:
        raise RuntimeError("GOOGLE_CLIENT_ID is not configured")

    url = f"{TOKENINFO_URL}?{urlencode({'id_token': credential})}"
    try:
        with urlopen(url, timeout=12) as resp:
            import json

            claims = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        raise ValueError("Invalid Google ID token") from exc
    except URLError as exc:
        raise ValueError("Could not reach Google to verify sign-in") from exc

    aud = str(claims.get("aud") or "")
    if aud not in client_ids:
        raise ValueError("Google token audience mismatch — check GOOGLE_CLIENT_ID")

    iss = str(claims.get("iss") or "")
    if iss not in {"accounts.google.com", "https://accounts.google.com"}:
        raise ValueError("Invalid Google token issuer")

    return claims


def upsert_user_from_google(claims: dict[str, Any], *, preferred_language: str = "English") -> tuple[User, bool]:
    """Return (user, created)."""
    sub = str(claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    name = (str(claims.get("name") or "").strip() or email.split("@")[0] or "Google User")[:120]
    email_verified = str(claims.get("email_verified", "")).lower() in {"true", "1"} or claims.get("email_verified") is True

    if not sub or not email:
        raise ValueError("Google account is missing email")

    if not email_verified:
        raise ValueError("Google email is not verified")

    user = User.query.filter_by(google_sub=sub).first()
    created = False
    if not user:
        user = User.query.filter_by(email=email).first()

    if user:
        user.google_sub = sub
        if (user.auth_provider or "local") == "local":
            user.auth_provider = "local+google"
        elif user.auth_provider != "local+google":
            user.auth_provider = "google"
        user.email_verified = True
        if name and (not user.name or user.name == user.email.split("@")[0]):
            user.name = name
    else:
        random_pw = secrets.token_urlsafe(32)
        hashed = bcrypt.hashpw(random_pw.encode(), bcrypt.gensalt()).decode()
        user = User(
            name=name,
            email=email,
            password=hashed,
            password_plain=None,
            preferred_language=preferred_language or "English",
            email_verified=True,
            google_sub=sub,
            auth_provider="google",
        )
        db.session.add(user)
        created = True

    db.session.commit()
    return user, created
