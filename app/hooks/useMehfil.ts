"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

export type TabKey = "home" | "library" | "search";
export type SheetKey = "mood" | "upnext" | "why" | "speaker" | "settings" | null;
export type MoodMode = "start" | "change";

export interface DJToastItem {
  id: string;
  title: string;
  subtitle: string;
  track?: Track;
  queueItem?: QueueItem;
  reasons?: string[];
  onUndo?: () => Promise<void> | void;
}

export interface DJLogEntry {
  id: string;
  title: string;
  detail?: string;
  time: string;
}

export interface RemotePlaylistItem {
  spotify_id: string;
  name: string;
  track_count: number;
  image_url?: string | null;
}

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

export const MOOD_LIST = [
  { id: "Romantic", label: "Romantic" },
  { id: "Nostalgic", label: "Nostalgic" },
  { id: "Calm & Elegant", label: "Calm & Elegant" },
  { id: "Family Gathering", label: "Family" },
  { id: "Socializing", label: "Socializing" },
  { id: "Celebration", label: "Celebration" },
  { id: "Dance Floor Warm-up", label: "Warm-up" },
  { id: "High-Energy Party", label: "High-Energy" },
  { id: "Emotional Moments", label: "Emotional" },
] as const;

export type DeviceFormFactor = "ios_phone" | "ios_tablet" | "android" | "desktop";

export function detectDeviceFormFactor(): DeviceFormFactor {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/iPhone|iPod/i.test(ua)) return "ios_phone";
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    return "ios_tablet";
  }
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function matchesThisMobileDevice(device: SpotifyDevice, formFactor: DeviceFormFactor): boolean {
  const t = (device.type || "").toLowerCase();
  if (formFactor === "ios_phone" || formFactor === "android") return t === "smartphone";
  if (formFactor === "ios_tablet") return t === "tablet";
  return false;
}

export function formatDeviceLabel(device: SpotifyDevice, formFactor: DeviceFormFactor): string {
  const t = (device.type || "").toLowerCase();
  if (t === "smartphone" && (formFactor === "ios_phone" || formFactor === "android")) {
    return formFactor === "ios_phone" ? "This iPhone" : "This Phone";
  }
  if (t === "tablet" && formFactor === "ios_tablet") {
    return "This iPad";
  }
  return device.name;
}

export function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatRemaining(progressMs: number, durationMs: number): string {
  const rem = Math.max(0, durationMs - progressMs);
  return `−${formatTime(rem)}`;
}

function nowTimeLabel(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "Now";
  }
}

function cleanHumanReasons(
  track: Track | undefined,
  rawReason: string | undefined,
  introSkipReason?: string | null,
  transitionReason?: string | null,
  moodPreset?: string
): string[] {
  const bullets: string[] = [];
  if (rawReason) {
    // Rewrite technical backend reason ("...energy (4/10)...") into warm natural copy
    const cleaned = rawReason
      .replace(/Selected because it\s*/i, "")
      .replace(/\s*\(\d+(?:→\d+)?(?:\/10)?\)/g, "")
      .replace(/\bholds energy\b/gi, "matches the current flow")
      .replace(/\blifts energy\b/gi, "gently lifts the room's momentum")
      .replace(/\beases energy down\b/gi, "softens the pace smoothly")
      .replace(/\.$/, "")
      .trim();
    if (cleaned) {
      bullets.push(cleaned.charAt(0).toUpperCase() + cleaned.slice(1));
    }
  } else if (moodPreset) {
    bullets.push(`Chosen to match the ${moodPreset} mood`);
  }

  if (track?.analysis) {
    const era = track.analysis.era;
    const mood = track.analysis.mood;
    if (era && era !== "Classic") {
      bullets.push(`A ${era} ${mood ? mood.toLowerCase() + " " : ""}pick the whole room will recognize`);
    } else if (mood) {
      bullets.push(`${mood} vibe tailored for tonight`);
    }
    const entry = track.analysis.vocal_entry_ms;
    if (entry && entry >= 5000) {
      const startSec = Math.max(0, Math.round((entry - 2000) / 1000));
      bullets.push(`Starts at ${formatTime(startSec * 1000)}, right before the vocals enter`);
    }
  }

  if (introSkipReason && !bullets.some((b) => b.toLowerCase().includes("vocals"))) {
    bullets.push(introSkipReason);
  }
  if (transitionReason) {
    bullets.push(transitionReason);
  }

  if (bullets.length === 0) {
    bullets.push("Selected by Mehfil to keep the night flowing seamlessly");
  }
  return bullets.slice(0, 3);
}

export function useMehfil() {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistTracksMap, setPlaylistTracksMap] = useState<Record<number, Track[]>>({});
  const [remotePlaylists, setRemotePlaylists] = useState<RemotePlaylistItem[]>([]);
  const [session, setSession] = useState<DJSession | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [preferredDeviceId, setPreferredDeviceId] = useState<string | null>(null);
  const [browserDeviceId, setBrowserDeviceId] = useState<string | null>(null);

  // Shell & Sheet UI state
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [npExpanded, setNpExpanded] = useState(false);
  const [activeSheet, setActiveSheet] = useState<SheetKey>(null);
  const [moodSheetMode, setMoodSheetMode] = useState<MoodMode>("change");
  const [startingPlaylistId, setStartingPlaylistId] = useState<number | null>(null);
  const [whyTarget, setWhyTarget] = useState<{ track?: Track; queueItem?: QueueItem; reasons?: string[] } | null>(null);
  const [actionMenuTrack, setActionMenuTrack] = useState<{ track: Track; queueItem?: QueueItem } | null>(null);
  const [speakerWakeMode, setSpeakerWakeMode] = useState(false);
  const [takeoverDevice, setTakeoverDevice] = useState<SpotifyDevice | null>(null);
  const [isActiveController, setIsActiveController] = useState(true);

  // Toasts & Tonight log
  const [toastQueue, setToastQueue] = useState<DJToastItem[]>([]);
  const [djLog, setDjLog] = useState<DJLogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [sampledGlow, setSampledGlow] = useState<{ url: string; color: string } | null>(null);

  const webPlayerRef = useRef<SpotifyWebPlayer | null>(null);
  const advancingRef = useRef(false);
  const fadingRef = useRef(false);
  const pendingIntroSeekRef = useRef<{ uri: string; position_ms: number } | null>(null);
  const pendingWakeActionRef = useRef<(() => Promise<void>) | null>(null);
  const wakePollingRef = useRef(false);
  const dismissedTakeoverIdRef = useRef<string | null>(null);
  const lastIntroToastTrackIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const formFactor = useMemo(() => detectDeviceFormFactor(), []);
  const isMobileOrTablet = formFactor !== "desktop";

  const pushDJDecision = useCallback(
    (item: Omit<DJToastItem, "id">, logDetail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToastQueue((prev) => [...prev, { ...item, id }]);
      setDjLog((prev) => [
        { id, title: item.title, detail: logDetail || item.subtitle, time: nowTimeLabel() },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const dismissCurrentToast = useCallback(() => {
    setToastQueue((prev) => prev.slice(1));
  }, []);

  const pushErrorToast = useCallback((message: string) => {
    const id = `err-${Date.now()}`;
    setToastQueue((prev) => [
      ...prev,
      { id, title: "Playback note", subtitle: message },
    ]);
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      const res = await api.getDevices();
      setDevices(res.devices);
      setPreferredDeviceId(res.preferred_device_id);
      return res;
    } catch {
      return null;
    }
  }, []);

  const fetchTracksForPlaylist = useCallback(async (playlistId: number) => {
    try {
      const trs = await api.getPlaylistTracks(playlistId);
      setPlaylistTracksMap((prev) => ({ ...prev, [playlistId]: trs }));
      return trs;
    } catch {
      return [];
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
        pushErrorToast(pb.playback_error);
      }

      if (sess.active_playlist_id) {
        fetchTracksForPlaylist(sess.active_playlist_id);
      }
      // Preload first 3 playlists for mosaics on Home
      pls.slice(0, 3).forEach((p) => {
        if (p.id !== sess.active_playlist_id) {
          fetchTracksForPlaylist(p.id);
        }
      });

      if (c.spotify_connected) {
        const devRes = await refreshDevices();
        // Check one-device takeover when another Spotify device is playing
        if (pb.is_playing && pb.device_id && devRes?.devices) {
          const activeDev = devRes.devices.find((d) => d.id === pb.device_id);
          const isLocalBrowser = Boolean(
            (browserDeviceId && pb.device_id === browserDeviceId) ||
              (!isMobileOrTablet && activeDev?.name.includes("Mehfil Console"))
          );
          const isThisMobile = Boolean(
            activeDev && matchesThisMobileDevice(activeDev, formFactor)
          );
          if (
            activeDev &&
            !isLocalBrowser &&
            !isThisMobile &&
            dismissedTakeoverIdRef.current !== activeDev.id &&
            devRes.preferred_device_id !== activeDev.id
          ) {
            setTakeoverDevice(activeDev);
          }
        }
      }
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Unable to reach Mehfil server");
    }
  }, [browserDeviceId, fetchTracksForPlaylist, formFactor, isMobileOrTablet, pushErrorToast, refreshDevices]);

  useEffect(() => {
    const id = setTimeout(() => {
      void refreshAll();
    }, 0);
    return () => clearTimeout(id);
  }, [refreshAll]);

  // Load remote Spotify playlists once connected
  useEffect(() => {
    if (!caps?.spotify_connected) return;
    api.listRemoteSpotifyPlaylists().then(setRemotePlaylists).catch(() => {});
  }, [caps?.spotify_connected]);

  // Desktop-only Spotify Web Playback SDK initialization
  useEffect(() => {
    if (!caps?.spotify_connected || isMobileOrTablet || webPlayerRef.current) return;

    const initPlayer = () => {
      if (!window.Spotify || webPlayerRef.current) return;
      const player = new window.Spotify.Player({
        name: "Mehfil Console (Browser)",
        getOAuthToken: (cb) => {
          api.getSpotifyToken()
            .then((res) => cb(res.access_token))
            .catch(() => pushErrorToast("Spotify session expired. Reconnect in Settings."));
        },
        volume: 0.85,
      });

      player.addListener("ready", async ({ device_id }) => {
        const id = String(device_id || "");
        if (!id) return;
        setBrowserDeviceId(id);
        try {
          const st = await api.getPlaybackState();
          // Claim preference when idle or already targeting this browser deck; never steal active remote playback
          if (!st?.is_playing || !st?.device_id || st.device_id === id) {
            await api.selectDevice(id, "Mehfil Console (Browser)", false);
          }
        } catch {
          // ignore initial probe
        }
        await refreshDevices();
        await refreshAll();
      });

      player.addListener("not_ready", () => {
        setBrowserDeviceId(null);
      });

      player.addListener("authentication_error", () => {
        pushErrorToast("Reconnect Spotify in Settings to grant playback permissions.");
      });

      player.addListener("account_error", () => {
        pushErrorToast("Spotify Premium is required for direct browser playback.");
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
  }, [caps?.spotify_connected, isMobileOrTablet, pushErrorToast, refreshAll, refreshDevices]);

  // Dominant glow color from current album art (subtle, graceful CORS fallback)
  const currentArtUrl = playback?.current_track?.album_art_url;
  const glowColor =
    sampledGlow && currentArtUrl && sampledGlow.url === currentArtUrl
      ? sampledGlow.color
      : "#4a1e2a";

  useEffect(() => {
    if (!currentArtUrl) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0;
        let g = 0;
        let b = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
        }
        r = Math.max(24, Math.min(110, Math.round((r / count) * 0.55)));
        g = Math.max(18, Math.min(85, Math.round((g / count) * 0.48)));
        b = Math.max(24, Math.min(110, Math.round((b / count) * 0.55)));
        setSampledGlow({ url: currentArtUrl, color: `rgb(${r}, ${g}, ${b})` });
      } catch {
        // fallback stays default
      }
    };
    img.src = currentArtUrl;
    return () => {
      cancelled = true;
    };
  }, [currentArtUrl]);

  // Active Spotify device and volume capability
  const activeDevice = useMemo(() => {
    const targetId = playback?.device_id || preferredDeviceId || browserDeviceId;
    if (targetId) {
      const found = devices.find((d) => d.id === targetId);
      if (found) return found;
    }
    return devices.find((d) => d.is_active) || devices[0] || null;
  }, [browserDeviceId, devices, playback?.device_id, preferredDeviceId]);

  const activeDeviceDisplayName = useMemo(() => {
    if (playback?.is_simulated) return "This device (Demo)";
    if (activeDevice) return formatDeviceLabel(activeDevice, formFactor);
    if (browserDeviceId) return "Mehfil Console (Browser)";
    return playback?.device_name || "Spotify";
  }, [activeDevice, browserDeviceId, formFactor, playback?.device_name, playback?.is_simulated]);

  const deviceSupportsVolume = useMemo(() => {
    if (playback?.is_simulated) return true;
    if (browserDeviceId && (playback?.device_id === browserDeviceId || preferredDeviceId === browserDeviceId)) {
      return true;
    }
    if (activeDevice && typeof activeDevice.supports_volume === "boolean") {
      return activeDevice.supports_volume;
    }
    if (isMobileOrTablet) return false;
    return true;
  }, [activeDevice, browserDeviceId, isMobileOrTablet, playback?.device_id, playback?.is_simulated, preferredDeviceId]);

  // Screen Wake Lock while playing
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        if (playback?.is_playing && "wakeLock" in navigator && !wakeLockRef.current) {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
          wakeLockRef.current.addEventListener("release", () => {
            wakeLockRef.current = null;
          });
        } else if (!playback?.is_playing && wakeLockRef.current) {
          await wakeLockRef.current.release();
          wakeLockRef.current = null;
        }
      } catch {
        // Ignore if unsupported or blocked by battery saver
      }
    };
    requestWakeLock();
  }, [playback?.is_playing]);

  // Visibility change: immediately resync playback + Wake Spotify polling
  useEffect(() => {
    const onVisibilityChange = async () => {
      if (document.visibilityState !== "visible") return;
      refreshAll();
      if (playback?.is_playing && "wakeLock" in navigator && !wakeLockRef.current) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        } catch {
          // ignore
        }
      }
      if (speakerWakeMode && !wakePollingRef.current) {
        wakePollingRef.current = true;
        try {
          for (let i = 0; i < 15; i++) {
            const res = await refreshDevices();
            const list = res?.devices || [];
            const match = isMobileOrTablet
              ? list.find((d) => matchesThisMobileDevice(d, formFactor)) ||
                list.find((d) => !dismissedTakeoverIdRef.current || d.id !== dismissedTakeoverIdRef.current)
              : list[0];
            if (match) {
              const label = formatDeviceLabel(match, formFactor);
              const wantPlay = Boolean(playback?.is_playing);
              await api.selectDevice(match.id, label, true, wantPlay);
              setPreferredDeviceId(match.id);
              setIsActiveController(true);
              setSpeakerWakeMode(false);
              setActiveSheet((prev) => (prev === "speaker" ? null : prev));
              const pendingFn = pendingWakeActionRef.current;
              pendingWakeActionRef.current = null;
              if (pendingFn && !wantPlay) {
                await pendingFn();
              } else {
                await new Promise((r) => setTimeout(r, 400));
                await refreshAll();
              }
              pushDJDecision({ title: `Playing on ${label}`, subtitle: "Speaker connected" });
              break;
            }
            await new Promise((r) => setTimeout(r, 1000));
          }
        } finally {
          wakePollingRef.current = false;
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [formFactor, isMobileOrTablet, playback?.is_playing, pushDJDecision, refreshAll, refreshDevices, speakerWakeMode]);

  const activateBrowserAudio = async () => {
    try {
      await webPlayerRef.current?.activateElement?.();
    } catch {
      // ignore
    }
  };

  const recordPendingIntroSeek = useCallback(
    (res: PlayResult | undefined, track?: Track) => {
      if (res?.uri && res.start_position_ms && res.start_position_ms >= 5000) {
        pendingIntroSeekRef.current = { uri: res.uri, position_ms: res.start_position_ms };
      } else {
        pendingIntroSeekRef.current = null;
      }
      if (res?.intro_skip_reason && track && lastIntroToastTrackIdRef.current !== track.id) {
        lastIntroToastTrackIdRef.current = track.id;
        pushDJDecision(
          {
            title: "Jumped past the intro",
            subtitle: `${track.name} · starts right before vocals`,
            track,
            reasons: cleanHumanReasons(track, undefined, res.intro_skip_reason, undefined, session?.mood_preset),
          },
          `Started ${track.name} at ${formatTime(res.start_position_ms || 0)}`
        );
      }
    },
    [pushDJDecision, session?.mood_preset]
  );

  const performSmoothTransition = useCallback(
    async (actionFn: (useBackendFade: boolean) => Promise<PlayResult>, nextTrackHint?: Track) => {
      // On devices without volume support (iPhone/iPad Spotify app), skip fades and jump directly
      if (!deviceSupportsVolume) {
        const res = await actionFn(false);
        if (res?.error) pushErrorToast(res.error);
        else recordPendingIntroSeek(res, nextTrackHint);
        return res;
      }

      const isBrowserDeck = Boolean(
        browserDeviceId &&
          (playback?.device_id === browserDeviceId || !playback?.device_id) &&
          webPlayerRef.current?.setVolume &&
          playback?.is_playing
      );

      if (!isBrowserDeck) {
        const res = await actionFn(Boolean(playback?.is_playing));
        if (res?.error) pushErrorToast(res.error);
        else recordPendingIntroSeek(res, nextTrackHint);
        return res;
      }

      const player = webPlayerRef.current!;
      const baseVol = Math.max(0.15, Math.min(1, (playback?.volume_percent ?? 85) / 100));
      fadingRef.current = true;
      try {
        const outSteps = 10;
        for (let i = outSteps - 1; i >= 0; i--) {
          const gain = baseVol * Math.pow(i / outSteps, 1.5);
          await player.setVolume?.(gain).catch(() => {});
          await new Promise((r) => setTimeout(r, 120));
        }

        const res = await actionFn(false);
        if (res?.error) {
          pushErrorToast(res.error);
          await player.setVolume?.(baseVol).catch(() => {});
          return res;
        }
        recordPendingIntroSeek(res, nextTrackHint);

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
    },
    [browserDeviceId, deviceSupportsVolume, playback?.device_id, playback?.is_playing, playback?.volume_percent, pushErrorToast, recordPendingIntroSeek]
  );

  // Poll playback state every 1s & auto-advance at planned DJ transition / smart outro trim
  useEffect(() => {
    if (!playback?.is_playing) return;
    const id = setInterval(async () => {
      try {
        const pb = await api.getPlaybackState();
        setPlayback(pb);
        const targetEnd = pb.planned_transition_ms || pb.recommended_end_ms || pb.duration_ms;
        if (
          !advancingRef.current &&
          !fadingRef.current &&
          targetEnd > 5000 &&
          pb.progress_ms >= targetEnd - 2200
        ) {
          advancingRef.current = true;
          try {
            const nextHint = queue[0]?.track;
            await performSmoothTransition((useBackendFade) => api.next(useBackendFade), nextHint);
            await refreshAll();
          } finally {
            setTimeout(() => {
              advancingRef.current = false;
            }, 3500);
          }
        }
      } catch {
        // ignore transient poll
      }
    }, 1000);
    return () => clearInterval(id);
  }, [performSmoothTransition, playback?.is_playing, queue, refreshAll]);

  const ensureDeviceOrWake = async (pendingAction: () => Promise<void>, playlistSource?: string): Promise<boolean> => {
    if (playlistSource === "demo" || playback?.is_simulated) return true;
    if (!caps?.spotify_connected) return true;
    const latest = await refreshDevices();
    const list = latest?.devices || [];
    const hasDev = Boolean(
      browserDeviceId ||
        list.length > 0
    );
    if (!hasDev) {
      pendingWakeActionRef.current = pendingAction;
      setSpeakerWakeMode(true);
      setActiveSheet("speaker");
      return false;
    }
    return true;
  };

  const handlePlayToggle = async () => {
    await activateBrowserAudio();
    if (playback?.is_playing) {
      const res = await api.pause();
      if (res?.error) pushErrorToast(res.error);
      await refreshAll();
      return;
    }
    const activePl = playlists.find((p) => p.id === session?.active_playlist_id);
    const ready = await ensureDeviceOrWake(async () => {
      const res = await api.play();
      if (res?.error) pushErrorToast(res.error);
      else recordPendingIntroSeek(res, playback?.current_track || queue[0]?.track);
      await refreshAll();
    }, activePl?.source);
    if (!ready) return;

    const res = await api.play();
    if (res?.error) {
      if (res.error.toLowerCase().includes("no active spotify device")) {
        pendingWakeActionRef.current = async () => {
          await api.play();
          await refreshAll();
        };
        setSpeakerWakeMode(true);
        setActiveSheet("speaker");
      } else {
        pushErrorToast(res.error);
      }
    } else {
      recordPendingIntroSeek(res, playback?.current_track || queue[0]?.track);
    }
    await refreshAll();
  };

  const handleNext = async () => {
    await activateBrowserAudio();
    const nextHint = queue[0]?.track;
    await performSmoothTransition((useBackendFade) => api.next(useBackendFade), nextHint);
    await refreshAll();
  };

  const handlePrev = async () => {
    await activateBrowserAudio();
    await performSmoothTransition((useBackendFade) => api.previous(useBackendFade));
    await refreshAll();
  };

  const handlePlayTrack = async (track: Track) => {
    await activateBrowserAudio();
    const activePl = playlists.find((p) => p.id === track.playlist_id);
    const run = async () => {
      await performSmoothTransition((useBackendFade) => api.play(track.id, useBackendFade), track);
      await refreshAll();
    };
    const ready = await ensureDeviceOrWake(run, activePl?.source);
    if (!ready) return;
    await run();
  };

  const handleSeek = async (positionMs: number) => {
    webPlayerRef.current?.seek?.(positionMs).catch(() => {});
    await api.seek(positionMs);
    await refreshAll();
  };

  const handleVolumeChange = async (volumePercent: number) => {
    const v = Math.max(0, Math.min(100, Math.round(volumePercent)));
    setPlayback((p) => (p ? { ...p, volume_percent: v } : p));
    webPlayerRef.current?.setVolume?.(v / 100).catch(() => {});
    await api.setVolume(v);
  };

  const handleStartWithMood = async (playlistId: number, moodPreset: string) => {
    setBusy(true);
    try {
      await activateBrowserAudio();
      const pl = playlists.find((p) => p.id === playlistId);
      const executeStart = async () => {
        await api.selectPlaylist(playlistId);
        const updatedSess = await api.updateMood({ mood_preset: moodPreset });
        setSession(updatedSess);
        const res = await api.next(false);
        if (res?.error) {
          if (res.error.toLowerCase().includes("no active spotify device")) {
            pendingWakeActionRef.current = async () => {
              await api.play();
              await refreshAll();
            };
            setSpeakerWakeMode(true);
            setActiveSheet("speaker");
          } else {
            pushErrorToast(res.error);
          }
        } else {
          recordPendingIntroSeek(res);
          setActiveSheet(null);
          setActiveTab("home");
          setNpExpanded(true);
          pushDJDecision(
            {
              title: `Starting with ${moodPreset}`,
              subtitle: `Curated from ${pl?.name || "tonight's playlist"}`,
            },
            `Started ${pl?.name || "playlist"} in ${moodPreset}`
          );
        }
        await refreshAll();
      };

      const ready = await ensureDeviceOrWake(executeStart, pl?.source);
      if (!ready) return;
      await executeStart();
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMood = async (preset: string) => {
    const prevPreset = session?.mood_preset;
    const updated = await api.updateMood({ mood_preset: preset });
    setSession(updated);
    const [q, pb] = await Promise.all([api.getQueue(), api.getPlaybackState()]);
    setQueue(q);
    setPlayback(pb);
    const nextItem = q[0];
    pushDJDecision(
      {
        title: `Shifting to ${preset}`,
        subtitle: pb.planned_transition_ms
          ? "Mixing smoothly in 15s · tap for why"
          : "Up Next updated for this mood · tap for why",
        track: nextItem?.track,
        queueItem: nextItem,
        reasons: cleanHumanReasons(nextItem?.track, nextItem?.reason, undefined, pb.transition_reason, preset),
        onUndo: prevPreset
          ? async () => {
              await api.updateMood({ mood_preset: prevPreset });
              await refreshAll();
            }
          : undefined,
      },
      `Changed mood to ${preset}`
    );
  };

  const handleSendCommand = async (command: string) => {
    const text = command.trim();
    if (!text) return;
    const prevPreset = session?.mood_preset;
    setBusy(true);
    try {
      const updated = await api.sendCommand(text);
      setSession(updated);
      const [q, pb] = await Promise.all([api.getQueue(), api.getPlaybackState()]);
      setQueue(q);
      setPlayback(pb);
      const nextItem = q[0];
      pushDJDecision(
        {
          title: updated.musical_direction_note || `Switched to ${updated.mood_preset}`,
          subtitle: pb.planned_transition_ms
            ? "Mixing smoothly in 15s · tap for why"
            : "Up Next adapted · tap for why",
          track: nextItem?.track,
          queueItem: nextItem,
          reasons: cleanHumanReasons(nextItem?.track, nextItem?.reason, undefined, pb.transition_reason, updated.mood_preset),
          onUndo: prevPreset
            ? async () => {
                await api.updateMood({ mood_preset: prevPreset });
                await refreshAll();
              }
            : undefined,
        },
        `Command: "${text}"`
      );
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Could not update mood");
    } finally {
      setBusy(false);
    }
  };

  const handleMixNow = async () => {
    await activateBrowserAudio();
    const nextHint = queue[0]?.track;
    await performSmoothTransition((useBackendFade) => api.next(useBackendFade), nextHint);
    await refreshAll();
  };

  const handleLetFinish = async () => {
    await api.cancelTransition();
    await refreshAll();
  };

  const handleReorderQueue = async (newQueue: QueueItem[]) => {
    // Keep locked items pinned where they are
    setQueue(newQueue);
    try {
      const updated = await api.reorderQueue(newQueue.map((i) => i.id));
      setQueue(updated);
    } catch {
      await refreshAll();
    }
  };

  const handlePlayNextQueueItem = async (item: QueueItem) => {
    const others = queue.filter((q) => q.id !== item.id);
    const reordered = [item, ...others];
    await handleReorderQueue(reordered);
    pushDJDecision(
      {
        title: `Moved ${item.track.name} to play next`,
        subtitle: "Locked at top of Up Next",
        track: item.track,
        queueItem: item,
      },
      `Moved ${item.track.name} to play next`
    );
  };

  const handleRemoveQueueItem = async (item: QueueItem) => {
    const prevOrder = queue.map((i) => i.id);
    setQueue((q) => q.filter((i) => i.id !== item.id));
    await api.removeQueueItem(item.id);
    const updated = await api.getQueue();
    setQueue(updated);
    pushDJDecision(
      {
        title: `Removed ${item.track.name}`,
        subtitle: "Updated Up Next",
        onUndo: async () => {
          await api.rebuildQueue();
          await api.reorderQueue(prevOrder);
          await refreshAll();
        },
      },
      `Removed ${item.track.name} from Up Next`
    );
  };

  const handleToggleLock = async (item: QueueItem) => {
    const updated = await api.toggleLock(item.id);
    setQueue(await api.getQueue());
    pushDJDecision(
      {
        title: updated.locked ? `Locked ${item.track.name}` : `Unlocked ${item.track.name}`,
        subtitle: updated.locked ? "Will stay in place on mood shifts" : "Mehfil can adjust this slot",
        track: item.track,
        queueItem: updated,
      },
      `${updated.locked ? "Locked" : "Unlocked"} ${item.track.name}`
    );
  };

  const handleSwapWhyTrack = async () => {
    if (whyTarget?.queueItem) {
      await handleRemoveQueueItem(whyTarget.queueItem);
      setActiveSheet(null);
    } else {
      await handleNext();
      setActiveSheet(null);
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    try {
      const pl = await api.loadDemoPlaylist();
      await refreshAll();
      pushDJDecision({ title: "Demo playlist ready", subtitle: `${pl.name} · ${pl.track_count} songs` });
      return pl;
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Failed to load Demo playlist");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleConnectSpotify = async () => {
    try {
      const { authorize_url } = await api.getSpotifyLoginUrl();
      window.location.href = authorize_url;
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Spotify credentials missing");
    }
  };

  const handleLogoutSpotify = async () => {
    await api.logoutSpotify();
    webPlayerRef.current?.disconnect();
    webPlayerRef.current = null;
    setBrowserDeviceId(null);
    await refreshAll();
  };

  const handleImportSpotify = async (spotifyId: string, name?: string) => {
    setBusy(true);
    try {
      const pl = await api.importSpotifyPlaylist(spotifyId);
      await refreshAll();
      pushDJDecision({ title: `Imported ${name || pl.name}`, subtitle: `${pl.track_count} songs ready` });
      return pl;
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Import failed");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshPlaylists = async () => {
    setBusy(true);
    try {
      let syncedCount = 0;
      if (caps?.spotify_connected) {
        const res = await api.refreshAllPlaylists();
        syncedCount = res.synced_count;
        setRemotePlaylists(res.remote_playlists || []);
        await Promise.all((res.playlists || []).map((pl) => fetchTracksForPlaylist(pl.id)));
      }
      await refreshAll();
      pushDJDecision({
        title: "Playlists refreshed",
        subtitle: caps?.spotify_connected
          ? syncedCount > 0
            ? `Synced ${syncedCount} Spotify ${syncedCount === 1 ? "playlist" : "playlists"}`
            : "Spotify playlists updated"
          : "Library refreshed",
      });
    } catch (e) {
      pushErrorToast(e instanceof Error ? e.message : "Unable to refresh playlists");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectDevice = async (device: SpotifyDevice) => {
    const label = formatDeviceLabel(device, formFactor);
    const wantPlay = Boolean(playback?.is_playing);
    if (!isMobileOrTablet) {
      await activateBrowserAudio();
    }
    if (playback?.device_id && playback.device_id !== device.id) {
      dismissedTakeoverIdRef.current = playback.device_id;
    }
    const res = await api.selectDevice(device.id, label, true, wantPlay);
    if (res?.error) {
      pushErrorToast(res.error);
      return;
    }
    setPreferredDeviceId(device.id);
    setTakeoverDevice(null);
    setIsActiveController(true);
    setSpeakerWakeMode(false);
    setActiveSheet(null);
    await new Promise((r) => setTimeout(r, wantPlay ? 350 : 0));
    await refreshAll();
    pushDJDecision({ title: `Playing on ${label}`, subtitle: "Speaker updated" });
  };

  const handleTakeOverParty = async () => {
    setBusy(true);
    try {
      const sourceDevId = takeoverDevice?.id || playback?.device_id || null;
      const devRes = await refreshDevices();
      const freshDevices = devRes?.devices || devices;
      const wantPlay = Boolean(playback?.is_playing);

      const localMobileDev = freshDevices.find(
        (d) => (!sourceDevId || d.id !== sourceDevId) && matchesThisMobileDevice(d, formFactor)
      );
      const localDesktopDev = !isMobileOrTablet
        ? freshDevices.find((d) => d.id === browserDeviceId) ||
          freshDevices.find((d) => d.id !== sourceDevId && d.name.includes("Mehfil Console"))
        : undefined;

      const targetId = isMobileOrTablet
        ? localMobileDev?.id
        : browserDeviceId || localDesktopDev?.id;
      const targetName = !isMobileOrTablet
        ? "Mehfil Console (Browser)"
        : localMobileDev
        ? formatDeviceLabel(localMobileDev, formFactor)
        : formFactor === "ios_phone"
        ? "This iPhone"
        : formFactor === "ios_tablet"
        ? "This iPad"
        : "This Phone";

      if (sourceDevId) {
        dismissedTakeoverIdRef.current = sourceDevId;
      }
      setTakeoverDevice(null);

      if (!targetId) {
        if (isMobileOrTablet) {
          pendingWakeActionRef.current = async () => {
            if (wantPlay) {
              await api.play();
            }
            await refreshAll();
          };
          setSpeakerWakeMode(true);
          setActiveSheet("speaker");
          pushDJDecision({
            title: "Wake Spotify on this device",
            subtitle: "Tap Wake Spotify once to move playback here",
          });
          return;
        }
        setActiveSheet("speaker");
        pushErrorToast("Open Spotify or pick a speaker from the list.");
        return;
      }

      if (!isMobileOrTablet) {
        await activateBrowserAudio();
      }

      const sel = await api.selectDevice(targetId, targetName, true, wantPlay);
      if (sel?.error) {
        if (isMobileOrTablet) {
          pendingWakeActionRef.current = async () => {
            await api.play();
            await refreshAll();
          };
          setSpeakerWakeMode(true);
          setActiveSheet("speaker");
          return;
        }
        pushErrorToast(sel.error);
        return;
      }

      setPreferredDeviceId(targetId);
      setIsActiveController(true);

      await new Promise((r) => setTimeout(r, 450));
      await refreshAll();
      pushDJDecision({ title: `Playing on ${targetName}`, subtitle: "Took over host control" });
    } finally {
      setBusy(false);
    }
  };

  const handleJustWatch = () => {
    if (takeoverDevice) {
      dismissedTakeoverIdRef.current = takeoverDevice.id;
    }
    setTakeoverDevice(null);
    setIsActiveController(false);
  };

  const openWhyFor = (target: { track?: Track; queueItem?: QueueItem }) => {
    const t = target.queueItem?.track || target.track;
    const reasons = cleanHumanReasons(
      t,
      target.queueItem?.reason,
      t?.id === playback?.current_track?.id ? playback?.intro_skip_reason : null,
      t?.id === playback?.current_track?.id ? playback?.transition_reason : null,
      session?.mood_preset
    );
    setWhyTarget({ track: t, queueItem: target.queueItem, reasons });
    setActiveSheet("why");
  };

  const openWhyFromToast = (toast: DJToastItem) => {
    const t = toast.queueItem?.track || toast.track || queue[0]?.track || playback?.current_track || undefined;
    const q = toast.queueItem || queue[0];
    setWhyTarget({
      track: t,
      queueItem: q,
      reasons: toast.reasons || cleanHumanReasons(t, q?.reason, playback?.intro_skip_reason, playback?.transition_reason, session?.mood_preset),
    });
    dismissCurrentToast();
    setActiveSheet("why");
  };

  const handleRefreshQueue = async () => {
    const q = await api.rebuildQueue();
    setQueue(q);
  };

  const handleUpdateSettings = async (patch: Partial<DJSession>) => {
    const updated = await api.updateMood(patch);
    setSession(updated);
    setQueue(await api.getQueue());
  };

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === session?.active_playlist_id) || playlists[0] || null,
    [playlists, session?.active_playlist_id]
  );

  const startingPlaylist = useMemo(
    () => playlists.find((p) => p.id === startingPlaylistId) || activePlaylist,
    [activePlaylist, playlists, startingPlaylistId]
  );

  return {
    caps,
    playlists,
    playlistTracksMap,
    remotePlaylists,
    session,
    queue,
    playback,
    devices,
    browserDeviceId,
    activePlaylist,
    startingPlaylist,
    activeDeviceDisplayName,
    deviceSupportsVolume,
    formFactor,
    isMobileOrTablet,
    activeTab,
    setActiveTab,
    npExpanded,
    setNpExpanded,
    activeSheet,
    setActiveSheet,
    moodSheetMode,
    setMoodSheetMode,
    startingPlaylistId,
    setStartingPlaylistId,
    whyTarget,
    actionMenuTrack,
    setActionMenuTrack,
    speakerWakeMode,
    setSpeakerWakeMode,
    takeoverDevice,
    isActiveController,
    toastQueue,
    djLog,
    busy,
    glowColor,
    refreshAll,
    refreshDevices,
    fetchTracksForPlaylist,
    handlePlayToggle,
    handleNext,
    handlePrev,
    handlePlayTrack,
    handleSeek,
    handleVolumeChange,
    handleStartWithMood,
    handleChangeMood,
    handleSendCommand,
    handleMixNow,
    handleLetFinish,
    handleReorderQueue,
    handlePlayNextQueueItem,
    handleRemoveQueueItem,
    handleToggleLock,
    handleSwapWhyTrack,
    handleLoadDemo,
    handleConnectSpotify,
    handleLogoutSpotify,
    handleImportSpotify,
    handleRefreshPlaylists,
    handleSelectDevice,
    handleTakeOverParty,
    handleJustWatch,
    openWhyFor,
    openWhyFromToast,
    dismissCurrentToast,
    handleRefreshQueue,
    handleUpdateSettings,
    pushDJDecision,
  };
}

export type MehfilController = ReturnType<typeof useMehfil>;
