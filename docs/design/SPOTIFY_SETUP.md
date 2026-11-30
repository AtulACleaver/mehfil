# Spotify + iPhone/iPad: what to change, and how playback actually works

## 1. How sound plays on iPhone / iPad (plain English)

**Mobile Safari is not allowed to play Spotify audio itself.** Spotify's in-browser player (the "Web Playback SDK", which shows up as *Mehfil Console (Browser)*) only runs in desktop browsers. On iPhone and iPad it will never appear. This is a Spotify restriction, not a bug in Mehfil.

So on mobile, Mehfil is the **brain and the remote**, and the **Spotify app** is the speaker:

```
 Mehfil (Safari / home-screen app)   ──tells──▶   Spotify servers   ──tells──▶   Spotify app on the SAME iPhone
   picks songs, timing, moods                                                     makes the sound
```

What you'll experience: **you tap Play in Mehfil, and the music comes out of your phone** (or the Bluetooth/AirPlay speaker it's connected to). The Spotify app plays quietly in the background. You never have to look at it. Your Premium account covers this.

It also works the other way round: Mehfil on your iPhone can play through *any* Spotify Connect device, like a laptop running Spotify, a Sonos, an Echo, a smart TV, or the iPad's Spotify app.

### The three catches, and how the design handles them

1. **The Spotify app has to be awake.** If the Spotify app hasn't been opened in a while, iOS puts it to sleep and it disappears from Mehfil's device list.
   → Design: when you press Play and no device is found, the speaker sheet shows **"Wake Spotify"**. That button opens the Spotify app (`spotify:` link). You switch back to Mehfil, the phone appears as **"This iPhone"**, and Mehfil starts the song there. This normally happens once per party. While music is playing, iOS keeps Spotify awake.
2. **iOS doesn't let Mehfil change the Spotify app's volume.** The device reports `supports_volume: false`, so the smooth *fade out → fade in* can't run on an iPhone or iPad.
   → Design: Mehfil checks `supports_volume`. If it's false, Mehfil does a **clean jump straight to the pre-vocal point** (intro skipping still works, because seek is allowed). Real fades still happen on desktop, Sonos, Echo, TV and similar devices. The "Why this song?" sheet says which one happened.
3. **The screen sleeping.** If Mehfil's screen locks, Mehfil stops sending commands, but Spotify keeps playing what it already has.
   → Design: Mehfil requests a Screen Wake Lock while a party is live, and resyncs when it comes back to the foreground.

**One device at a time:** if Mehfil is opened on a second device, it asks "Take over the party?". Saying yes moves playback with Spotify's transfer endpoint (`PUT /me/player`, already in `spotify_transfer_playback`).

## 2. Spotify Developer Dashboard: changes to make

Go to https://developer.spotify.com/dashboard → your Mehfil app → **Settings**.

1. **Redirect URIs.** Add both of these exactly, then press Save:
   - `https://mehfil-roan.vercel.app/api/auth/spotify/callback`
   - `http://127.0.0.1:8000/api/auth/spotify/callback` (local dev; Spotify no longer accepts `localhost`, and the loopback IP is the allowed form)
   - If you add a custom domain later, add its callback too.
2. **APIs used.** Tick **Web API** and **Web Playback SDK**.
3. **User Management.** Add the email of **every Spotify account that will log in** (yours, plus anyone else who'll run a party). In development mode, accounts that aren't on this list get errors after login. Spotify has tightened development-mode rules recently (the app owner needs Premium, and there's a small cap on allowed users), so check the current limits on that page.
4. **Scopes:** no change needed. The app already requests `streaming`, `user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`, `playlist-read-private`, `playlist-read-collaborative`, `user-read-private` and `user-read-email`.

## 3. Vercel: changes to make

Vercel → Project → Settings → Environment Variables (Production):

| Variable | Why it matters for mobile |
|---|---|
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Required. |
| `DATABASE_URL` | **Set this.** Without it, the database lives in `/tmp` and resets on every cold start. That logs you out of Spotify mid-party. A free Neon or Supabase Postgres is enough. |
| `SPOTIFY_REDIRECT_URI` | Optional. If you set it, it must match the dashboard exactly. |

Redeploy after changing these.

## 4. On your iPhone / iPad

1. Install the **Spotify app** and log in with the **same Premium account** you use in Mehfil.
2. Open Spotify once, play anything for a second, then pause it. This registers the device.
3. If your Spotify app shows a **"Spotify Connect in background"** option (Settings → Devices), turn it on.
4. Open https://mehfil-roan.vercel.app in **Safari** → Share → **Add to Home Screen**. Always launch Mehfil from that icon: it runs full screen, with no browser bars.
5. Turn off Low Power Mode during events. It can cut background activity and the wake lock.
6. Optional: Settings → Display & Brightness → Auto-Lock → Never on the iPad that sits on the stand.

## 5. Pre-party test (5 minutes)

- [ ] Launch Mehfil from the home-screen icon, connect Spotify, and come back logged in.
- [ ] Pick a playlist, pick a mood, press Start. Sound comes from the phone within about 2 seconds.
- [ ] Force-quit Spotify, press Play in Mehfil. "Wake Spotify" appears, works, and playback starts.
- [ ] Lock the phone for 1 minute, unlock it. Mehfil shows the correct current song.
- [ ] Change the mood. A toast appears, and the next song starts at the vocals.
- [ ] Open Mehfil on the iPad. "Take over the party?" appears and moves playback to the iPad.
