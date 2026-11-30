"""Deterministic Intelligent DJ Engine + Natural-Language Mood Command Interpreter."""

import json
import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import DJSession, QueueItem, Track, TrackAnalysis
from app.modules.dj_engine.presets import MOOD_PRESETS


def interpret_mood_command_rules(command: str, session: DJSession) -> dict:
    """
    Deterministic, reliable parser for live natural-language DJ instructions.
    Translates phrases like 'get people dancing, don't go crazy yet' into concrete DJ parameters.
    """
    text = command.lower()

    moderate_cap = any(k in text for k in ["don't go crazy", "not too crazy", "gradual", "slowly", "warm up", "easy"])

    if any(k in text for k in ["dinner", "eating", "food", "slow down", "calm", "quiet", "too loud"]):
        preset = MOOD_PRESETS["Calm & Elegant"]
        return {
            "mood_preset": "Calm & Elegant",
            "target_energy": preset["target_energy"],
            "target_danceability": preset["target_danceability"],
            "target_nostalgia": preset["target_nostalgia"],
            "target_romantic": preset["target_romantic"],
            "energy_direction": "cool_down",
            "musical_direction_note": "Cooling down smoothly for dinner and conversation.",
        }

    if any(k in text for k in ["emotional", "toast", "speech", "anniversary", "cake", "slow dance"]):
        preset = MOOD_PRESETS["Emotional Moments"] if "emotional" in text or "toast" in text else MOOD_PRESETS["Romantic"]
        name = "Emotional Moments" if "emotional" in text or "toast" in text else "Romantic"
        return {
            "mood_preset": name,
            "target_energy": preset["target_energy"],
            "target_danceability": preset["target_danceability"],
            "target_nostalgia": preset["target_nostalgia"],
            "target_romantic": preset["target_romantic"],
            "energy_direction": "cool_down",
            "musical_direction_note": preset["note"],
        }

    if any(k in text for k in ["nostalgic", "old", "everyone knows", "sing along", "sing-along", "classic", "90s", "70s", "80s"]):
        preset = MOOD_PRESETS["Nostalgic"]
        return {
            "mood_preset": "Nostalgic",
            "target_energy": 5 if "dance" in text else preset["target_energy"],
            "target_danceability": 6 if "dance" in text else preset["target_danceability"],
            "target_nostalgia": 10,
            "target_romantic": preset["target_romantic"],
            "energy_direction": "hold",
            "musical_direction_note": "Prioritizing beloved, high-familiarity classics everyone can sing along to.",
        }

    if any(k in text for k in ["dance", "boring", "party", "banger", "peak", "energy up", "get people"]):
        if moderate_cap:
            preset = MOOD_PRESETS["Dance Floor Warm-up"]
            return {
                "mood_preset": "Dance Floor Warm-up",
                "target_energy": 6,
                "target_danceability": 8,
                "target_nostalgia": 8,
                "target_romantic": 4,
                "energy_direction": "ramp_up",
                "musical_direction_note": "Gradually inviting guests to the dance floor with familiar, groovy tracks—avoiding extreme energy spikes.",
            }
        preset = MOOD_PRESETS["High-Energy Party"]
        return {
            "mood_preset": "High-Energy Party",
            "target_energy": 9,
            "target_danceability": 9,
            "target_nostalgia": 6,
            "target_romantic": 3,
            "energy_direction": "ramp_up",
            "musical_direction_note": "Ramping up toward high-energy Bollywood dance floor anthems.",
        }

    if any(k in text for k in ["romantic", "love", "couple"]):
        preset = MOOD_PRESETS["Romantic"]
        return {
            "mood_preset": "Romantic",
            "target_energy": preset["target_energy"],
            "target_danceability": preset["target_danceability"],
            "target_nostalgia": preset["target_nostalgia"],
            "target_romantic": 10,
            "energy_direction": "hold",
            "musical_direction_note": preset["note"],
        }

    return {
        "mood_preset": session.mood_preset,
        "target_energy": session.target_energy,
        "target_danceability": session.target_danceability,
        "target_nostalgia": session.target_nostalgia,
        "target_romantic": session.target_romantic,
        "energy_direction": session.energy_direction,
        "musical_direction_note": f"Interpreted instruction: '{command}'. Keeping current flow steady.",
    }


async def interpret_mood_command(command: str, session: DJSession) -> dict:
    if not settings.llm_configured:
        return interpret_mood_command_rules(command, session)

    prompt = (
        f"You are Mehfil, an intelligent DJ for celebrations and live events.\n"
        f"Current state: mood={session.mood_preset}, energy={session.target_energy}/10, "
        f"danceability={session.target_danceability}/10, direction={session.energy_direction}.\n"
        f"User instruction: \"{command}\"\n"
        f"Choose the closest mood_preset from: {list(MOOD_PRESETS.keys())}.\n"
        "Return ONLY valid JSON with: mood_preset, target_energy (1-10), target_danceability (1-10), "
        "target_nostalgia (1-10), target_romantic (1-10), energy_direction ('ramp_up'|'hold'|'cool_down'), "
        "musical_direction_note (1 concise sentence)."
    )
    try:
        headers = {}
        if settings.effective_llm_api_key:
            headers["Authorization"] = f"Bearer {settings.effective_llm_api_key}"
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                f"{settings.effective_llm_base_url}/chat/completions",
                headers=headers,
                json={
                    "model": settings.effective_llm_model,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            data = json.loads(resp.json()["choices"][0]["message"]["content"])
            preset_name = data.get("mood_preset", session.mood_preset)
            if preset_name not in MOOD_PRESETS:
                preset_name = session.mood_preset
            direction = data.get("energy_direction", "hold")
            if direction not in ("ramp_up", "hold", "cool_down"):
                direction = "hold"
            return {
                "mood_preset": preset_name,
                "target_energy": max(1, min(10, int(data.get("target_energy", session.target_energy)))),
                "target_danceability": max(1, min(10, int(data.get("target_danceability", session.target_danceability)))),
                "target_nostalgia": max(1, min(10, int(data.get("target_nostalgia", session.target_nostalgia)))),
                "target_romantic": max(1, min(10, int(data.get("target_romantic", session.target_romantic)))),
                "energy_direction": direction,
                "musical_direction_note": str(data.get("musical_direction_note", "Adjusting queue to match your request.")),
            }
    except Exception:
        return interpret_mood_command_rules(command, session)


def score_candidate(
    track: Track,
    analysis: TrackAnalysis,
    session: DJSession,
    step_target_energy: float,
    recent_artists: set[str],
    recent_moods: list[str],
    prev_energy: int,
    allow_bridge_jump: bool = False,
) -> tuple[float, str]:
    """
    Score a candidate track deterministically and generate a human-readable AI reason.
    Higher score = better next pick.
    """
    score = 100.0
    reasons: list[str] = []

    # 1. Energy trajectory fit
    energy_diff = abs(analysis.energy - step_target_energy)
    score -= energy_diff * 9.0

    # Prevent abrupt energy jumps (>3 points unless bridging a deliberate mood switch)
    max_jump = 4 if allow_bridge_jump else 3
    jump = abs(analysis.energy - prev_energy)
    if jump > max_jump:
        score -= (jump - max_jump) * 10.0

    # Protect the dance floor from sudden slow tracks
    if prev_energy >= 6 and session.energy_direction != "cool_down" and analysis.energy <= 3:
        score -= 40.0

    # 2. Danceability, Nostalgia, Romantic fit
    score -= abs(analysis.danceability - session.target_danceability) * 5.5
    score -= abs(analysis.nostalgia - session.target_nostalgia) * 3.0
    score -= abs(analysis.romantic_intensity - session.target_romantic) * 3.5

    # 3. Context alignment
    preset_cfg = MOOD_PRESETS.get(session.mood_preset, {})
    preferred_contexts = set(preset_cfg.get("preferred_contexts", []))
    track_contexts = set(analysis.suitable_contexts or [])
    context_overlap = preferred_contexts & track_contexts
    if context_overlap:
        score += 14.0 * len(context_overlap)

    # 4. Familiarity bonus
    score += analysis.familiarity * 2.0

    # 5. Variety & anti-repetition penalties
    track_artists = set(track.artists or [])
    if track_artists & recent_artists:
        score -= 22.0
    if len(recent_moods) >= 2 and recent_moods[-1] == analysis.mood and recent_moods[-2] == analysis.mood:
        score -= 10.0

    # Build concise explanation
    if session.energy_direction == "ramp_up" and analysis.energy > prev_energy:
        reasons.append(f"lifts energy ({prev_energy}→{analysis.energy})")
    elif session.energy_direction == "cool_down" and analysis.energy < prev_energy:
        reasons.append(f"eases energy down ({prev_energy}→{analysis.energy})")
    else:
        reasons.append(f"holds energy ({analysis.energy}/10)")

    if analysis.familiarity >= 9:
        reasons.append(f"crowd-pleasing {analysis.era} favorite")
    if context_overlap:
        reasons.append(f"fits {next(iter(context_overlap)).lower()}")
    elif analysis.mood:
        reasons.append(f"{analysis.mood.lower()} vibe")

    explanation = "Selected because it " + " and ".join(reasons[:2]) + "."
    explanation = explanation[0].upper() + explanation[1:]
    return score, explanation


def compute_start_position_ms(
    analysis: TrackAnalysis | None,
    session: DJSession,
    is_first_track: bool = False,
) -> tuple[int, str | None]:
    """
    Simple, predictable intro skipping:
    - If skip_long_intros is 'off', start at 0:00.
    - If vocal entry starts in < 5s, start naturally at 0:00.
    - For the very first song of the session, start 10s before vocal entry.
    - For every subsequent song, start 2s before vocal entry.
    """
    if not analysis or session.skip_long_intros == "off":
        return 0, None

    entry = analysis.vocal_entry_ms or 0
    if entry < 5000:
        return 0, None

    lead_ms = 10000 if is_first_track else 2000
    target_ms = max(0, entry - lead_ms)
    if target_ms == 0:
        if is_first_track:
            return 0, f"First song: starting 10s before vocals (0:00)"
        return 0, None

    if is_first_track:
        return target_ms, f"First song: starting 10s before vocals (at {target_ms // 1000}s)"
    return target_ms, f"Skipping intro: 2s before vocals (at {target_ms // 1000}s)"


def track_matches_mood(analysis: TrackAnalysis | None, session: DJSession) -> bool:
    """Return True when a track belongs in the active session's mood/energy profile."""
    if not analysis:
        return True

    preset_cfg = MOOD_PRESETS.get(session.mood_preset, {})
    preferred_contexts = set(preset_cfg.get("preferred_contexts", []))
    track_contexts = set(analysis.suitable_contexts or [])
    if preferred_contexts & track_contexts:
        return True

    mood_norm = (analysis.mood or "").lower()
    preset_norm = (session.mood_preset or "").lower()
    mood_groups = (
        ("romantic", "romantic"),
        ("nostalgic", "nostalg"),
        ("emotional", "emotional"),
        ("calm", "calm"),
        ("celebration", "celebrat"),
        ("party", "party"),
        ("party", "energetic"),
        ("party", "upbeat"),
        ("dance", "dance"),
        ("dance", "upbeat"),
        ("dance", "celebrat"),
    )
    for preset_kw, track_kw in mood_groups:
        if preset_kw in preset_norm and track_kw in mood_norm:
            return True

    if session.energy_direction == "ramp_up" and analysis.energy >= max(6, session.target_energy - 1):
        return True
    if session.energy_direction == "cool_down" and analysis.energy <= min(5, session.target_energy + 1):
        return True
    return False


def rebuild_queue(db: Session, session: DJSession, desired_count: int | None = None) -> list[QueueItem]:
    """
    Generate or replenish the upcoming queue for the active playlist.
    Fills Up Next with all eligible tracks matching the active mood (capped at 100),
    preserving locked queue items and adapting ordering to mood & energy shifts.
    """
    if not session.active_playlist_id:
        return []

    existing_queued = (
        db.query(QueueItem)
        .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
        .order_by(QueueItem.position.asc())
        .all()
    )
    locked_items = [item for item in existing_queued if item.locked]
    for item in existing_queued:
        if not item.locked:
            db.delete(item)
    db.flush()

    history_items = (
        db.query(QueueItem)
        .filter(QueueItem.session_id == session.id, QueueItem.status.in_(["played", "playing", "skipped"]))
        .order_by(QueueItem.id.desc())
        .limit(12)
        .all()
    )
    excluded_ids = {h.track_id for h in history_items}
    if session.current_track_id:
        excluded_ids.add(session.current_track_id)
    for item in locked_items:
        excluded_ids.add(item.track_id)

    all_tracks = (
        db.query(Track)
        .filter(Track.playlist_id == session.active_playlist_id)
        .all()
    )
    if not all_tracks:
        return locked_items

    hard_exclude = {item.track_id for item in locked_items}
    if session.current_track_id:
        hard_exclude.add(session.current_track_id)

    unplayed = [t for t in all_tracks if t.id not in excluded_ids and t.analysis is not None]
    if not unplayed:
        unplayed = [t for t in all_tracks if t.id not in hard_exclude and t.analysis is not None]

    candidates = [t for t in unplayed if track_matches_mood(t.analysis, session)]
    if not candidates:
        mood_recycled = [
            t
            for t in all_tracks
            if t.id not in hard_exclude and t.analysis is not None and track_matches_mood(t.analysis, session)
        ]
        candidates = mood_recycled or unplayed

    prev_energy = session.target_energy
    recent_artists: set[str] = set()
    recent_moods: list[str] = []
    if session.current_track_id:
        curr = db.query(Track).filter(Track.id == session.current_track_id).first()
        if curr and curr.analysis:
            prev_energy = curr.analysis.energy
            recent_artists.update(curr.artists or [])
            recent_moods.append(curr.analysis.mood)

    new_items: list[QueueItem] = []
    slots_needed = (
        max(0, desired_count - len(locked_items))
        if desired_count is not None
        else min(len(candidates), 100)
    )
    chosen_ids: set[int] = set()

    for step in range(slots_needed):
        gap = session.target_energy - prev_energy
        allow_bridge = False
        # Responsive DJ ramp: bridge large gaps smoothly in 1-2 tracks rather than 5+ tracks
        if gap >= 4:
            step_energy = float(min(session.target_energy, prev_energy + 3))
            allow_bridge = True
        elif gap >= 1:
            step_energy = float(min(session.target_energy, prev_energy + 2))
        elif gap <= -4:
            step_energy = float(max(session.target_energy, prev_energy - 3))
            allow_bridge = True
        elif gap <= -1:
            step_energy = float(max(session.target_energy, prev_energy - 2))
        else:
            step_energy = float(session.target_energy)

        best_track = None
        best_score = float("-inf")
        best_reason = ""

        for track in candidates:
            if track.id in chosen_ids or not track.analysis:
                continue
            sc, reason = score_candidate(
                track=track,
                analysis=track.analysis,
                session=session,
                step_target_energy=step_energy,
                recent_artists=recent_artists,
                recent_moods=recent_moods,
                prev_energy=prev_energy,
                allow_bridge_jump=allow_bridge,
            )
            if sc > best_score:
                best_score = sc
                best_track = track
                best_reason = reason

        if not best_track:
            break

        chosen_ids.add(best_track.id)
        if best_track.analysis:
            prev_energy = best_track.analysis.energy
            recent_moods.append(best_track.analysis.mood)
        recent_artists = set(best_track.artists or [])

        new_items.append(
            QueueItem(
                session_id=session.id,
                track_id=best_track.id,
                position=len(locked_items) + len(new_items),
                reason=best_reason,
                locked=False,
                status="queued",
            )
        )

    combined = locked_items + new_items
    for idx, item in enumerate(combined):
        item.position = idx
        db.add(item)
    db.commit()
    return (
        db.query(QueueItem)
        .filter(QueueItem.session_id == session.id, QueueItem.status == "queued")
        .order_by(QueueItem.position.asc())
        .all()
    )
