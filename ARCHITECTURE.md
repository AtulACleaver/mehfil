# Mehfil — Architecture & Spotify API Investigation

## 1. Spotify API Investigation & Realities

Before choosing the playback and analysis architecture for Mehfil, we evaluated Spotify's current Web API and Web Playback SDK restrictions:

### A. Audio Analysis & Metadata Restrictions (Effective Nov 27, 2024)
For newly registered Spotify Developer applications (and Development Mode apps), Spotify restricted (`403 Forbidden`) the following endpoints:
- `GET /v1/audio-features` & `GET /v1/audio-features/{id}` (energy, danceability, valence, tempo/BPM)
- `GET /v1/audio-analysis/{id}` (beats, bars, sections, segments)
- `GET /v1/recommendations`
- `preview_url` on track objects in standard responses

Additionally, in Spotify's updated playlist API responses, track totals and items reside under `items` / `item` rather than `tracks` / `track`. Mehfil supports both schemas cleanly.

**Our Solution:**
1. **Strict Provenance Tracking:** Every track profile distinguishes between:
   - `spotify_metadata`: Verified facts from Spotify (title, artist, album, duration, release year, popularity, ISRC).
   - `estimated_heuristic` / `estimated_llm`: Estimated genre, true original era, mood, energy, danceability, nostalgia, romantic intensity, and intro/outro offsets—explicitly badged in the UI. `bpm` is left `null` unless verified by actual audio analysis.
   - `verified_audio`: Reserved for Milestone 2 (`v1.1+`) when analyzing user-owned local audio files with `librosa`.

### B. Playback, Seeking & Crossfading Restrictions
- **Spotify Premium Required:** Both Spotify Connect Web API and the Web Playback SDK require a Spotify Premium account.
- **No Simultaneous Dual-Stream Crossfading on Spotify:** Spotify DRM prevents opening two audio streams simultaneously in the browser or extracting raw PCM buffers for Web Audio mixing.
- **What IS Supported & How Mehfil Delivers Smooth Flow:**
  - In-browser **Spotify Web Playback SDK** (`Mehfil Console (Browser)`) + external Spotify Connect devices.
  - **Pre-Vocal Intro Jumping:** Uses `position_ms` on play plus a post-load URI verification & local `player.seek()` so tracks start `10s` before vocals on the opening track and `2s` before vocals on subsequent tracks (skipping intros `<5s` untouched).
  - **Smooth Fade Transitions:** Uses local Web Playback SDK `setVolume` ramps (or Spotify Connect volume steps on external devices) to fade out smoothly to silence before switching tracks, then ramp cleanly back in.

---

## 2. Modular System Architecture (Production & Serverless-Ready)

```
┌────────────────────────────────────────────────────────────────────────┐
│               Next.js 16 + Tailwind + Spotify Web Playback SDK         │
│    Now Playing │ Mood & Sliders │ NL Command │ Up Next │ Device Picker │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Same-origin /api/* (Vercel or Next rewrite)
┌───────────────────────────────────▼────────────────────────────────────┐
│                    FastAPI Backend (api/index.py -> app)               │
│                                                                        │
│  ┌─────────────────┐  ┌──────────────────┐  ┌───────────────────────┐  │
│  │  Spotify Module │  │ Analysis Module  │  │    DJ Engine Module   │  │
│  │  - OAuth 2.0    │  │ - Batch LLM est. │  │ - Mood presets & NL   │  │
│  │  - /items sync  │  │ - Heuristic est. │  │ - Multi-factor scorer │  │
│  │  - Connect API  │  │ - Provenance tag │  │ - Pre-vocal entry     │  │
│  └────────┬────────┘  └────────┬─────────┘  └──────────┬────────────┘  │
│           │                    │                       │               │
│           ▼                    ▼                       ▼               │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │       Stateless DB-Backed PlaybackManager & Session State        │  │
│  │     PostgreSQL (Prod / Neon / Supabase) or SQLite (Local Dev)    │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

All session state—including active device, planned mood-shift transitions, volume, intro-skip metadata, and simulated playback timers—is persisted in the database so the backend runs reliably across Vercel Python serverless invocations.

---

## 3. Roadmap

- **v1.0.0 (Current Release):** Spotify OAuth + playlist sync + Web Playback SDK, 25th Anniversary demo playlist, Gemini/heuristic batch analysis, mood presets + natural-language commands, pre-vocal intro skipping (`-10s` / `-2s`), mood-shift transition planner (~15s mix-out), smooth volume fade transitions, Vercel deployment.
- **v1.1 (Next):** Manual intro/outro timestamp fine-tuning UI, `LocalAudioAdapter` + `librosa` BPM/vocal-entry waveform verification (`verified_audio`), true dual-deck Web Audio crossfading for local files.
- **v1.2+:** Crowd energy feedback loop, tempo/beat-matched local transitions, multi-source library blending.
