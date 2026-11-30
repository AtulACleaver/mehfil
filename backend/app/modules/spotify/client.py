"""Spotify OAuth 2.0, Playlist Import/Sync, and Spotify Connect Playback Client."""

import base64
import time
from urllib.parse import urlencode
import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import SpotifyToken

SPOTIFY_AUTH_URL = "https://accounts.spotify.com/authorize"
SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token"
SPOTIFY_API_BASE = "https://api.spotify.com/v1"

SCOPES = " ".join([
    "playlist-read-private",
    "playlist-read-collaborative",
    "user-read-private",
    "user-read-email",
    "user-read-playback-state",
    "user-modify-playback-state",
    "user-read-currently-playing",
    "streaming",
])


def get_authorize_url(redirect_uri: str | None = None, state: str = "mehfil") -> str:
    params = {
        "client_id": settings.spotify_client_id,
        "response_type": "code",
        "redirect_uri": redirect_uri or settings.effective_spotify_redirect_uri,
        "scope": SCOPES,
        "state": state,
        "show_dialog": "true",
    }
    return f"{SPOTIFY_AUTH_URL}?{urlencode(params)}"


def _basic_auth_header() -> dict[str, str]:
    raw = f"{settings.spotify_client_id}:{settings.spotify_client_secret}".encode()
    b64 = base64.b64encode(raw).decode()
    return {"Authorization": f"Basic {b64}"}


def _extract_spotify_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        err = data.get("error")
        if isinstance(err, dict):
            return err.get("message") or resp.text
        return str(err or resp.text)
    except Exception:
        return resp.text or f"HTTP {resp.status_code}"


async def exchange_code_for_token(code: str, db: Session, redirect_uri: str | None = None) -> SpotifyToken:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={**_basic_auth_header(), "Content-Type": "application/x-www-form-urlencoded"},
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri or settings.effective_spotify_redirect_uri,
            },
        )
        resp.raise_for_status()
        data = resp.json()

        me_resp = await client.get(
            f"{SPOTIFY_API_BASE}/me",
            headers={"Authorization": f"Bearer {data['access_token']}"},
        )
        me_data = me_resp.json() if me_resp.status_code == 200 else {}

    token = db.query(SpotifyToken).filter(SpotifyToken.id == 1).first()
    if not token:
        token = SpotifyToken(id=1)
        db.add(token)

    token.access_token = data["access_token"]
    if data.get("refresh_token"):
        token.refresh_token = data["refresh_token"]
    token.expires_at = time.time() + int(data.get("expires_in", 3600)) - 60
    token.spotify_user_id = me_data.get("id")
    token.display_name = me_data.get("display_name") or me_data.get("id")
    db.commit()
    db.refresh(token)
    return token


async def get_valid_access_token(db: Session) -> str | None:
    token = db.query(SpotifyToken).filter(SpotifyToken.id == 1).first()
    if not token:
        return None
    if time.time() < token.expires_at:
        return token.access_token

    if not token.refresh_token:
        return None

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={**_basic_auth_header(), "Content-Type": "application/x-www-form-urlencoded"},
            data={
                "grant_type": "refresh_token",
                "refresh_token": token.refresh_token,
            },
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        token.access_token = data["access_token"]
        if data.get("refresh_token"):
            token.refresh_token = data["refresh_token"]
        token.expires_at = time.time() + int(data.get("expires_in", 3600)) - 60
        db.commit()
        return token.access_token


async def fetch_user_playlists(access_token: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            f"{SPOTIFY_API_BASE}/me/playlists",
            params={"limit": 50},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        resp.raise_for_status()
        items = resp.json().get("items", [])
        return [
            {
                "spotify_id": p["id"],
                "name": p["name"],
                "description": p.get("description") or "",
                "image_url": p["images"][0]["url"] if p.get("images") else None,
                "track_count": (p.get("items") or p.get("tracks") or {}).get("total", 0),
            }
            for p in items
            if p
        ]


async def fetch_playlist_details_and_tracks(access_token: str, spotify_playlist_id: str) -> tuple[dict, list[dict]]:
    async with httpx.AsyncClient(timeout=20.0) as client:
        pl_resp = await client.get(
            f"{SPOTIFY_API_BASE}/playlists/{spotify_playlist_id}",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        pl_resp.raise_for_status()
        pl_data = pl_resp.json()

        tracks: list[dict] = []
        next_url: str | None = f"{SPOTIFY_API_BASE}/playlists/{spotify_playlist_id}/items?limit=100"
        while next_url:
            tr_resp = await client.get(next_url, headers={"Authorization": f"Bearer {access_token}"})
            if tr_resp.status_code == 404 and "/items" in next_url:
                next_url = next_url.replace("/items", "/tracks")
                tr_resp = await client.get(next_url, headers={"Authorization": f"Bearer {access_token}"})
            tr_resp.raise_for_status()
            payload = tr_resp.json()
            for entry in payload.get("items", []):
                tr = entry.get("item") or entry.get("track")
                if not tr or not tr.get("id") or tr.get("is_local") or tr.get("type") == "episode":
                    continue
                album = tr.get("album") or {}
                release_date = album.get("release_date") or ""
                release_year = int(release_date[:4]) if len(release_date) >= 4 and release_date[:4].isdigit() else None
                images = album.get("images") or []
                tracks.append({
                    "spotify_id": tr["id"],
                    "uri": tr["uri"],
                    "name": tr["name"],
                    "artists": [a["name"] for a in tr.get("artists", [])],
                    "album_name": album.get("name") or "",
                    "album_art_url": images[0]["url"] if images else None,
                    "duration_ms": tr.get("duration_ms", 0),
                    "release_year": release_year,
                    "popularity": tr.get("popularity"),
                    "isrc": (tr.get("external_ids") or {}).get("isrc"),
                })
            next_url = payload.get("next")

        playlist_meta = {
            "spotify_id": pl_data["id"],
            "name": pl_data["name"],
            "description": pl_data.get("description") or "",
            "image_url": pl_data["images"][0]["url"] if pl_data.get("images") else None,
        }
        return playlist_meta, tracks


async def spotify_get_devices(access_token: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{SPOTIFY_API_BASE}/me/player/devices",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code != 200:
            return []
        return resp.json().get("devices", [])


async def spotify_get_playback(access_token: str) -> dict | None:
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{SPOTIFY_API_BASE}/me/player",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code != 200:
            return None
        return resp.json()


async def spotify_transfer_playback(access_token: str, device_id: str, play: bool = False) -> tuple[bool, str]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.put(
            f"{SPOTIFY_API_BASE}/me/player",
            json={"device_ids": [device_id], "play": play},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code in (200, 202, 204):
            return True, "ok"
        return False, _extract_spotify_error(resp)


async def spotify_play(
    access_token: str,
    uri: str | None = None,
    position_ms: int = 0,
    device_id: str | None = None,
) -> tuple[bool, str]:
    params = {"device_id": device_id} if device_id else {}
    body = {"uris": [uri], "position_ms": max(0, position_ms)} if uri else None
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.put(
            f"{SPOTIFY_API_BASE}/me/player/play",
            params=params,
            json=body,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code in (200, 202, 204):
            return True, "ok"
        return False, _extract_spotify_error(resp)


async def spotify_pause(access_token: str, device_id: str | None = None) -> tuple[bool, str]:
    params = {"device_id": device_id} if device_id else {}
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.put(
            f"{SPOTIFY_API_BASE}/me/player/pause",
            params=params,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code in (200, 202, 204):
            return True, "ok"
        return False, _extract_spotify_error(resp)


async def spotify_seek(access_token: str, position_ms: int, device_id: str | None = None) -> tuple[bool, str]:
    params: dict[str, str | int] = {"position_ms": max(0, position_ms)}
    if device_id:
        params["device_id"] = device_id
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.put(
            f"{SPOTIFY_API_BASE}/me/player/seek",
            params=params,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code in (200, 202, 204):
            return True, "ok"
        return False, _extract_spotify_error(resp)


async def spotify_volume(access_token: str, volume_percent: int, device_id: str | None = None) -> tuple[bool, str]:
    params: dict[str, str | int] = {"volume_percent": max(0, min(100, volume_percent))}
    if device_id:
        params["device_id"] = device_id
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.put(
            f"{SPOTIFY_API_BASE}/me/player/volume",
            params=params,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code in (200, 202, 204):
            return True, "ok"
        return False, _extract_spotify_error(resp)
