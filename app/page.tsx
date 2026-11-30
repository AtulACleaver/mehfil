"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Info,
  Laptop,
  Library,
  Lock,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Send,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  X,
} from "lucide-react";
import {
  api,
  Capabilities,
  DJSession,
  PlaybackState,
  Playlist,
  PlayResult,
  QueueItem,
  SpotifyDevice,
  Track,
} from "@/lib/api";

interface SpotifyWebPlayer {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void>;
  seek?: (position_ms: number) => Promise<void>;
  setVolume?: (volume: number) => Promise<void>;
  addListener: (event: string, cb: (payload: Record<string, unknown>) => void) => void;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (opts: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyWebPlayer;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

const MOOD_PRESETS = [
  "Romantic",
  "Nostalgic",
  "Calm & Elegant",
  "Family Gathering",
  "Socializing",
  "Celebration",
  "Dance Floor Warm-up",
  "High-Energy Party",
  "Emotional Moments",
];

const QUICK_COMMANDS = [
  "People are having dinner, slow things down",
  "Get people on the dance floor, don't go crazy yet",
  "Play nostalgic songs everyone knows",
  "Party is getting boring, boost the energy!",
];

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function DJConsolePage() {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [session, setSession] = useState<DJSession | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [browserDeviceId, setBrowserDeviceId] = useState<string | null>(null);
  const [sdkError, setSdkError] = useState<string | null>(null);

  const [commandInput, setCommandInput] = useState("");
  const [showSliders, setShowSliders] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showSpotifyImport, setShowSpotifyImport] = useState(false);
  const [remotePlaylists, setRemotePlaylists] = useState<Array<{ spotify_id: string; name: string; track_count: number }>>([]);
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const webPlayerRef = useRef<SpotifyWebPlayer | null>(null);
  const advancingRef = useRef(false);
  const fadingRef = useRef(false);
  const pendingIntroSeekRef = useRef<{ uri: string; position_ms: number } | null>(null);

  const refreshDevices = useCallback(async () => {
    try {
      const res = await api.getDevices();
      setDevices(res.devices);
    } catch {
      // ignore if disconnected
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [c, pls, sess, q, pb] = await Promise.all([
        api.getCapabilities(),
        api.listPlaylists(),
        api.getSession(),
        api.getQueue(),
        api.getPlaybackState(),
      ]);
      setCaps(c);
      setPlaylists(pls);
      setSession(sess);
      setQueue(q);
      setPlayback(pb);
      if (pb.playback_error) {
        setErrorMsg(pb.playback_error);
      }
      if (sess.active_playlist_id) {
        const trs = await api.getPlaylistTracks(sess.active_playlist_id);
        setTracks(trs);
      }
      if (c.spotify_connected) {
        refreshDevices();
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Backend unreachable. Start FastAPI on port 8000.");
    }
  }, [refreshDevices]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Initialize Spotify Web Playback SDK in browser when connected to Spotify
  useEffect(() => {
    if (!caps?.spotify_connected || webPlayerRef.current) return;

    const initPlayer = () => {
      if (!window.Spotify || webPlayerRef.current) return;
      const player = new window.Spotify.Player({
        name: "Mehfil Console (Browser)",
        getOAuthToken: (cb) => {
          api.getSpotifyToken()
            .then((res) => cb(res.access_token))
            .catch(() => setSdkError("Could not refresh Spotify token. Try reconnecting Spotify."));
        },
        volume: 0.85,
      });

      player.addListener("ready", ({ device_id }) => {
        const id = String(device_id || "");
        if (!id) return;
        setBrowserDeviceId(id);
        setSdkError(null);
        api.selectDevice(id, "Mehfil Console (Browser)", true).then(() => {
          refreshDevices();
          refreshAll();
        });
      });

      player.addListener("not_ready", () => {
        setBrowserDeviceId(null);
      });

      player.addListener("authentication_error", ({ message }) => {
        setSdkError(`Spotify auth needs reconnecting (${String(message || "scope update")}). Click Reconnect Spotify.`);
      });

      player.addListener("account_error", () => {
        setSdkError("Spotify Web Playback requires a Spotify Premium account.");
      });

      player.addListener("initialization_error", ({ message }) => {
        setSdkError(`Browser player error: ${String(message || "DRM blocked")}. Open Spotify Desktop/App as an alternative device.`);
      });

      player.addListener("player_state_changed", (payload) => {
        const paused = Boolean(payload?.paused);
        const position = Number(payload?.position ?? 0);
        const trackWindow = payload?.track_window as { current_track?: { uri?: string } } | undefined;
        const currentUri = trackWindow?.current_track?.uri;
        const pending = pendingIntroSeekRef.current;
        if (pending && currentUri === pending.uri && !paused) {
          if (position < pending.position_ms - 2500) {
            player.seek?.(pending.position_ms).catch(() => {});
          }
          pendingIntroSeekRef.current = null;
        }
        api.getPlaybackState().then(setPlayback).catch(() => {});
      });

      player.connect();
      webPlayerRef.current = player;
    };

    if (window.Spotify) {
      initPlayer();
      return;
    }

    window.onSpotifyWebPlaybackSDKReady = initPlayer;
    if (!document.getElementById("spotify-sdk-script")) {
      const script = document.createElement("script");
      script.id = "spotify-sdk-script";
      script.src = "https://sdk.scdn.co/spotify-player.js";
      script.async = true;
      document.body.appendChild(script);
    }
  }, [caps?.spotify_connected, refreshAll, refreshDevices]);

  // Poll playback state every 1s & auto-advance at planned DJ transition / smart outro trim
  useEffect(() => {
    if (!playback?.is_playing) return;
    const id = setInterval(async () => {
      try {
        const pb = await api.getPlaybackState();
        setPlayback(pb);
        const targetEnd = pb.planned_transition_ms || pb.recommended_end_ms || pb.duration_ms;
        // Start smooth fade-out slightly before targetEnd so transition completes cleanly at targetEnd
        if (
          !advancingRef.current &&
          !fadingRef.current &&
          targetEnd > 5000 &&
          pb.progress_ms >= targetEnd - 2200
        ) {
          advancingRef.current = true;
          try {
            await performSmoothTransition((useBackendFade) => api.next(useBackendFade));
            await refreshAll();
          } finally {
            setTimeout(() => {
              advancingRef.current = false;
            }, 3500);
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.is_playing, refreshAll]);

  const activateBrowserAudio = async () => {
    try {
      await webPlayerRef.current?.activateElement?.();
    } catch {
      // ignore if unsupported
    }
  };

  const recordPendingIntroSeek = (res: PlayResult | undefined) => {
    if (res?.uri && res.start_position_ms && res.start_position_ms >= 5000) {
      pendingIntroSeekRef.current = { uri: res.uri, position_ms: res.start_position_ms };
    } else {
      pendingIntroSeekRef.current = null;
    }
  };

  const performSmoothTransition = async (actionFn: (useBackendFade: boolean) => Promise<PlayResult>) => {
    const isBrowserDeck = Boolean(
      browserDeviceId &&
        (playback?.device_id === browserDeviceId || !playback?.device_id) &&
        webPlayerRef.current?.setVolume &&
        playback?.is_playing
    );

    if (!isBrowserDeck) {
      const res = await actionFn(Boolean(playback?.is_playing));
      if (res?.error) setErrorMsg(res.error);
      else recordPendingIntroSeek(res);
      return res;
    }

    const player = webPlayerRef.current!;
    const baseVol = Math.max(0.15, Math.min(1, (playback?.volume_percent ?? 85) / 100));
    fadingRef.current = true;
    try {
      // Smooth 10-step fade out to silence (~1.3s)
      const outSteps = 10;
      for (let i = outSteps - 1; i >= 0; i--) {
        const gain = baseVol * Math.pow(i / outSteps, 1.5);
        await player.setVolume?.(gain).catch(() => {});
        await new Promise((r) => setTimeout(r, 120));
      }

      const res = await actionFn(false);
      if (res?.error) {
        setErrorMsg(res.error);
        await player.setVolume?.(baseVol).catch(() => {});
        return res;
      }
      recordPendingIntroSeek(res);

      // Brief pause while new track buffers & seeks to intro entry, then fade smoothly back in (~1.4s)
      await new Promise((r) => setTimeout(r, 450));
      const inSteps = 10;
      for (let i = 1; i <= inSteps; i++) {
        const gain = baseVol * (i / inSteps);
        await player.setVolume?.(gain).catch(() => {});
        await new Promise((r) => setTimeout(r, 130));
      }
      return res;
    } finally {
      fadingRef.current = false;
    }
  };

  const handlePlayToggle = async () => {
    await activateBrowserAudio();
    setErrorMsg(null);
    if (playback?.is_playing) {
      const res = await api.pause();
      if (res?.error) setErrorMsg(res.error);
    } else {
      const res = await api.play();
      if (res?.error) {
        setErrorMsg(res.error);
      } else {
        recordPendingIntroSeek(res);
      }
    }
    await refreshAll();
  };

  const handleNext = async () => {
    await activateBrowserAudio();
    setErrorMsg(null);
    await performSmoothTransition((useBackendFade) => api.next(useBackendFade));
    await refreshAll();
  };

  const handlePrev = async () => {
    await activateBrowserAudio();
    setErrorMsg(null);
    await performSmoothTransition((useBackendFade) => api.previous(useBackendFade));
    await refreshAll();
  };

  const handlePlayTrack = async (trackId: number) => {
    await activateBrowserAudio();
    setErrorMsg(null);
    await performSmoothTransition((useBackendFade) => api.play(trackId, useBackendFade));
    await refreshAll();
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await api.loadDemoPlaylist();
      await refreshAll();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to load demo playlist");
    } finally {
      setBusy(false);
    }
  };

  const handleConnectSpotify = async () => {
    try {
      const { authorize_url } = await api.getSpotifyLoginUrl();
      window.location.href = authorize_url;
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Spotify not configured in backend .env");
    }
  };

  const handleOpenSpotifyImport = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const list = await api.listRemoteSpotifyPlaylists();
      setRemotePlaylists(list);
      setShowSpotifyImport(true);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not load Spotify playlists");
    } finally {
      setBusy(false);
    }
  };

  const handleImportSpotify = async (spotifyId: string) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice("Importing tracks and analyzing moods with AI...");
    try {
      await api.importSpotifyPlaylist(spotifyId);
      setShowSpotifyImport(false);
      setStatusNotice(null);
      await refreshAll();
    } catch (e) {
      setStatusNotice(null);
      setErrorMsg(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const handleReanalyze = async () => {
    if (!session?.active_playlist_id) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice("Analyzing playlist tracks with Gemini AI...");
    try {
      const res = await api.reanalyzePlaylist(session.active_playlist_id);
      setStatusNotice(`Analyzed ${res.updated} tracks (${res.llm_analyzed} via AI).`);
      await refreshAll();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Re-analysis failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePresetClick = async (preset: string) => {
    const updated = await api.updateMood({ mood_preset: preset });
    setSession(updated);
    const [q, pb] = await Promise.all([api.getQueue(), api.getPlaybackState()]);
    setQueue(q);
    setPlayback(pb);
    if (pb.planned_transition_ms) {
      const sec = Math.max(1, Math.round((pb.planned_transition_ms - pb.progress_ms) / 1000));
      setStatusNotice(`Queue adapted for ${preset}. DJ will smoothly mix into the next song in ~${sec}s.`);
    } else {
      setStatusNotice(`Queue adapted for ${preset}.`);
    }
  };

  const handleSliderUpdate = async (patch: Partial<DJSession>) => {
    const updated = await api.updateMood(patch);
    setSession(updated);
    const [q, pb] = await Promise.all([api.getQueue(), api.getPlaybackState()]);
    setQueue(q);
    setPlayback(pb);
  };

  const handleCommandSubmit = async (cmd?: string) => {
    const text = (cmd ?? commandInput).trim();
    if (!text) return;
    setBusy(true);
    try {
      const updated = await api.sendCommand(text);
      setSession(updated);
      const [q, pb] = await Promise.all([api.getQueue(), api.getPlaybackState()]);
      setQueue(q);
      setPlayback(pb);
      if (pb.planned_transition_ms) {
        const sec = Math.max(1, Math.round((pb.planned_transition_ms - pb.progress_ms) / 1000));
        setStatusNotice(`Switched to ${updated.mood_preset}. DJ will mix out in ~${sec}s.`);
      } else {
        setStatusNotice(`Switched to ${updated.mood_preset}.`);
      }
      if (!cmd) setCommandInput("");
    } finally {
      setBusy(false);
    }
  };

  const handleMoveQueue = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= queue.length) return;
    const copy = [...queue];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setQueue(await api.reorderQueue(copy.map((i) => i.id)));
  };

  const currentTrack = playback?.current_track;
  const activePlaylist = playlists.find((p) => p.id === session?.active_playlist_id);
  const progressPct =
    playback && playback.duration_ms > 0
      ? Math.min(100, (playback.progress_ms / playback.duration_ms) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
              <Disc3 className={`h-5 w-5 text-white ${playback?.is_playing ? "animate-spin" : ""}`} style={{ animationDuration: "4s" }} />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight flex items-center gap-2">
                Mehfil
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  v1.0 • Event DJ
                </span>
              </h1>
              {/* Playlist Switcher */}
              <div className="flex items-center gap-2 mt-0.5">
                {playlists.length > 0 ? (
                  <select
                    value={session?.active_playlist_id ?? ""}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id) api.selectPlaylist(id).then(refreshAll);
                    }}
                    className="bg-zinc-900 border border-zinc-800 rounded-md px-2 py-0.5 text-xs text-zinc-300 focus:outline-none"
                  >
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.track_count} tracks)
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-zinc-400">No playlist selected</p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Playback Mode & Device Badge */}
            {playback && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
                  playback.is_simulated
                    ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    : "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                {playback.is_simulated
                  ? "SIMULATED (DEMO)"
                  : browserDeviceId
                  ? "BROWSER AUDIO READY"
                  : playback.device_name || "SPOTIFY CONNECT"}
              </span>
            )}

            {/* Spotify Device Picker */}
            {caps?.spotify_connected && (
              <div className="inline-flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1 text-xs">
                <Laptop className="h-3.5 w-3.5 text-emerald-400" />
                <select
                  value={playback?.device_id || browserDeviceId || ""}
                  onChange={(e) => {
                    const devId = e.target.value;
                    const dev = devices.find((d) => d.id === devId);
                    if (devId) {
                      api.selectDevice(devId, dev?.name || "Selected Device", true).then(refreshAll);
                    }
                  }}
                  className="bg-transparent text-zinc-200 focus:outline-none max-w-[160px]"
                >
                  {browserDeviceId && !devices.some((d) => d.id === browserDeviceId) && (
                    <option value={browserDeviceId}>Mehfil Console (Browser)</option>
                  )}
                  {devices.length === 0 && !browserDeviceId && (
                    <option value="">No Spotify Device Active</option>
                  )}
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.type})
                    </option>
                  ))}
                </select>
                <button
                  onClick={refreshDevices}
                  title="Refresh Spotify devices"
                  className="text-zinc-400 hover:text-white ml-1"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
            )}

            {session && (
              <button
                onClick={() => handleSliderUpdate({ ai_enabled: !session.ai_enabled })}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition ${
                  session.ai_enabled
                    ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                    : "bg-zinc-900 text-zinc-400 border-zinc-800"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Mehfil AI: {session.ai_enabled ? "ON" : "OFF"}
              </button>
            )}

            <button
              onClick={() => setShowLibrary(true)}
              disabled={!activePlaylist}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 transition"
            >
              <Library className="h-3.5 w-3.5" />
              Library
            </button>

            <button
              onClick={handleLoadDemo}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 transition disabled:opacity-50"
            >
              <Music2 className="h-3.5 w-3.5" />
              Demo
            </button>

            {caps?.spotify_connected ? (
              <>
                <button
                  onClick={handleOpenSpotifyImport}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition"
                >
                  Import Spotify
                </button>
                <button
                  onClick={handleConnectSpotify}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
                  title="Reconnect Spotify (if playback permissions changed)"
                >
                  Reconnect
                </button>
              </>
            ) : (
              <button
                onClick={handleConnectSpotify}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition"
              >
                Connect Spotify
              </button>
            )}
          </div>
        </div>
      </header>

      {(errorMsg || sdkError || statusNotice) && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-4 space-y-2">
          {(errorMsg || sdkError) && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-200 flex items-center justify-between gap-3">
              <span>{sdkError || errorMsg}</span>
              <div className="flex items-center gap-2 shrink-0">
                {sdkError && (
                  <button
                    onClick={handleConnectSpotify}
                    className="text-xs px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-white"
                  >
                    Reconnect Spotify
                  </button>
                )}
                <button
                  onClick={() => {
                    setErrorMsg(null);
                    setSdkError(null);
                  }}
                  className="text-rose-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          {statusNotice && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-between">
              <span>{statusNotice}</span>
              <button onClick={() => setStatusNotice(null)} className="text-amber-300 hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Left Column: Now Playing + Mood Controls */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Now Playing Deck */}
          <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-5 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
              <div className="h-36 w-36 sm:h-40 sm:w-40 shrink-0 rounded-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-zinc-700/60 overflow-hidden flex items-center justify-center shadow-2xl">
                {currentTrack?.album_art_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={currentTrack.album_art_url} alt={currentTrack.name} className="h-full w-full object-cover" />
                ) : (
                  <Disc3 className={`h-16 w-16 text-amber-400/70 ${playback?.is_playing ? "animate-spin" : ""}`} style={{ animationDuration: "6s" }} />
                )}
              </div>

              <div className="flex-1 w-full text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-amber-400">
                    Now Playing
                  </span>
                  {currentTrack?.analysis && (
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700"
                      title={currentTrack.analysis.analysis_notes}
                    >
                      {currentTrack.analysis.era} • Energy {currentTrack.analysis.energy}/10 (
                      {currentTrack.analysis.analysis_source === "estimated_llm" ? "AI Est." : "Est."})
                    </span>
                  )}
                </div>

                <h2 className="text-2xl font-bold tracking-tight text-white">
                  {currentTrack ? currentTrack.name : "Ready to Start the Party"}
                </h2>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {currentTrack
                    ? `${currentTrack.artists.join(", ")} — ${currentTrack.album_name}`
                    : "Select your playlist and press Play."}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  {playback?.intro_skip_reason && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-1 rounded-lg">
                      <Sparkles className="h-3.5 w-3.5" />
                      {playback.intro_skip_reason}
                    </p>
                  )}
                  {currentTrack?.analysis?.vocal_entry_ms &&
                    currentTrack.analysis.vocal_entry_ms >= 8000 &&
                    (playback?.progress_ms ?? 0) < currentTrack.analysis.vocal_entry_ms - 2000 && (
                      <button
                        onClick={() => {
                          const entry = currentTrack.analysis!.vocal_entry_ms!;
                          webPlayerRef.current?.seek?.(entry).catch(() => {});
                          api.seek(entry).then(refreshAll);
                        }}
                        className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-amber-300 transition"
                      >
                        Jump to Vocals ({formatMs(currentTrack.analysis.vocal_entry_ms)})
                      </button>
                    )}
                </div>

                {playback?.planned_transition_ms && playback.is_playing && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-200">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      {playback.transition_reason || "DJ Transition"} in{" "}
                      <span className="font-mono font-bold">
                        {Math.max(0, Math.ceil((playback.planned_transition_ms - playback.progress_ms) / 1000))}s
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={async () => {
                          await activateBrowserAudio();
                          await performSmoothTransition((useBackendFade) => api.next(useBackendFade));
                          await refreshAll();
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold"
                      >
                        Mix Now
                      </button>
                      <button
                        onClick={async () => {
                          await api.cancelTransition();
                          await refreshAll();
                        }}
                        className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                      >
                        Let Finish
                      </button>
                    </div>
                  </div>
                )}

                {/* Progress Bar */}
                <div className="mt-4">
                  <div
                    className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden cursor-pointer"
                    onClick={(e) => {
                      if (!playback || !playback.duration_ms) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      const targetMs = Math.floor(ratio * playback.duration_ms);
                      webPlayerRef.current?.seek?.(targetMs).catch(() => {});
                      api.seek(targetMs).then(refreshAll);
                    }}
                  >
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-rose-500 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-zinc-500 mt-1.5 font-mono">
                    <span>{formatMs(playback?.progress_ms || 0)}</span>
                    <span>{formatMs(playback?.duration_ms || 0)}</span>
                  </div>
                </div>

                {/* Large Playback Controls */}
                <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handlePrev}
                      className="h-12 w-12 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center transition"
                      aria-label="Previous"
                    >
                      <SkipBack className="h-5 w-5" />
                    </button>

                    <button
                      onClick={handlePlayToggle}
                      className="h-14 w-14 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center shadow-lg shadow-amber-500/25 transition"
                      aria-label={playback?.is_playing ? "Pause" : "Play"}
                    >
                      {playback?.is_playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
                    </button>

                    <button
                      onClick={handleNext}
                      className="h-12 w-12 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center transition"
                      aria-label="Next"
                    >
                      <SkipForward className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Volume */}
                  <div className="flex items-center gap-2 text-zinc-400">
                    <Volume2 className="h-4 w-4" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={playback?.volume_percent ?? 80}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setPlayback((p) => (p ? { ...p, volume_percent: v } : p));
                        api.setVolume(v);
                      }}
                      className="w-24 accent-amber-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Mood Transition Command */}
          <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-5">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 block mb-2">
              Tell Mehfil what the room needs
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCommandSubmit();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder='e.g. "Get people on the dance floor, don’t go crazy yet"'
                className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
              />
              <button
                type="submit"
                disabled={busy || !commandInput.trim()}
                className="px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-medium text-sm flex items-center gap-1.5 disabled:opacity-40 transition"
              >
                <Send className="h-4 w-4" />
                Apply
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {QUICK_COMMANDS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleCommandSubmit(q)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition"
                >
                  “{q}”
                </button>
              ))}
            </div>
          </section>

          {/* Mood Presets + Optional Fine-Tuning */}
          <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Event Mood Presets
              </h3>
              <button
                onClick={() => setShowSliders((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white px-2.5 py-1 rounded-lg bg-zinc-800/80"
              >
                <Sliders className="h-3.5 w-3.5" />
                {showSliders ? "Hide Fine-Tuning" : "Fine-Tune & Intro Rules"}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {MOOD_PRESETS.map((preset) => {
                const active = session?.mood_preset === preset;
                return (
                  <button
                    key={preset}
                    onClick={() => handlePresetClick(preset)}
                    className={`px-3 py-3 rounded-xl text-sm font-medium text-left border transition ${
                      active
                        ? "bg-amber-500/20 border-amber-500/60 text-amber-200 shadow-inner"
                        : "bg-zinc-950/70 border-zinc-800/90 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>

            {showSliders && session && (
              <div className="mt-5 pt-5 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                {[
                  { label: "Energy", key: "target_energy" as const, val: session.target_energy },
                  { label: "Danceability", key: "target_danceability" as const, val: session.target_danceability },
                  { label: "Nostalgia", key: "target_nostalgia" as const, val: session.target_nostalgia },
                  { label: "Romantic Intensity", key: "target_romantic" as const, val: session.target_romantic },
                ].map((s) => (
                  <div key={s.key}>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>{s.label}</span>
                      <span className="font-mono text-zinc-200">{s.val}/10</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={s.val}
                      onChange={(e) => handleSliderUpdate({ [s.key]: Number(e.target.value) })}
                      className="w-full accent-amber-500"
                    />
                  </div>
                ))}

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Energy Trajectory</label>
                  <div className="flex gap-1.5">
                    {(["cool_down", "hold", "ramp_up"] as const).map((dir) => (
                      <button
                        key={dir}
                        onClick={() => handleSliderUpdate({ energy_direction: dir })}
                        className={`flex-1 py-1.5 rounded-lg text-xs border ${
                          session.energy_direction === dir
                            ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400"
                        }`}
                      >
                        {dir === "cool_down" ? "Cool Down" : dir === "hold" ? "Hold" : "Ramp Up"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Skip Long Intros</label>
                  <div className="flex gap-1.5">
                    {(["auto", "on", "off"] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => handleSliderUpdate({ skip_long_intros: mode })}
                        className={`flex-1 py-1.5 rounded-lg text-xs border uppercase ${
                          session.skip_long_intros === mode
                            ? "bg-indigo-500/20 border-indigo-500/50 text-indigo-200"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400"
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="sm:col-span-2 flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={session.preserve_iconic_intros}
                    onChange={(e) => handleSliderUpdate({ preserve_iconic_intros: e.target.checked })}
                    className="accent-amber-500"
                  />
                  Preserve iconic intros (e.g. Lag Ja Gale, Pehla Nasha, Chaiyya Chaiyya)
                </label>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Atmosphere + Up Next Queue */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {session && (
            <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Current Atmosphere
                </h3>
                <span className="text-xs font-medium text-amber-300">{session.mood_preset}</span>
              </div>
              <p className="text-sm text-zinc-200 mb-4">{session.musical_direction_note}</p>

              <div className="space-y-2">
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Target Energy</span>
                  <span className="font-mono text-zinc-200">{session.target_energy} / 10</span>
                </div>
                <div className="grid grid-cols-10 gap-1">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`h-2 rounded-sm transition-all ${
                        idx < session.target_energy
                          ? idx >= 7
                            ? "bg-rose-500"
                            : idx >= 4
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                          : "bg-zinc-800"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Up Next Queue */}
          <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-5 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Up Next ({queue.length})
                </h3>
                <p className="text-[11px] text-zinc-500">AI-sequenced for smooth transitions</p>
              </div>
              <button
                onClick={() => api.rebuildQueue().then(setQueue)}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            {queue.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-zinc-500 text-sm">
                <Music2 className="h-8 w-8 mb-2 opacity-40" />
                Load a playlist to generate the AI DJ queue.
              </div>
            ) : (
              <div className="space-y-3">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className={`rounded-xl p-3.5 border transition ${
                      item.locked
                        ? "bg-amber-500/10 border-amber-500/40"
                        : "bg-zinc-950/70 border-zinc-800/80 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-zinc-500">#{idx + 1}</span>
                          <h4 className="font-medium text-sm text-white truncate">{item.track.name}</h4>
                        </div>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {item.track.artists.join(", ")} • {formatMs(item.track.duration_ms)}
                          {item.track.analysis && ` • E:${item.track.analysis.energy}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handlePlayTrack(item.track_id)}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-amber-400"
                          title="Play now"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => api.toggleLock(item.id).then(() => api.getQueue().then(setQueue))}
                          className={`p-1.5 rounded-lg hover:bg-zinc-800 ${
                            item.locked ? "text-amber-400" : "text-zinc-400"
                          }`}
                          title={item.locked ? "Unlock song" : "Lock song in queue"}
                        >
                          {item.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={() => handleMoveQueue(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 disabled:opacity-25"
                          title="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleMoveQueue(idx, 1)}
                          disabled={idx === queue.length - 1}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 disabled:opacity-25"
                          title="Move down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => api.removeQueueItem(item.id).then(() => api.getQueue().then(setQueue))}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-rose-400"
                          title="Remove from queue"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.reason && (
                      <p className="mt-2 text-xs text-indigo-200/80 bg-indigo-500/10 border border-indigo-500/20 rounded-lg px-2.5 py-1.5">
                        {item.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-start gap-2 text-[11px] text-zinc-500">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Track energy/mood profiles are marked <strong className="text-zinc-400">Estimated</strong> (Spotify deprecated audio-features in Nov 2024; BPM is omitted when unverified).
              </span>
            </div>
          </section>
        </div>
      </main>

      {/* Playlist Library Modal */}
      {showLibrary && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-3xl w-full max-h-[80vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">{activePlaylist?.name || "Playlist Library"}</h3>
                <p className="text-xs text-zinc-400">
                  {tracks.length} tracks • Attributes marked Estimated (BPM omitted when unverified)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {caps?.llm_configured && activePlaylist?.source === "spotify" && (
                  <button
                    onClick={handleReanalyze}
                    disabled={busy}
                    className="text-xs px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 disabled:opacity-50"
                  >
                    Re-analyze with AI
                  </button>
                )}
                <button onClick={() => setShowLibrary(false)} className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-4 space-y-2">
              {tracks.map((tr) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/70"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{tr.name}</p>
                    <p className="text-xs text-zinc-400 truncate">
                      {tr.artists.join(", ")} • {tr.album_name} ({tr.release_year || "—"})
                    </p>
                    {tr.analysis && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {tr.analysis.analysis_source === "estimated_llm" ? "AI Est." : "Est."} Energy {tr.analysis.energy}/10
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {tr.analysis.era} • {tr.analysis.mood}
                        </span>
                        {tr.analysis.vocal_entry_ms && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            Intro ~{Math.round(tr.analysis.vocal_entry_ms / 1000)}s
                          </span>
                        )}
                        {tr.analysis.iconic_intro && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            Iconic Intro
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      handlePlayTrack(tr.id);
                      setShowLibrary(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-medium shrink-0"
                  >
                    Play
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Spotify Remote Playlist Import Modal */}
      {showSpotifyImport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full max-h-[75vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="font-semibold text-white">Select Spotify Playlist to Import</h3>
              <button onClick={() => setShowSpotifyImport(false)} className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 space-y-2">
              {remotePlaylists.map((rp) => (
                <button
                  key={rp.spotify_id}
                  onClick={() => handleImportSpotify(rp.spotify_id)}
                  disabled={busy}
                  className="w-full text-left p-3 rounded-xl bg-zinc-950/70 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-between disabled:opacity-50"
                >
                  <span className="text-sm font-medium text-white">{rp.name}</span>
                  <span className="text-xs text-zinc-400">{rp.track_count} tracks</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
