# Mehfil — Intelligent Event & Party DJ

**Mehfil** (*a gathering filled with music and warmth*) is an intelligent personal DJ built to curate and control music during live celebrations—initially crafted for a 25th wedding anniversary evening of Hindi/Bollywood classics and party favorites.

Instead of playing a static playlist from start to finish, Mehfil reads the room, adapts upcoming track selection to shifting moods and energy, trims long instrumental intros so songs hit their stride cleanly, and transitions smoothly between tracks.

---

## Key Features (v1.0.0)

- **Spotify Integration & In-Browser Audio:** OAuth 2.0 login, playlist import/sync, Spotify Connect device picker, and built-in **Spotify Web Playback SDK** (`Mehfil Console (Browser)`) so audio plays directly from your browser or any Spotify device *(requires Spotify Premium)*.
- **One-Click Demo Mode:** Built-in 20-track *Mehfil — 25th Anniversary Classics* playlist in **Simulated Playback** mode for testing without Spotify credentials.
- **Mood Presets & Natural-Language Commands:** Switch between 9 curated presets (*Romantic, Nostalgic, Calm & Elegant, Family Gathering, Socializing, Celebration, Dance Floor Warm-up, High-Energy Party, Emotional Moments*) or type plain-English instructions like *"Get people on the dance floor, don't go crazy yet"*.
- **Smart DJ Transition Planner:** Major mood changes don't abruptly cut the current song or wait 5 minutes—Mehfil schedules a ~15-second mix-out countdown with **Mix Now** / **Let Finish** controls and performs a smooth volume fade-out → track entry → fade-in.
- **Pre-Vocal Intro Jumping:**
  - Opening song starts **10 seconds before** estimated vocal entry.
  - Subsequent songs start **2 seconds before** estimated vocal entry.
  - Intros under **5 seconds** start naturally at `0:00`.
- **AI Transparency & Operator Control:** Explains why each upcoming track was selected; lets you lock, reorder, skip, or manually play any song at any time.
- **Honest Music Provenance:** Clearly labels AI/metadata estimates (`Estimated`) and never fabricates BPM when audio waveforms have not been analyzed (see [ARCHITECTURE.md](./ARCHITECTURE.md)).

---

## Architecture Overview

- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind CSS, Spotify Web Playback SDK
- **Backend:** FastAPI (Python 3.11+), SQLAlchemy (SQLite locally, PostgreSQL in production), stateless DB-backed DJ & playback state
- **AI Analysis & Mood Parsing:** Deterministic rule engine by default (`$0` cost), optionally enhanced with any OpenAI-compatible provider (Google Gemini free tier, Groq, local Ollama, or OpenAI)

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the Spotify API investigation, system diagram, and v1.1+ roadmap.

---

## Running Locally

### Option A: Standard Local Dev (Frontend + Backend)

1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env
   # Optional: add SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET and free Gemini/Groq/Ollama config
   uv sync
   uv run uvicorn app.main:app --reload --port 8000
   ```

2. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000). Next.js proxies `/api/*` to `http://127.0.0.1:8000/api/*` in development automatically.

3. **Run Tests & Build:**
   ```bash
   cd backend && uv run pytest -v
   cd frontend && npm run build
   ```

### Option B: Vercel CLI (`vercel dev`)
```bash
vercel dev
```

---

## Production Deployment on Vercel

Mehfil is configured with a root [vercel.json](./vercel.json) and [api/index.py](./api/index.py) so both the Next.js frontend and FastAPI backend deploy together on one Vercel domain.

### 1. Environment Variables in Vercel
Configure these in **Vercel Project Settings → Environment Variables** (or via `vercel env add`):

| Variable | Required? | Notes |
|---|---|---|
| `DATABASE_URL` | **Recommended** | PostgreSQL connection string (e.g. Neon or Supabase). Without it, Vercel falls back to ephemeral `/tmp/mehfil.db` which resets on cold starts. |
| `SPOTIFY_CLIENT_ID` | For Spotify | From your [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). |
| `SPOTIFY_CLIENT_SECRET` | For Spotify | From your Spotify Developer Dashboard. |
| `SPOTIFY_REDIRECT_URI` | Optional | Auto-detected from request host (`https://<your-app>.vercel.app/api/auth/spotify/callback`) if omitted. Add that exact URL to Spotify Dashboard → **Redirect URIs**. |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | Optional | E.g. Gemini (`https://generativelanguage.googleapis.com/v1beta/openai`, `gemini-3.5-flash-lite`). Omit for zero-cost heuristic mode. |

### 2. Deploy with Vercel CLI
```bash
vercel --prod
```

---

## Honest Capability Matrix (v1.0.0)

| Capability | Status | Notes |
|---|---|---|
| Spotify OAuth, Playlist Sync & Web Playback SDK | **Implemented** | Requires Spotify Premium & Developer App credentials. |
| Demo 25th Anniversary Playlist | **Implemented** | 20 curated classics in Simulated Mode (no audio bundled). |
| Track Metadata (Title, Artist, Duration, Era) | **Implemented** | Direct from Spotify Web API or demo seed. |
| Musical Attributes & Intro/Outro Timestamps | **Estimated** | Spotify deprecated `audio-features`/`audio-analysis` in Nov 2024; `bpm` is omitted (`null`) unless waveform-analyzed. |
| Smooth Fade Transitions & Pre-Vocal Entry | **Implemented** | Volume fade-out → jump to pre-vocal offset → fade-in. |
| True Overlapping Dual-Deck Audio Crossfade | **Roadmap (v1.1+)** | Unsupported on Spotify DRM streams; planned via `LocalAudioAdapter` + `librosa`. |

---

## License

[MIT](./LICENSE)
