"""FastAPI routes for AI Party DJ."""

import os
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db.database import get_db
from app.db.models import DJSession, Playlist, QueueItem, SpotifyToken, Track, TrackAnalysis
from app.modules.analysis.analyzer import analyze_track_dicts_batch, build_track_analysis
from app.modules.analysis.demo_seed import DEMO_PLAYLIST
from app.modules.dj_engine.engine import compute_start_position_ms, interpret_mood_command, rebuild_queue
from app.modules.dj_engine.presets import MOOD_PRESETS
from app.modules.playback.adapter import playback_manager
from app.modules.spotify.client import (
    exchange_code_for_token,
    fetch_playlist_details_and_tracks,
    fetch_user_playlists,
    get_authorize_url,
    get_valid_access_token,
    spotify_get_devices,
    spotify_transfer_playback,
)
from app.schemas import (
    DJSessionOut,
    MoodCommandRequest,
    MoodUpdateRequest,
    PlaybackStateOut,
    PlaylistOut,
    QueueItemOut,
    QueueReorderRequest,
    TrackOut,
)

router = APIRouter(prefix="/api")


class DeviceSelectRequest(BaseModel):
    device_id: str
    device_name: str | None = None
    transfer: bool = True
    play: bool = False


def _get_or_create_session(db: Session) -> DJSession:
    session = db.query(DJSession).filter(DJSession.id == 1).first()
    if not session:
        session = DJSession(id=1)
        db.add(session)
        db.commit()
        db.refresh(session)
    return session


def _is_ephemeral_vercel_host(host: str, prod_url: str) -> bool:
    return bool(
        prod_url
        and host.endswith(".vercel.app")
        and host != prod_url
        and len(host.split("-")) >= 3
    )


def _resolve_spotify_redirect_uri(request: Request) -> str:
    configured = settings.effective_spotify_redirect_uri
    if configured:
        return configured

    fwd_host = request.headers.get("x-forwarded-host")
    fwd_proto = request.headers.get("x-forwarded-proto", "https")
    prod_url = os.getenv("VERCEL_PROJECT_PRODUCTION_URL", "").strip()

    # On /login and /capabilities, Origin/Referer tells us the exact alias the user opened
    # (e.g. mehfil-roan.vercel.app vs mehfil-notionatul.vercel.app), avoiding spotify.com on /callback
    if not request.url.path.endswith("/callback"):
        for hdr in ("origin", "referer"):
            raw = request.headers.get(hdr)
            if raw and raw.startswith(("https://", "http://")):
                from urllib.parse import urlparse
                parsed = urlparse(raw)
                host = parsed.netloc
                if (
                    host
                    and "localhost" not in host
                    and "127.0.0.1" not in host
                    and "spotify.com" not in host
                ):
                    if _is_ephemeral_vercel_host(host, prod_url):
                        return f"https://{prod_url}/api/auth/spotify/callback"
                    return f"{parsed.scheme}://{host}/api/auth/spotify/callback"

    if fwd_host:
        if _is_ephemeral_vercel_host(fwd_host, prod_url):
            return f"https://{prod_url}/api/auth/spotify/callback"
        return f"{fwd_proto}://{fwd_host}/api/auth/spotify/callback"
    if prod_url:
        return f"https://{prod_url}/api/auth/spotify/callback"
    base = str(request.base_url).rstrip("/")
    return f"{base}/api/auth/spotify/callback"


@router.get("/health")
def health():
    return {"status": "ok", "app": settings.app_name, "version": settings.app_version}


@router.get("/capabilities")
def capabilities(request: Request, db: Session = Depends(get_db)):
    token = db.query(SpotifyToken).filter(SpotifyToken.id == 1).first()
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "persistence_mode": settings.persistence_mode,
        "spotify_configured": settings.spotify_configured,
        "spotify_connected": bool(token),
        "spotify_user": token.display_name if token else None,
        "spotify_redirect_uri": _resolve_spotify_redirect_uri(request),
        "llm_configured": settings.llm_configured,
        "audio_analysis_mode": "estimated_llm" if settings.llm_configured else "estimated_heuristic",
        "crossfade_supported": False,
        "crossfade_note": "Spotify Web Playback SDK does not support overlapping audio crossfades. Smart intro/outro positioning and smooth volume fade transitions are supported.",
    }


# --- Spotify Auth ---

@router.get("/auth/spotify/login")
def spotify_login(request: Request):
    if not settings.spotify_configured:
        raise HTTPException(status_code=400, detail="SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are not configured")
    return {"authorize_url": get_authorize_url(redirect_uri=_resolve_spotify_redirect_uri(request))}


@router.get("/auth/spotify/callback")
async def spotify_callback(request: Request, code: str = Query(...), db: Session = Depends(get_db)):
    await exchange_code_for_token(code, db, redirect_uri=_resolve_spotify_redirect_uri(request))
    base = settings.effective_frontend_url
    return RedirectResponse(url=f"{base}/?spotify=connected" if base else "/?spotify=connected")


@router.get("/auth/spotify/token")
async def spotify_access_token(db: Session = Depends(get_db)):
    """Used by the browser's Spotify Web Playback SDK to authenticate the in-browser player."""
    token = await get_valid_access_token(db)
    if not token:
        raise HTTPException(status_code=401, detail="Not connected to Spotify")
    return {"access_token": token}


@router.post("/auth/spotify/logout")
def spotify_logout(db: Session = Depends(get_db)):
    db.query(SpotifyToken).delete()
    db.commit()
    playback_manager.set_preferred_device(db, None, None)
    return {"status": "disconnected"}


# --- Playlists & Track Analysis ---

@router.get("/playlists", response_model=list[PlaylistOut])
def list_playlists(db: Session = Depends(get_db)):
    playlists = db.query(Playlist).order_by(Playlist.id.desc()).all()
    out = []
    for pl in playlists:
        count = db.query(Track).filter(Track.playlist_id == pl.id).count()
        out.append(
            PlaylistOut(
                id=pl.id,
                spotify_id=pl.spotify_id,
                name=pl.name,
                description=pl.description,
                image_url=pl.image_url,
                source=pl.source,
                last_synced_at=pl.last_synced_at,
                track_count=count,
            )
        )
    return out


@router.post("/playlists/demo", response_model=PlaylistOut)
async def load_demo_playlist(db: Session = Depends(get_db)):
    existing = db.query(Playlist).filter(Playlist.source == "demo").first()
    if existing:
        session = _get_or_create_session(db)
        session.active_playlist_id = existing.id
        session.current_track_id = None
        db.commit()
        rebuild_queue(db, session)
        count = db.query(Track).filter(Track.playlist_id == existing.id).count()
        return PlaylistOut(
            id=existing.id,
            spotify_id=existing.spotify_id,
            name=existing.name,
            description=existing.description,
            image_url=existing.image_url,
            source=existing.source,
            last_synced_at=existing.last_synced_at,
            track_count=count,
        )

    pl = Playlist(
        name=DEMO_PLAYLIST["name"],
        description=DEMO_PLAYLIST["description"],
        source="demo",
        last_synced_at=datetime.now(timezone.utc),
    )
    db.add(pl)
    db.flush()

    for item in DEMO_PLAYLIST["tracks"]:
        tr = Track(
            playlist_id=pl.id,
            spotify_id=item["spotify_id"],
            uri=item["uri"],
            name=item["name"],
            artists=item["artists"],
            album_name=item["album_name"],
            duration_ms=item["duration_ms"],
            release_year=item["release_year"],
            popularity=item["popularity"],
        )
        db.add(tr)
        db.flush()
        analysis = await build_track_analysis(tr, preset_est=item["est"])
        db.add(analysis)

    session = _get_or_create_session(db)
    session.active_playlist_id = pl.id
    session.current_track_id = None
    db.commit()
    rebuild_queue(db, session)

    return PlaylistOut(
        id=pl.id,
        spotify_id=pl.spotify_id,
        name=pl.name,
        description=pl.description,
        image_url=pl.image_url,
        source=pl.source,
        last_synced_at=pl.last_synced_at,
        track_count=len(DEMO_PLAYLIST["tracks"]),
    )


@router.get("/playlists/spotify/remote")
async def list_remote_spotify_playlists(db: Session = Depends(get_db)):
    token = await get_valid_access_token(db)
    if not token:
        raise HTTPException(status_code=401, detail="Not connected to Spotify")
    return await fetch_user_playlists(token)


async def _sync_spotify_playlist(
    db: Session,
    token: str,
    spotify_id: str,
    activate: bool = True,
) -> PlaylistOut:
    """Fetch remote Spotify metadata/tracks, analyze new tracks, and sync local DB."""
    # 1. Perform all network calls BEFORE opening a DB write transaction
    meta, remote_tracks = await fetch_playlist_details_and_tracks(token, spotify_id)

    pl = db.query(Playlist).filter(Playlist.spotify_id == spotify_id).first()
    existing_sids: set[str] = set()
    if pl:
        existing_sids = {
            t.spotify_id for t in db.query(Track).filter(Track.playlist_id == pl.id).all() if t.spotify_id
        }

    new_remote_tracks = [rt for rt in remote_tracks if rt["spotify_id"] not in existing_sids]
    analyzed_dicts = await analyze_track_dicts_batch(new_remote_tracks, use_llm=settings.llm_configured)
    analysis_by_sid = {
        rt["spotify_id"]: est for rt, est in zip(new_remote_tracks, analyzed_dicts)
    }

    # 2. Fast atomic DB write transaction
    if not pl:
        pl = Playlist(spotify_id=spotify_id, source="spotify", name=meta["name"])
        db.add(pl)
        db.flush()

    pl.name = meta["name"]
    pl.description = meta["description"]
    pl.image_url = meta["image_url"]
    pl.last_synced_at = datetime.now(timezone.utc)

    existing_by_sid = {t.spotify_id: t for t in db.query(Track).filter(Track.playlist_id == pl.id).all()}
    remote_sids = {rt["spotify_id"] for rt in remote_tracks}

    for sid, old_track in existing_by_sid.items():
        if sid not in remote_sids:
            db.delete(old_track)

    for rt in new_remote_tracks:
        tr = Track(playlist_id=pl.id, **rt)
        db.add(tr)
        db.flush()
        db.add(TrackAnalysis(track_id=tr.id, **analysis_by_sid[rt["spotify_id"]]))

    session = _get_or_create_session(db)
    if activate:
        if session.active_playlist_id != pl.id:
            session.current_track_id = None
        session.active_playlist_id = pl.id
    db.commit()

    if activate or session.active_playlist_id == pl.id:
        rebuild_queue(db, session)

    count = db.query(Track).filter(Track.playlist_id == pl.id).count()
    return PlaylistOut(
        id=pl.id,
        spotify_id=pl.spotify_id,
        name=pl.name,
        description=pl.description,
        image_url=pl.image_url,
        source=pl.source,
        last_synced_at=pl.last_synced_at,
        track_count=count,
    )


@router.post("/playlists/spotify/{spotify_id}/import", response_model=PlaylistOut)
async def import_spotify_playlist(spotify_id: str, db: Session = Depends(get_db)):
    token = await get_valid_access_token(db)
    if not token:
        raise HTTPException(status_code=401, detail="Not connected to Spotify")
    return await _sync_spotify_playlist(db, token, spotify_id, activate=True)


@router.post("/playlists/refresh")
async def refresh_all_playlists(db: Session = Depends(get_db)):
    """Re-sync all imported Spotify playlists and refresh available remote Spotify playlists."""
    token = await get_valid_access_token(db)
    if not token:
        return {"synced_count": 0, "playlists": [], "remote_playlists": []}

    remote_playlists = await fetch_user_playlists(token)
    imported_spotify = (
        db.query(Playlist)
        .filter(Playlist.source == "spotify", Playlist.spotify_id.isnot(None))
        .all()
    )
    synced: list[PlaylistOut] = []
    for pl in imported_spotify:
        if pl.spotify_id:
            synced.append(await _sync_spotify_playlist(db, token, pl.spotify_id, activate=False))

    return {
        "synced_count": len(synced),
        "playlists": synced,
        "remote_playlists": remote_playlists,
    }


@router.post("/playlists/{playlist_id}/reanalyze")
async def reanalyze_playlist(playlist_id: int, db: Session = Depends(get_db)):
    """Re-run batch AI analysis on all tracks in an existing playlist."""
    pl = db.query(Playlist).filter(Playlist.id == playlist_id).first()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    tracks = db.query(Track).options(joinedload(Track.analysis)).filter(Track.playlist_id == playlist_id).all()
    if not tracks:
        return {"updated": 0}

    track_dicts = [
        {
            "spotify_id": t.spotify_id,
            "name": t.name,
            "artists": t.artists or [],
            "album_name": t.album_name,
            "release_year": t.release_year,
            "popularity": t.popularity,
            "duration_ms": t.duration_ms,
        }
        for t in tracks
    ]
    analyzed = await analyze_track_dicts_batch(track_dicts, use_llm=settings.llm_configured)

    llm_count = 0
    for tr, est in zip(tracks, analyzed):
        if est.get("analysis_source") == "estimated_llm":
            llm_count += 1
        if tr.analysis:
            for k, v in est.items():
                setattr(tr.analysis, k, v)
        else:
            db.add(TrackAnalysis(track_id=tr.id, **est))
    db.commit()

    session = _get_or_create_session(db)
    if session.active_playlist_id == playlist_id and session.ai_enabled:
        rebuild_queue(db, session)
    return {"updated": len(tracks), "llm_analyzed": llm_count}


@router.post("/playlists/{playlist_id}/select", response_model=DJSessionOut)
def select_playlist(playlist_id: int, db: Session = Depends(get_db)):
    pl = db.query(Playlist).filter(Playlist.id == playlist_id).first()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    session = _get_or_create_session(db)
    session.active_playlist_id = pl.id
    session.current_track_id = None
    db.commit()
    rebuild_queue(db, session)
    db.refresh(session)
    return session


@router.get("/playlists/{playlist_id}/tracks", response_model=list[TrackOut])
def get_playlist_tracks(playlist_id: int, db: Session = Depends(get_db)):
    return (
        db.query(Track)
        .options(joinedload(Track.analysis))
        .filter(Track.playlist_id == playlist_id)
        .all()
    )


# --- DJ Session, Mood & Queue ---

@router.get("/dj/presets")
def get_mood_presets():
    return MOOD_PRESETS


@router.get("/dj/session", response_model=DJSessionOut)
def get_dj_session(db: Session = Depends(get_db)):
    return _get_or_create_session(db)


@router.patch("/dj/mood", response_model=DJSessionOut)
async def update_mood(req: MoodUpdateRequest, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)

    if req.mood_preset and req.mood_preset in MOOD_PRESETS:
        preset = MOOD_PRESETS[req.mood_preset]
        session.mood_preset = req.mood_preset
        session.target_energy = req.target_energy if req.target_energy is not None else preset["target_energy"]
        session.target_danceability = req.target_danceability if req.target_danceability is not None else preset["target_danceability"]
        session.target_nostalgia = req.target_nostalgia if req.target_nostalgia is not None else preset["target_nostalgia"]
        session.target_romantic = req.target_romantic if req.target_romantic is not None else preset["target_romantic"]
        session.energy_direction = req.energy_direction if req.energy_direction is not None else preset["energy_direction"]
        session.musical_direction_note = preset["note"]
    else:
        for field in (
            "target_energy", "target_danceability", "target_nostalgia",
            "target_romantic", "energy_direction", "ai_enabled",
            "skip_long_intros", "preserve_iconic_intros", "outro_handling", "transition_style",
        ):
            val = getattr(req, field)
            if val is not None:
                setattr(session, field, val)

    for field in ("ai_enabled", "skip_long_intros", "preserve_iconic_intros", "outro_handling", "transition_style"):
        val = getattr(req, field)
        if val is not None:
            setattr(session, field, val)

    db.commit()
    if session.ai_enabled:
        rebuild_queue(db, session)
    if session.current_track_id:
        curr = db.query(Track).options(joinedload(Track.analysis)).filter(Track.id == session.current_track_id).first()
        await playback_manager.plan_transition_for_mood(db, curr, session)
    db.refresh(session)
    return session


@router.post("/dj/command", response_model=DJSessionOut)
async def apply_mood_command(req: MoodCommandRequest, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    parsed = await interpret_mood_command(req.command, session)
    session.mood_preset = parsed["mood_preset"]
    session.target_energy = parsed["target_energy"]
    session.target_danceability = parsed["target_danceability"]
    session.target_nostalgia = parsed["target_nostalgia"]
    session.target_romantic = parsed["target_romantic"]
    session.energy_direction = parsed["energy_direction"]
    session.musical_direction_note = parsed["musical_direction_note"]
    session.last_command = req.command
    db.commit()
    if session.ai_enabled:
        rebuild_queue(db, session)
    if session.current_track_id:
        curr = db.query(Track).options(joinedload(Track.analysis)).filter(Track.id == session.current_track_id).first()
        await playback_manager.plan_transition_for_mood(db, curr, session)
    db.refresh(session)
    return session


@router.get("/dj/queue", response_model=list[QueueItemOut])
def get_queue(db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    return (
        db.query(QueueItem)
        .options(joinedload(QueueItem.track).joinedload(Track.analysis))
        .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
        .order_by(QueueItem.position.asc())
        .all()
    )


@router.post("/dj/queue/rebuild", response_model=list[QueueItemOut])
def force_rebuild_queue(db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    rebuild_queue(db, session)
    return get_queue(db)


@router.post("/dj/queue/{item_id}/lock", response_model=QueueItemOut)
def toggle_lock_queue_item(item_id: int, db: Session = Depends(get_db)):
    item = (
        db.query(QueueItem)
        .options(joinedload(QueueItem.track).joinedload(Track.analysis))
        .filter(QueueItem.id == item_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    item.locked = not item.locked
    db.commit()
    db.refresh(item)
    return item


@router.delete("/dj/queue/{item_id}")
def remove_queue_item(item_id: int, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    item = db.query(QueueItem).filter(QueueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    item.status = "skipped"
    db.commit()
    if session.ai_enabled:
        rebuild_queue(db, session)
    return {"status": "removed"}


@router.post("/dj/queue/reorder", response_model=list[QueueItemOut])
def reorder_queue(req: QueueReorderRequest, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    items = (
        db.query(QueueItem)
        .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
        .all()
    )
    by_id = {it.id: it for it in items}
    for idx, item_id in enumerate(req.ordered_item_ids):
        if item_id in by_id:
            by_id[item_id].position = idx
            by_id[item_id].locked = True
    db.commit()
    return get_queue(db)


# --- Playback Controls ---

@router.get("/playback/devices")
async def get_devices(db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    token = await get_valid_access_token(db)
    if not token:
        return {"devices": [], "preferred_device_id": session.preferred_device_id}
    return {
        "devices": await spotify_get_devices(token),
        "preferred_device_id": session.preferred_device_id,
    }


@router.post("/playback/device")
async def select_device(req: DeviceSelectRequest, db: Session = Depends(get_db)):
    playback_manager.set_preferred_device(db, req.device_id, req.device_name)
    if req.transfer:
        token = await get_valid_access_token(db)
        if token:
            ok, err = await spotify_transfer_playback(token, req.device_id, play=req.play)
            if not ok:
                return {
                    "status": "error",
                    "device_id": req.device_id,
                    "device_name": req.device_name,
                    "error": err,
                }
    return {"status": "selected", "device_id": req.device_id, "device_name": req.device_name}


@router.get("/playback/state", response_model=PlaybackStateOut)
async def get_playback_state(db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    current_track = None
    if session.current_track_id:
        current_track = (
            db.query(Track)
            .options(joinedload(Track.analysis))
            .filter(Track.id == session.current_track_id)
            .first()
        )
    return await playback_manager.get_state(db, current_track, session=session)


def _mark_playing_as_played(db: Session, session: DJSession) -> None:
    playing = (
        db.query(QueueItem)
        .filter(QueueItem.session_id == session.id, QueueItem.status == "playing")
        .all()
    )
    for item in playing:
        item.status = "played"


@router.post("/playback/play")
async def play_or_resume(track_id: int | None = None, fade: bool = False, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    is_first = session.current_track_id is None
    if track_id:
        track = db.query(Track).options(joinedload(Track.analysis)).filter(Track.id == track_id).first()
        if not track:
            raise HTTPException(status_code=404, detail="Track not found")
        _mark_playing_as_played(db, session)
        queued_match = (
            db.query(QueueItem)
            .filter(QueueItem.session_id == session.id, QueueItem.track_id == track_id, QueueItem.status == "queued")
            .first()
        )
        if queued_match:
            queued_match.status = "playing"
        else:
            db.add(QueueItem(session_id=session.id, track_id=track.id, position=-1, reason="Manual selection", status="playing"))
        session.current_track_id = track.id
        db.commit()
        if session.ai_enabled:
            rebuild_queue(db, session)
        pos_ms, skip_reason = compute_start_position_ms(track.analysis, session, is_first_track=is_first)
        return await playback_manager.play_track(
            db, track, position_ms=pos_ms, intro_skip_reason=skip_reason, with_fade=fade and not is_first
        )

    if session.current_track_id:
        track = db.query(Track).options(joinedload(Track.analysis)).filter(Track.id == session.current_track_id).first()
        if track:
            return await playback_manager.resume(db, track)

    return await next_track(fade=False, db=db)


@router.post("/playback/pause")
async def pause_playback(db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    track = db.query(Track).filter(Track.id == session.current_track_id).first() if session.current_track_id else None
    return await playback_manager.pause(db, track)


@router.post("/playback/next")
async def next_track(fade: bool = False, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    is_first = session.current_track_id is None
    _mark_playing_as_played(db, session)

    next_item = (
        db.query(QueueItem)
        .options(joinedload(QueueItem.track).joinedload(Track.analysis))
        .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
        .order_by(QueueItem.position.asc())
        .first()
    )
    if not next_item:
        rebuild_queue(db, session)
        next_item = (
            db.query(QueueItem)
            .options(joinedload(QueueItem.track).joinedload(Track.analysis))
            .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
            .order_by(QueueItem.position.asc())
            .first()
        )
    if not next_item:
        raise HTTPException(status_code=400, detail="No tracks available in active playlist")

    next_item.status = "playing"
    session.current_track_id = next_item.track_id
    db.commit()

    if session.ai_enabled:
        rebuild_queue(db, session)

    pos_ms, skip_reason = compute_start_position_ms(next_item.track.analysis, session, is_first_track=is_first)
    return await playback_manager.play_track(
        db, next_item.track, position_ms=pos_ms, intro_skip_reason=skip_reason, with_fade=fade
    )


@router.post("/playback/transition/cancel")
def cancel_planned_transition(db: Session = Depends(get_db)):
    playback_manager.clear_planned_transition(db)
    return {"status": "cancelled"}


@router.post("/playback/transition/now")
async def trigger_transition_now(db: Session = Depends(get_db)):
    return await next_track(fade=True, db=db)


@router.post("/playback/previous")
async def previous_track(fade: bool = False, db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    prev_item = (
        db.query(QueueItem)
        .options(joinedload(QueueItem.track).joinedload(Track.analysis))
        .filter(QueueItem.session_id == session.id, QueueItem.status == "played")
        .order_by(QueueItem.id.desc())
        .first()
    )
    if not prev_item:
        if session.current_track_id:
            track = db.query(Track).filter(Track.id == session.current_track_id).first()
            if track:
                return await playback_manager.play_track(db, track, position_ms=0, with_fade=fade)
        raise HTTPException(status_code=400, detail="No previous track in history")

    _mark_playing_as_played(db, session)
    prev_item.status = "playing"
    session.current_track_id = prev_item.track_id
    db.commit()
    pos_ms, skip_reason = compute_start_position_ms(prev_item.track.analysis, session, is_first_track=False)
    return await playback_manager.play_track(
        db, prev_item.track, position_ms=pos_ms, intro_skip_reason=skip_reason, with_fade=fade
    )


@router.post("/playback/seek")
async def seek_playback(position_ms: int = Query(..., ge=0), db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    track = db.query(Track).filter(Track.id == session.current_track_id).first() if session.current_track_id else None
    await playback_manager.seek(db, track, position_ms)
    return {"status": "seeked", "position_ms": position_ms}


@router.post("/playback/volume")
async def set_volume(volume_percent: int = Query(..., ge=0, le=100), db: Session = Depends(get_db)):
    session = _get_or_create_session(db)
    track = db.query(Track).filter(Track.id == session.current_track_id).first() if session.current_track_id else None
    await playback_manager.set_volume(db, track, volume_percent)
    return {"status": "volume_updated", "volume_percent": volume_percent}
