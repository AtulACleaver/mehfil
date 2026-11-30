"""Music analysis engine with strict provenance (verified metadata vs. estimated attributes)."""

import asyncio
import json
import logging
import httpx

from app.config import settings
from app.db.models import Track, TrackAnalysis

logger = logging.getLogger(__name__)

VALID_CONTEXTS = [
    "Dinner and conversation",
    "Background music",
    "Nostalgic moments",
    "Romantic moments",
    "Sing-alongs",
    "Dance floor warm-up",
    "Dance floor peak",
    "High-energy party",
    "Emotional moments",
]


def _era_from_year(year: int | None) -> str:
    if not year:
        return "Classic"
    decade = (year // 10) * 10
    return f"{decade}s"


def heuristic_estimate_from_dict(track_meta: dict) -> dict:
    """
    Deterministic metadata-based estimation when audio has not been analyzed.
    Never fabricates BPM; marks all inferred musical attributes as estimated.
    """
    year = track_meta.get("release_year") or 1995
    era = _era_from_year(year)
    pop = track_meta.get("popularity")
    familiarity = max(3, min(10, round((pop if pop is not None else 70) / 10)))
    duration_ms = track_meta.get("duration_ms") or 240000

    if year < 1985:
        nostalgia, energy, danceability, romantic = 9, 4, 4, 7
        mood = "Nostalgic"
        contexts = ["Nostalgic moments", "Dinner and conversation", "Sing-alongs"]
    elif year < 2000:
        nostalgia, energy, danceability, romantic = 9, 5, 5, 8
        mood = "Romantic"
        contexts = ["Nostalgic moments", "Romantic moments", "Sing-alongs"]
    elif year < 2010:
        nostalgia, energy, danceability, romantic = 7, 6, 7, 6
        mood = "Celebration"
        contexts = ["Dance floor warm-up", "Celebration", "Sing-alongs"]
    else:
        nostalgia, energy, danceability, romantic = 5, 7, 8, 5
        mood = "Upbeat"
        contexts = ["Dance floor warm-up", "Dance floor peak"]

    title_lower = f"{track_meta.get('name', '')} {track_meta.get('album_name', '')}".lower()
    if any(k in title_lower for k in ["remix", "dj", "party", "nach", "dance", "thumak", "disco"]):
        energy = min(10, energy + 2)
        danceability = min(10, danceability + 2)
        mood = "Party"
        contexts = ["Dance floor peak", "High-energy party"]
    elif any(k in title_lower for k in ["pyar", "ishq", "dil", "tum", "nasha", "mohabbat", "sanam", "zindagi", "lag ja"]):
        romantic = min(10, romantic + 2)
        if energy > 6:
            energy -= 1
        mood = "Romantic"
        if "Romantic moments" not in contexts:
            contexts.insert(0, "Romantic moments")

    est_intro = 20000 if year < 2005 and duration_ms > 210000 else 12000
    est_outro = 15000 if duration_ms > 210000 else 10000

    return {
        "analysis_source": "estimated_heuristic",
        "genre": "Bollywood / Hindi" if year >= 1950 else "Classic",
        "era": era,
        "mood": mood,
        "energy": energy,
        "danceability": danceability,
        "nostalgia": nostalgia,
        "romantic_intensity": romantic,
        "familiarity": familiarity,
        "bpm": None,
        "vocal_entry_ms": est_intro,
        "intro_duration_ms": est_intro,
        "outro_duration_ms": est_outro,
        "iconic_intro": False,
        "suitable_contexts": contexts,
        "transition_tags": [era, mood],
        "analysis_notes": (
            "Estimated from track metadata (release year, popularity, title cues). "
            "Audio waveform has not been analyzed; BPM is omitted."
        ),
    }


def _track_to_meta_dict(track: Track) -> dict:
    return {
        "spotify_id": track.spotify_id,
        "name": track.name,
        "artists": track.artists or [],
        "album_name": track.album_name,
        "release_year": track.release_year,
        "popularity": track.popularity,
        "duration_ms": track.duration_ms,
    }


async def _llm_batch_chunk(chunk: list[dict]) -> dict[int, dict]:
    """Analyze up to 15 songs in a single fast LLM request. Returns map idx -> estimated dict."""
    if not settings.llm_configured or not chunk:
        return {}

    lines = [
        f"{i}: \"{t['name']}\" by {', '.join(t.get('artists') or [])} "
        f"(album: {t.get('album_name') or 'unknown'}, year: {t.get('release_year') or 'unknown'}, "
        f"duration_sec: {(t.get('duration_ms') or 0) // 1000})"
        for i, t in enumerate(chunk)
    ]

    prompt = (
        "Analyze these songs for Mehfil, an intelligent celebration & party DJ (many are Hindi/Bollywood/retro classics—use your real knowledge of each song, NOT just the compilation album release year).\n"
        "Songs:\n" + "\n".join(lines) + "\n\n"
        "Return ONLY valid JSON: {\"tracks\": [ ... ]} with one object per song in order, each containing:\n"
        "- index (int)\n"
        "- genre (string, e.g. 'Classic Bollywood', '90s Bollywood', 'Ghazal', 'Sufi Pop')\n"
        "- era (true original decade of the song, e.g. '1960s', '1970s', '1990s', '2000s', '2010s')\n"
        "- mood (one word: 'Romantic', 'Nostalgic', 'Emotional', 'Calm', 'Upbeat', 'Celebration', 'Party')\n"
        "- energy (int 1-10; slow ballads/ghazals 2-4, mid-tempo 5-6, danceable 7-10)\n"
        "- danceability (int 1-10)\n"
        "- nostalgia (int 1-10)\n"
        "- romantic_intensity (int 1-10)\n"
        "- familiarity (int 1-10)\n"
        "- iconic_intro (bool; BE STRICT: true ONLY for a small handful of famous, unmistakable slow/melodic openings like Lag Ja Gale, Pehla Nasha, Chura Liya, Chaiyya Chaiyya; false for upbeat/dance/party tracks and generic instrumental intros so a DJ can mix cleanly)\n"
        "- intro_sec (int 8-35, realistic instrumental intro duration in seconds before the main vocals start)\n"
        "- outro_sec (int 5-30, estimated outro length)\n"
        f"- suitable_contexts (2-3 strings chosen from: {VALID_CONTEXTS})\n"
        "Do NOT include bpm."
    )

    headers = {}
    if settings.effective_llm_api_key:
        headers["Authorization"] = f"Bearer {settings.effective_llm_api_key}"

    try:
        async with httpx.AsyncClient(timeout=40.0) as client:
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
            if resp.status_code != 200:
                logger.warning("LLM batch analysis failed (%s): %s", resp.status_code, resp.text[:300])
                return {}
            raw = resp.json()["choices"][0]["message"]["content"]
            parsed = json.loads(raw)
            items = parsed.get("tracks") if isinstance(parsed, dict) else parsed
            if not isinstance(items, list):
                return {}

            out: dict[int, dict] = {}
            for item in items:
                idx = item.get("index")
                if not isinstance(idx, int) or idx < 0 or idx >= len(chunk):
                    continue
                base = heuristic_estimate_from_dict(chunk[idx])
                intro_ms = max(0, min(60000, int(item.get("intro_sec", 15)) * 1000))
                outro_ms = max(0, min(45000, int(item.get("outro_sec", 15)) * 1000))
                ctx = [c for c in (item.get("suitable_contexts") or []) if c in VALID_CONTEXTS]
                base.update({
                    "analysis_source": "estimated_llm",
                    "genre": str(item.get("genre") or base["genre"]),
                    "era": str(item.get("era") or base["era"]),
                    "mood": str(item.get("mood") or base["mood"]),
                    "energy": max(1, min(10, int(item.get("energy", base["energy"])))),
                    "danceability": max(1, min(10, int(item.get("danceability", base["danceability"])))),
                    "nostalgia": max(1, min(10, int(item.get("nostalgia", base["nostalgia"])))),
                    "romantic_intensity": max(1, min(10, int(item.get("romantic_intensity", base["romantic_intensity"])))),
                    "familiarity": max(1, min(10, int(item.get("familiarity", base["familiarity"])))),
                    "iconic_intro": bool(item.get("iconic_intro", False)),
                    "vocal_entry_ms": intro_ms,
                    "intro_duration_ms": intro_ms,
                    "outro_duration_ms": outro_ms,
                    "suitable_contexts": ctx[:4] if ctx else base["suitable_contexts"],
                    "transition_tags": [str(item.get("era") or base["era"]), str(item.get("mood") or base["mood"])],
                    "bpm": None,
                    "analysis_notes": (
                        f"Estimated by AI ({settings.effective_llm_model}) from track metadata & song recognition. "
                        "Audio waveform not analyzed; BPM omitted."
                    ),
                })
                out[idx] = base
            return out
    except Exception as exc:
        logger.warning("LLM batch analysis exception: %s", exc)
        return {}


async def analyze_track_dicts_batch(track_dicts: list[dict], use_llm: bool = True) -> list[dict]:
    """Analyze a list of track metadata dicts in chunks without touching the DB."""
    results = [heuristic_estimate_from_dict(t) for t in track_dicts]
    if not use_llm or not settings.llm_configured or not track_dicts:
        return results

    chunk_size = 15
    chunks = [track_dicts[i : i + chunk_size] for i in range(0, len(track_dicts), chunk_size)]
    chunk_outputs = await asyncio.gather(*[_llm_batch_chunk(ch) for ch in chunks])

    for chunk_idx, mapping in enumerate(chunk_outputs):
        offset = chunk_idx * chunk_size
        for local_idx, est_dict in mapping.items():
            results[offset + local_idx] = est_dict
    return results


async def build_track_analysis(track: Track, preset_est: dict | None = None, use_llm: bool = False) -> TrackAnalysis:
    if preset_est:
        data = {
            "analysis_source": "estimated_heuristic",
            "bpm": None,
            "transition_tags": [preset_est.get("era", "Classic"), preset_est.get("mood", "Nostalgic")],
            "analysis_notes": (
                "Curated demo estimate for 25th anniversary Bollywood classics. "
                "Audio waveform not analyzed; BPM omitted."
            ),
            **preset_est,
        }
    else:
        meta = _track_to_meta_dict(track)
        data = (await analyze_track_dicts_batch([meta], use_llm=use_llm))[0]

    return TrackAnalysis(track_id=track.id, **data)
