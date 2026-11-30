# Handoff: Mehfil mobile redesign (iPhone + iPad web app)

## Overview
Mehfil is an event DJ built on Spotify. This redesign turns the current all-on-one-page console (`app/page.tsx`) into a calm, music-app-style **installable web app** for iPhone and iPad:
- Three tabs: Home, Library, Search.
- A persistent mini-player that expands into Now Playing.
- Everything else lives in bottom sheets.
- The DJ's reasoning shows up as short, non-intrusive toasts.

**Backend and DJ logic stay exactly as they are.** This is a frontend rebuild on top of the existing `lib/api.ts`.

## About the design files
`design/Mehfil Plan.dc.html` is a **design reference built in HTML**. Open it in a browser; it needs `support.js` next to it. It shows the intended look, layout and behavior. Don't copy it as code. Rebuild it in the existing Next.js 16 + Tailwind v4 + React 19 app using normal components.

## Fidelity
**High-fidelity** for colors, type, spacing, radii and layout. Match the hex values and sizes below. Album-art squares in the mock are flat colors: use the real `album_art_url`.

## Libraries to add
- `motion` (formerly framer-motion): drag, springs, layout animation, `Reorder` for Up Next.
- `vaul`: iOS-style bottom sheets with drag-to-dismiss.
- `lucide-react` is already installed. Use it for all icons, at 1.75–2px stroke.

## Fonts
- **Instrument Serif 400** (regular + italic) for display: page titles, track titles, sheet titles.
- **Hanken Grotesk 400/500/600/700** for everything else.

Load both with `next/font/google`, as CSS variables `--font-instrument-serif` and `--font-hanken`. Remove Geist.

## Design tokens
All tokens are in `tokens.css`. Paste it into `app/globals.css`. Summary:
- **Surfaces:** page `#0f0c10` · field `#120e15` · app `#17121a` · card `#1c171f` · sheet `#1e1822` · raised `#241c28` · control `#2d2432` · glow `#4a1e2a`
- **Ink:** `#f4ece2` · `#d8c9d2` · `#c9b9c0` · muted `#b9aab6` · faint `#9a8c98` · inactive `#8c7d8a` · line `rgba(255,255,255,.07)`
- **Accent:** `#f2a93b` (hover `#ffc56b`), text on accent `#1a1208`, selected tile bg `#3a2a1c` with text `#ffd79a`, danger `#c2414f`
- **Type scale (px):** display 40 (tab titles) / 36 (Up Next) / 30 (track title, sheet titles) / 44 (iPad track title). Sans: 19 semibold section · 18 semibold card title · 16 body · 15 row title semibold · 14 secondary · 13 meta · 12 caption · 11 tab label 600. Eyebrows: 12–13px, 700, letter-spacing .12–.14em, uppercase.
- **Radii:** 8 small art · 10 · 14 tiles/rows · 16 artwork + mini-player · 20–22 cards · full-round pills/buttons · 28 sheet top corners
- **Spacing:** 4 · 6 · 8 · 10 · 12 · 14 · 16 · 20 · 24. Screen side padding is 20 on iPhone and 34 on iPad.
- **Touch targets:** at least 44×44. Primary round buttons are 48–54.

## Screens

### Shell
- iPhone, and iPad portrait under 1024px wide: bottom **tab bar**, 82px tall including the safe area. Background `rgba(18,14,21,.96)` with backdrop blur and a top hairline. Three items, each a 24px icon over an 11px/600 label. Active item is accent, inactive is `#8c7d8a`.
- The **mini-player** floats 8px from the sides and sits directly above the tab bar. It is 58px tall, radius 16, bg `#2d2432`, shadow-float. Contents: 40px art (radius 8), title 15/600, device line 12 muted, then play/pause and next (44px targets).
- iPad 1024px and wider: a **240px sidebar** in bg `#120e15`. "Mehfil" wordmark in 32px serif, then nav rows (radius 12; active row is bg `#2d2432` with accent text), then a PLAYLISTS list (28px art). Now Playing is always visible to the right of it (see the iPad screen below). There is no mini-player.
- Every edge respects `env(safe-area-inset-*)`. Use `100dvh`. Only lists scroll; the page itself never scrolls.

### 01 Home
- Header: "Tonight" in 40px serif, avatar on the right (34px) that opens Settings.
- Hero card (bg `#241c28`, radius 22, padding 14): a 2×2 album-art mosaic (150px tall, radius 14, 4px gaps), the event/playlist name (18/600), a meta line "20 classics · starts Calm & Elegant", and a 52px accent play button. Pressing play opens the **Starting mood** sheet.
- "Start something new" list: 48px art, name 16/500, "Spotify · 64 songs" 13 muted. Tapping a row also opens Starting mood.
- No "No playlist selected" empty state. If there are no playlists yet, the hero card offers Demo or Connect Spotify instead.

### 02 Now Playing (iPhone, full-screen sheet over the tabs)
- Background: radial glow `radial-gradient(130% 55% at 50% 0%, <glow> 0%, #17121a 75%)`. Upgrade to the dominant color of the album art if possible.
- Grabber 38×5 at the top. Artwork is full width minus 48 (294px on a 390pt phone), radius 16, shadow-art.
- Title 30px serif + artists 15 `#c9b9c0`, with a ··· menu on the right. Scrubber is 5px tall with a cream fill and 12px times underneath (remaining time shown as −m:ss). Transport row: previous 34, play/pause 50, next 34.
- Bottom stack, pinned 22px above the safe area, 10px gap:
  1. **Tell Mehfil** field: 48px tall, fully round, bg `#120e15`, 1px border `rgba(255,255,255,.12)`, placeholder "Tell Mehfil what the room needs…", and a 38px accent send button with ↑.
  2. A row with the **mood pill** (flex 1, 48px, bg `rgba(255,255,255,.1)`, accent dot + mood name + chevron-up), a **speaker** button (48px round) and an **Up Next** button (48px round).

### 03 Starting mood / Mood sheet
- Sheet bg `#1e1822`, top radius 28, grabber.
- Header: 52px playlist art, a meta line "Anniversary Night · 20 songs", and the title "How does it start?" in 30px serif.
- 3×3 grid of the 9 presets (Romantic, Nostalgic, Calm & Elegant, Family, Socializing, Celebration, Warm-up, High-Energy, Emotional). Tiles are 92px tall, radius 16, bg `#2d2432`, label 14/600 bottom-left. Selected tile: bg `#3a2a1c`, 2px accent border, text `#ffd79a`.
- 54px full-width accent button "▶ Start with {mood}". Under it: "Plays on {device} · Change".
- **Mid-party, the same sheet opens from the mood pill**, without the Start button and with the title "Change the mood". Tapping a tile applies it immediately and closes the sheet.
- **There is no energy slider anywhere.** Moods only.

### 04 Up Next (sheet, opened from Now Playing)
- Title "Up Next" in 36px serif, count on the right.
- **Transition card**, shown only while a mix is pending: bg `#2d2432`, radius 20. It holds a 40px countdown ring (accent conic progress over 15s, seconds in the center), "Mixing into {song}" 15/600, and "Fades in right before the vocals" 12 muted. When the device has no volume control, that line reads "Jumps in right before the vocals". Below are two 40px buttons: **Mix now** (accent) and **Let it finish** (outline).
- Rows: 46px art, title 15/600, artist 13 muted, ≡ drag handle on the right. Locked songs get a lock icon and the word "Locked" in accent, and cannot be moved.
- Gestures: swipe a row left to reveal **Play next** (accent) and **Remove** (danger, 78px each). A full swipe removes the song, with an undo toast. Drag ≡ to reorder. Long-press opens the action menu.
- Pull-to-refresh replaces the old Refresh button.

### 05 "Why this song?" (sheet)
- Opened by tapping a toast, or long-press → "Why this song?".
- Content: a "Coming up" label, the song in 28px serif with 52px art, then 2–3 plain-language reasons with accent bullets. These come from `reason`, `intro_skip_reason` and `transition_reason`.
- One faint line: "Mood and intro timing are estimates."
- **TONIGHT SO FAR:** a log of DJ actions with timestamps.
- Buttons: **Swap it** and **Lock it in** (accent).

### iPad landscape (1024px and wider)
- Sidebar | Now Playing area with a glow background, padded 34.
- Two columns: artwork 380px with title 44 serif, scrubber and transport on the left; an Up Next panel 360px wide on the right (bg `rgba(18,14,21,.6)`, radius 24).
- Bottom strip: the 3 most-used mood chips plus "More…", the Tell Mehfil field, and a speaker pill showing the device name.
- The toast is centered at the top of the Now Playing area.

### DJ toast (all sizes)
- Pill at the top, bg `rgba(36,28,40,.94)`, 1px border `rgba(255,255,255,.08)`, radius 22, shadow-toast.
- Contents: accent dot, title 14/600 (for example "Slowing things down for dinner"), subline 12 muted (for example "Next 4 songs are calmer · tap for why"), and **Undo** in accent.
- Shows once per DJ decision (mood change, intro skip, transition). Auto-hides after 4s; Undo works for 5s. Swipe up to dismiss, tap to open "Why this song?". Toasts queue and never stack more than one.

### Speaker sheet
- List of devices from `getDevices`. The current phone is labeled **"This iPhone"** / **"This iPad"**.
- If no device is found, show the **Wake Spotify** state. See `SPOTIFY_SETUP.md` §1.

### Settings (via the avatar)
Spotify account, Transitions (pre-vocal entry offsets, fades on/off), AI provider, Demo mode, About (version). This replaces the old "Fine-Tune & Intro Rules" panel.

## Interactions and motion
- Everything that moves follows the finger and settles on a spring. Animate only `transform` and `opacity`.
- **Sheets** (vaul): dismiss at 33% drag or when velocity is above 500px/s. Rubber-band when pulled above the top.
- **Mini-player → Now Playing:** drag up or tap. Use a shared-layout transition so the art grows into place: `motion` `layoutId="np-art"`, spring stiffness 380, damping 34. Pull down anywhere on Now Playing to collapse it.
- **Artwork swipe:** drag on the x-axis. Past 30% of the width or 500px/s, call next/previous and animate out; otherwise spring back. On Up Next, swipe with a 1:1 finger follow, snapping open at 60px.
- **Taps:** buttons scale to 0.96 on press. Selected tiles do a 1.0 → 0.97 → 1.0 snap. iOS Safari has no vibration API, so these snaps are the "haptic" feel.
- Toast: in with `y: -20 → 0` plus fade, about 250ms ease-out.
- Respect `prefers-reduced-motion`.

## State
Keep the existing session state from `lib/api.ts`. New UI state you'll need:
- `npExpanded`
- `activeSheet` (`mood | upnext | why | speaker | settings | null`)
- `startingPlaylistId`
- `toastQueue[]`
- `djLog[]`
- `pendingTransition` (with `endsAt`)
- `deviceSupportsVolume`
- `isActiveController` (the one-device rule)

## What gets removed from the current UI
- The "v1.0 • Event DJ" header moves to Settings → About.
- The Library/Demo/Connect buttons move to the Library tab and onboarding.
- The always-visible 9 presets move to the Mood sheet.
- The 4 example prompts become 2 contextual chips under the field, shown only when it's focused.
- The "AI-sequenced" label and Refresh button go.
- Energy numbers, BPM and per-track "Estimated" tags go.
- The Mix Now / Let Finish panel only appears during a transition.

## Assets
- `public/`: `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (saffron italic "m" on the app background). Copy these into the repo's `public/`.
- Album art comes from Spotify `album_art_url`.

## Files in this bundle
- `README.md`: this spec
- `PROMPTS.md`: step-by-step prompts for your coding agent
- `SPOTIFY_SETUP.md`: Spotify dashboard, Vercel and iPhone setup, and how mobile playback works
- `tokens.css`: design tokens and native-feel CSS
- `public/`: icons and manifest
- `design/Mehfil Plan.dc.html` + `design/support.js`: the visual reference
