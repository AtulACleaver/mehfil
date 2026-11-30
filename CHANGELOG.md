# Changelog

All notable changes to **Mehfil** are documented in this file.

## [1.0.0] - 2026-11-30

### Added
- **Spotify OAuth 2.0 & Playlist Sync:** Connects to Spotify Premium, imports playlists (supporting Spotify's updated `/items` & legacy `/tracks` schemas), and plays directly via in-browser **Spotify Web Playback SDK** or external Spotify Connect devices.
- **25th Anniversary Demo Mode:** Built-in 20-track Hindi/Bollywood classics demo playlist with simulated playback for instant offline/no-credential evaluation.
- **Intelligent Music Analysis (`estimated_llm` / `estimated_heuristic`):** Chunked batch analysis supporting free Gemini / Groq / local Ollama endpoints or zero-cost deterministic heuristics, with strict provenance badges (omits BPM when audio is not waveform-analyzed).
- **Mood-Driven DJ Engine:** 9 celebration presets, optional 1–10 sliders, natural-language Mood Transition Commands, multi-factor queue scoring with energy ramping and dance-floor protection, queue locking/reordering, and 1-line AI explanations.
- **Smart Intro Skipping & Smooth Transitions:** Pre-vocal intro jumping (`-10s` on the opening track, `-2s` on subsequent tracks, preserving tracks with `<5s` intros), mood-shift transition countdowns (~15s mix-out with **Mix Now** / **Let Finish** overrides), and smooth volume fade-out / fade-in transitions.
- **Vercel Production Support:** Stateless DB-backed playback session state, PostgreSQL (`psycopg`) support, root `api/index.py` serverless entrypoint, and `vercel.json` routing.
