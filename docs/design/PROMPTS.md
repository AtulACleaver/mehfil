# Prompts for your coding agent (Antigravity)

How to use these:
- Paste **one prompt at a time**, in order.
- After each one: run `npm run build`, open the result on your iPhone, and only move on when it works.
- If something breaks, paste the error back and say "fix only this".
- Before you start, copy this whole `design_handoff_mehfil_mobile` folder into the repo as `docs/design/`.

---

## Prompt 0: Context (paste first, in every new chat)

```
You are working on Mehfil, a Next.js 16 (App Router) + React 19 + Tailwind v4 + TypeScript frontend with a FastAPI backend, deployed on Vercel. The backend and all DJ logic must NOT change. lib/api.ts is the contract with the backend; do not change its function signatures.

We are rebuilding the frontend UI to match the design spec in docs/design/README.md, the tokens in docs/design/tokens.css, and the visual reference docs/design/design/Mehfil Plan.dc.html. Read README.md fully before writing code. Match the hex colors, font sizes, radii and spacing it lists exactly. Do not invent new colors or fonts.

Target: an installable web app that feels native on iPhone and iPad Safari. Rules: every touch target at least 44px, use env(safe-area-inset-*), 100dvh, animate only transform/opacity, and the page never scrolls (only lists do).

Work in small steps. Do only what the current prompt asks. When done, list the files you changed.
```

## Prompt 1: Split page.tsx without changing behavior

```
app/page.tsx is one ~53KB component. Refactor it WITHOUT changing any behavior or visuals:
- Move all state, effects, polling, Spotify Web Playback SDK setup, and fade/transition logic into a hook: app/hooks/useMehfil.ts. It returns the state and action functions the UI uses.
- Keep page.tsx rendering exactly the same JSX, now reading from useMehfil().
- No new features and no styling changes. The app must work identically afterwards.
```

## Prompt 2: Foundations (fonts, tokens, PWA, native feel)

```
1. In app/layout.tsx replace Geist with next/font/google Instrument_Serif (weight 400, styles normal+italic, variable --font-instrument-serif) and Hanken_Grotesk (weights 400,500,600,700, variable --font-hanken). Apply both variables on <html>.
2. Replace app/globals.css: keep `@import "tailwindcss";` then paste the full contents of docs/design/tokens.css. Remove the old :root/body rules.
3. Copy docs/design/public/* into /public.
4. In layout.tsx add:
   export const viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover", themeColor: "#17121a" };
   and in metadata: manifest "/manifest.webmanifest", icons.apple "/apple-touch-icon.png",
   appleWebApp: { capable: true, title: "Mehfil", statusBarStyle: "black-translucent" }.
5. Body classes: "bg-app text-ink font-sans h-dvh overflow-hidden".
Do not touch page UI yet.
```

## Prompt 3: App shell (tabs, mini-player, iPad sidebar)

```
npm install motion vaul
Build the app shell per docs/design/README.md → "Shell":
- components/shell/AppShell.tsx: under 1024px wide, a bottom TabBar (Home, Library, Search) at 82px including the safe area, with the floating MiniPlayer above it. At 1024px and wider: a 240px Sidebar, with NowPlaying always visible to the right and no MiniPlayer.
- Tabs are client-side state (no route change), so the music UI never remounts.
- MiniPlayer reads the current track from useMehfil(). Tapping it or dragging it up sets npExpanded=true.
- Use lucide-react icons (House, Library, Search), stroke 2.
- Exact colors and sizes are in the README. For now, put the OLD console UI inside a temporary "Home" tab so nothing is lost.
```

## Prompt 4: Home, Library, Starting mood

```
Build per README sections "01 Home" and "03 Starting mood / Mood sheet":
- components/home/Home.tsx: "Tonight" title, hero card with a 2×2 art mosaic and a 52px accent play button, and a "Start something new" list.
- components/library/Library.tsx: Spotify playlists (listRemoteSpotifyPlaylists / importSpotifyPlaylist) plus a Demo row (loadDemoPlaylist). Show Connect Spotify if not authed.
- components/sheets/MoodSheet.tsx using vaul Drawer: 3×3 preset tiles, selected state, "▶ Start with {mood}" button, and a "Plays on {device} · Change" line. Start = selectPlaylist + set mood + play.
- mode="start" (from Home/Library) or mode="change" (from the mood pill; no Start button, title "Change the mood", tapping a tile applies it and closes the sheet).
- There is NO energy slider. Remove the old console from the Home tab now.
```

## Prompt 5: Now Playing

```
Build components/nowplaying/NowPlaying.tsx per README "02 Now Playing":
- On iPhone, a full-screen layer animated with motion from the MiniPlayer (shared layoutId "np-art" on the artwork, spring stiffness 380 damping 34). Dragging down more than 120px or faster than 500px/s collapses it.
- Radial glow background, artwork, title (serif 30), artists, scrubber with seek, and the transport row.
- Artwork swipe: drag="x". Past 30% of the width or velocity above 500, call next/previous; otherwise spring back.
- Bottom stack: the Tell Mehfil field (submits to the existing natural-language command action) and a row with the mood pill (opens MoodSheet mode="change"), a Speaker button and an Up Next button.
- Buttons use whileTap={{ scale: 0.96 }}.
- Input font-size must be 16px so iOS doesn't zoom.
```

## Prompt 6: Up Next + transitions

```
Build components/sheets/UpNextSheet.tsx per README "04 Up Next":
- A transition card that renders only while a mix is pending: a 15s countdown ring with Mix now / Let it finish, wired to the existing actions.
- Use motion Reorder for the list, with a drag handle only (useDragControls on the ≡ icon). Locked tracks have no handle and can't be moved.
- Swipe a row left to reveal Play next / Remove. A full swipe removes the row and shows an undo toast.
- Long-press (500ms) opens an action menu: Play next, Lock/Unlock, Remove, Why this song?
- Pull-to-refresh calls the existing refresh/regenerate queue action. Remove the old Refresh button.
```

## Prompt 7: DJ toast, "Why this song?", log

```
- components/toast/DJToast.tsx: a queue showing one toast at a time, per README "DJ toast". Push a toast whenever the DJ makes a decision. Use the track's reason / intro_skip_reason / transition_reason from lib/api.ts, rewritten into short human copy (e.g. "Slowing things down for dinner" / "Next 4 songs are calmer"). Auto-hide after 4s, undo works for 5s, swipe up to dismiss, tap opens WhySheet.
- Every toast is also appended to djLog with a timestamp.
- components/sheets/WhySheet.tsx: "Coming up", the song, 2–3 bullet reasons, the line "Mood and intro timing are estimates.", the TONIGHT SO FAR log, and the Swap it / Lock it in buttons.
- Remove every remaining "Estimated" badge, BPM and energy number from the UI.
```

## Prompt 8: Mobile playback (most important)

```
Read docs/design/SPOTIFY_SETUP.md section 1. On iPhone/iPad the Web Playback SDK does not work, so playback goes through the Spotify app as a Spotify Connect device.
1. Only initialise the Web Playback SDK on desktop: skip it when /iPhone|iPad|Android/ matches the user agent, or when navigator.maxTouchPoints > 1 on a Mac UA (that's an iPad).
2. components/sheets/SpeakerSheet.tsx: list getDevices(). Label the device whose type is "Smartphone"/"Tablet" and matches this device's type as "This iPhone"/"This iPad". Selecting a device calls selectDevice(id, name, true).
3. When Play/Start is pressed and there is no active device, open SpeakerSheet in a "Wake Spotify" state with a button that sets window.location.href = "spotify:". When the page becomes visible again, poll getDevices every 1s for 15s. When a phone/tablet device appears, auto-select it and start playback.
4. Store device.supports_volume. If it's false, skip all volume fades: do a direct play/seek to the pre-vocal offset. In the transition card say "Jumps in right before the vocals".
5. Screen Wake Lock: request navigator.wakeLock.request("screen") while playing, and re-request on visibilitychange. Wrap everything in try/catch.
6. On visibilitychange → visible, immediately refetch playback state.
```

## Prompt 9: One device at a time + iPad layout

```
- When the app opens and Spotify's active device is a different device than this one while a session is live, show a modal: "Take over the party?" with Take over / Just watch. Take over = selectDevice(thisDeviceId) then resume. Just watch = read-only Now Playing ("Playing on {device}").
- iPad landscape (1024px and wider): build the layout in README "iPad landscape". Sidebar, artwork + controls on the left, a 360px Up Next panel on the right, and a bottom strip with 3 mood chips + More…, the Tell Mehfil field and a speaker pill. The DJ toast is centered at the top of the main area.
- In portrait it falls back to the iPhone layout with the tab bar.
```

## Prompt 10: Settings + cleanup

```
- components/sheets/SettingsSheet.tsx (opened from the Home avatar / sidebar): Spotify account (connect/disconnect), Transitions (the old Fine-Tune & Intro Rules controls), AI provider info, Demo mode, About (version "v1.0").
- Delete any leftover old console UI and unused components.
- Run eslint and build, and fix all errors.
```

## Prompt 11: iPhone QA pass

```
Review the whole app for iPhone/iPad issues and fix them:
- Nothing sits under the notch, the Dynamic Island or the home indicator (check safe areas in standalone mode).
- No double-tap zoom, no zoom on input focus, no blue tap highlight, no text-selection callout on long-press.
- Only lists scroll; the body never rubber-bands.
- Sheets dismiss by drag. Every target is at least 44px.
- Rotate the iPad: the layout switches cleanly at 1024px.
- Any action that fails shows a short toast, never an alert().
List anything you could not verify.
```
