"""DB-backed Playback Abstraction Layer: stateless/serverless-safe SpotifyConnectAdapter + SimulatedPlaybackAdapter."""

import asyncio
import time
from sqlalchemy.orm import Session

from app.db.models import DJSession, Track
from app.modules.spotify.client import (
    get_valid_access_token,
    spotify_get_devices,
    spotify_get_playback,
    spotify_pause,
    spotify_play,
    spotify_seek,
    spotify_transfer_playback,
    spotify_volume,
)


def _get_session(db: Session) -> DJSession:
    session = db.query(DJSession).filter(DJSession.id == 1).first()
    if not session:
        session = DJSession(id=1)
        db.add(session)
        db.commit()
        db.refresh(session)
    return session


def _sim_progress_ms(session: DJSession, duration_ms: int) -> int:
    base = session.sim_base_progress_ms or 0
    if not session.sim_is_playing:
        return base
    elapsed = int(max(0.0, time.time() - (session.sim_started_at or time.time())) * 1000)
    return min(duration_ms, base + elapsed) if duration_ms > 0 else base + elapsed


class PlaybackManager:
    """
    Stateless, DB-backed playback controller with DJ transition planning,
    smooth volume dips, and guaranteed intro-seek verification on Spotify.
    """

    def set_preferred_device(self, db: Session, device_id: str | None, device_name: str | None = None) -> None:
        session = _get_session(db)
        session.preferred_device_id = device_id
        if device_name is not None:
            session.preferred_device_name = device_name
        session.playback_error = None
        db.commit()

    def clear_planned_transition(self, db: Session) -> None:
        session = _get_session(db)
        session.planned_transition_ms = None
        session.transition_reason = None
        db.commit()

    async def plan_transition_for_mood(
        self,
        db: Session,
        current_track: Track | None,
        session: DJSession,
    ) -> None:
        if not current_track or not current_track.analysis:
            self.clear_planned_transition(db)
            return

        energy_gap = abs(current_track.analysis.energy - session.target_energy)
        low_moods = {"Romantic", "Nostalgic", "Emotional", "Calm"}
        high_moods = {"Party", "Celebration", "Upbeat", "Energetic"}
        track_is_low = current_track.analysis.mood in low_moods
        target_is_high = session.target_energy >= 7 or session.mood_preset in {
            "High-Energy Party",
            "Celebration",
            "Dance Floor Warm-up",
        }
        track_is_high = current_track.analysis.mood in high_moods
        target_is_low = session.target_energy <= 4 or session.mood_preset in {
            "Calm & Elegant",
            "Romantic",
            "Emotional Moments",
        }

        major_shift = energy_gap >= 3 or (track_is_low and target_is_high) or (track_is_high and target_is_low)
        if not major_shift:
            self.clear_planned_transition(db)
            return

        state = await self.get_state(db, current_track, session=session)
        if not state["is_playing"]:
            self.clear_planned_transition(db)
            return

        prog = state["progress_ms"]
        rec_end = state["recommended_end_ms"] or current_track.duration_ms
        planned = min(rec_end, prog + 15000)
        if planned <= prog + 2000:
            planned = min(rec_end, prog + 4000)
        session.planned_transition_ms = planned
        session.transition_reason = f"Mehfil mixing to {session.mood_preset}"
        db.commit()

    async def _resolve_spotify_device(
        self, db: Session, track: Track | None, session: DJSession
    ) -> tuple[str | None, str | None, str | None]:
        if not track or track.uri.startswith("spotify:track:demo_"):
            return None, None, None
        token = await get_valid_access_token(db)
        if not token:
            return None, None, "Spotify is not connected."

        devices = await spotify_get_devices(token)
        if session.preferred_device_id:
            match = next((d for d in devices if d.get("id") == session.preferred_device_id), None)
            if match:
                if match.get("name") and match.get("name") != session.preferred_device_name:
                    session.preferred_device_name = match.get("name")
                    db.commit()
                return token, match["id"], None
            # Clear stale preferred_device_id if it no longer exists in active Spotify devices
            if devices:
                session.preferred_device_id = None
                session.preferred_device_name = None
                db.commit()

        active = next((d for d in devices if d.get("is_active")), None) or (devices[0] if devices else None)
        if not active:
            return token, None, "No active Spotify device found. Open Spotify on your device or allow browser audio playback."
        return token, active["id"], None

    async def _smooth_fade_out_spotify(self, token: str, device_id: str, base_vol: int) -> None:
        base = max(25, base_vol)
        for pct in (int(base * 0.72), int(base * 0.45), int(base * 0.22), int(base * 0.08), 0):
            await spotify_volume(token, pct, device_id=device_id)
            await asyncio.sleep(0.35)

    async def _smooth_fade_in_spotify(self, token: str, device_id: str, base_vol: int) -> None:
        base = max(25, base_vol)
        for pct in (int(base * 0.18), int(base * 0.42), int(base * 0.68), int(base * 0.88), base):
            await spotify_volume(token, pct, device_id=device_id)
            await asyncio.sleep(0.32)

    async def play_track(
        self,
        db: Session,
        track: Track,
        position_ms: int = 0,
        intro_skip_reason: str | None = None,
        with_fade: bool = False,
    ) -> dict:
        session = _get_session(db)
        session.last_start_position_ms = position_ms
        session.intro_skip_reason = intro_skip_reason
        session.playback_error = None
        session.planned_transition_ms = None
        session.transition_reason = None
        db.commit()

        base_vol = session.user_volume_percent if session.user_volume_percent is not None else 80

        if not track.uri.startswith("spotify:track:demo_"):
            token, device_id, err = await self._resolve_spotify_device(db, track, session)
            if token and device_id:
                if with_fade:
                    await self._smooth_fade_out_spotify(token, device_id, base_vol)

                ok, play_err = await spotify_play(token, uri=track.uri, position_ms=position_ms, device_id=device_id)
                if not ok and "No active device" in play_err:
                    await spotify_transfer_playback(token, device_id, play=False)
                    ok, play_err = await spotify_play(token, uri=track.uri, position_ms=position_ms, device_id=device_id)

                if ok:
                    if position_ms >= 5000:
                        for _ in range(5):
                            await asyncio.sleep(0.45)
                            sp = await spotify_get_playback(token)
                            sp_uri = ((sp or {}).get("item") or {}).get("uri")
                            if sp_uri == track.uri:
                                actual_pos = (sp or {}).get("progress_ms") or 0
                                if actual_pos < position_ms - 2500:
                                    await spotify_seek(token, position_ms, device_id=device_id)
                                break

                    if with_fade:
                        await self._smooth_fade_in_spotify(token, device_id, base_vol)
                    return {
                        "adapter": "spotify_connect",
                        "is_simulated": False,
                        "uri": track.uri,
                        "start_position_ms": position_ms,
                        "intro_skip_reason": intro_skip_reason,
                        "detail": "Playing via Spotify",
                    }
                # Even if Spotify failed with a stale preferred_device_id, clear it for next attempt
                if "Device not found" in play_err or "No active device" in play_err:
                    session.preferred_device_id = None
                    session.preferred_device_name = None

                if with_fade:
                    await spotify_volume(token, base_vol, device_id=device_id)
                session.playback_error = f"Spotify playback failed: {play_err}"
                db.commit()
                return {"adapter": "spotify_connect", "is_simulated": False, "error": session.playback_error}

            if err:
                session.playback_error = err
                db.commit()
                return {"adapter": "spotify_connect", "is_simulated": False, "error": err}

        # Demo track -> SimulatedPlaybackAdapter (persisted in DB)
        session.sim_is_playing = True
        session.sim_base_progress_ms = position_ms
        session.sim_started_at = time.time()
        db.commit()
        return {
            "adapter": "simulated",
            "is_simulated": True,
            "uri": track.uri,
            "start_position_ms": position_ms,
            "intro_skip_reason": intro_skip_reason,
            "detail": "Playing in Simulated Mode",
        }

    async def pause(self, db: Session, track: Track | None) -> dict:
        session = _get_session(db)
        session.playback_error = None
        token, device_id, _ = await self._resolve_spotify_device(db, track, session)
        if token and device_id:
            ok, pause_err = await spotify_pause(token, device_id=device_id)
            if not ok:
                session.playback_error = pause_err
            db.commit()
            return {"status": "paused", "error": session.playback_error}

        if session.sim_is_playing:
            dur = track.duration_ms if track else 0
            session.sim_base_progress_ms = _sim_progress_ms(session, dur)
            session.sim_is_playing = False
        db.commit()
        return {"status": "paused"}

    async def resume(self, db: Session, track: Track | None) -> dict:
        session = _get_session(db)
        session.playback_error = None
        token, device_id, err = await self._resolve_spotify_device(db, track, session)
        if token and device_id:
            ok, play_err = await spotify_play(token, uri=None, device_id=device_id)
            if not ok and track:
                ok, play_err = await spotify_play(token, uri=track.uri, position_ms=0, device_id=device_id)
            if not ok:
                session.playback_error = f"Spotify resume failed: {play_err}"
            db.commit()
            return {"status": "resumed", "error": session.playback_error}

        if err:
            session.playback_error = err
            db.commit()
            return {"status": "error", "error": err}

        if session.current_track_id is not None and not session.sim_is_playing:
            session.sim_started_at = time.time()
            session.sim_is_playing = True
        db.commit()
        return {"status": "resumed"}

    async def seek(self, db: Session, track: Track | None, position_ms: int) -> None:
        session = _get_session(db)
        token, device_id, _ = await self._resolve_spotify_device(db, track, session)
        if token and device_id:
            await spotify_seek(token, position_ms, device_id=device_id)
            return
        dur = track.duration_ms if track else position_ms
        session.sim_base_progress_ms = max(0, min(position_ms, dur))
        session.sim_started_at = time.time()
        db.commit()

    async def set_volume(self, db: Session, track: Track | None, volume_percent: int) -> None:
        session = _get_session(db)
        vol = max(0, min(100, volume_percent))
        session.user_volume_percent = vol
        db.commit()
        token, device_id, _ = await self._resolve_spotify_device(db, track, session)
        if token and device_id:
            await spotify_volume(token, vol, device_id=device_id)

    def _recommended_end_ms(self, track: Track | None, session: DJSession | None) -> int | None:
        if not track or not track.duration_ms:
            return None
        if session and session.outro_handling == "smart" and track.analysis and track.analysis.outro_duration_ms:
            trim = min(track.analysis.outro_duration_ms, 20000)
            if track.duration_ms - trim > 30000:
                return track.duration_ms - trim
        return track.duration_ms

    async def get_state(self, db: Session, current_track: Track | None, session: DJSession | None = None) -> dict:
        session = session or _get_session(db)
        rec_end = self._recommended_end_ms(current_track, session)
        base_vol = session.user_volume_percent if session.user_volume_percent is not None else 80

        if current_track and not current_track.uri.startswith("spotify:track:demo_"):
            token = await get_valid_access_token(db)
            if token:
                sp = await spotify_get_playback(token)
                if sp and sp.get("item"):
                    device = sp.get("device") or {}
                    return {
                        "adapter": "spotify_connect",
                        "is_simulated": False,
                        "is_playing": bool(sp.get("is_playing")),
                        "progress_ms": sp.get("progress_ms") or 0,
                        "duration_ms": sp["item"].get("duration_ms") or current_track.duration_ms,
                        "volume_percent": device.get("volume_percent") if device.get("volume_percent") is not None else base_vol,
                        "device_name": device.get("name"),
                        "device_id": device.get("id"),
                        "current_track": current_track,
                        "start_position_ms": session.last_start_position_ms or 0,
                        "intro_skip_reason": session.intro_skip_reason,
                        "recommended_end_ms": rec_end,
                        "planned_transition_ms": session.planned_transition_ms,
                        "transition_reason": session.transition_reason,
                        "playback_error": session.playback_error,
                    }
                return {
                    "adapter": "spotify_connect",
                    "is_simulated": False,
                    "is_playing": False,
                    "progress_ms": 0,
                    "duration_ms": current_track.duration_ms,
                    "volume_percent": base_vol,
                    "device_name": session.preferred_device_name or "Spotify (Ready — Click Play)",
                    "device_id": session.preferred_device_id,
                    "current_track": current_track,
                    "start_position_ms": session.last_start_position_ms or 0,
                    "intro_skip_reason": session.intro_skip_reason,
                    "recommended_end_ms": rec_end,
                    "planned_transition_ms": session.planned_transition_ms,
                    "transition_reason": session.transition_reason,
                    "playback_error": session.playback_error,
                }

        dur = current_track.duration_ms if current_track else 0
        return {
            "adapter": "simulated",
            "is_simulated": True,
            "is_playing": bool(session.sim_is_playing),
            "progress_ms": _sim_progress_ms(session, dur),
            "duration_ms": dur,
            "volume_percent": base_vol,
            "device_name": "Simulated DJ Deck (Demo Track)",
            "device_id": None,
            "current_track": current_track,
            "start_position_ms": session.last_start_position_ms or 0,
            "intro_skip_reason": session.intro_skip_reason,
            "recommended_end_ms": rec_end,
            "planned_transition_ms": session.planned_transition_ms,
            "transition_reason": session.transition_reason,
            "playback_error": session.playback_error,
        }


playback_manager = PlaybackManager()
