const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "/api";

export interface TrackAnalysis {
  analysis_source: string;
  genre: string;
  era: string;
  mood: string;
  energy: number;
  danceability: number;
  nostalgia: number;
  romantic_intensity: number;
  familiarity: number;
  bpm: number | null;
  vocal_entry_ms: number | null;
  intro_duration_ms: number | null;
  outro_duration_ms: number | null;
  iconic_intro: boolean;
  suitable_contexts: string[];
  transition_tags: string[];
  analysis_notes: string;
}

export interface Track {
  id: number;
  playlist_id: number;
  spotify_id: string | null;
  uri: string;
  name: string;
  artists: string[];
  album_name: string;
  album_art_url: string | null;
  duration_ms: number;
  release_year: number | null;
  popularity: number | null;
  analysis: TrackAnalysis | null;
}

export interface Playlist {
  id: number;
  spotify_id: string | null;
  name: string;
  description: string;
  image_url: string | null;
  source: string;
  track_count: number;
}

export interface DJSession {
  active_playlist_id: number | null;
  mood_preset: string;
  target_energy: number;
  target_danceability: number;
  target_nostalgia: number;
  target_romantic: number;
  energy_direction: "ramp_up" | "hold" | "cool_down";
  ai_enabled: boolean;
  skip_long_intros: "auto" | "on" | "off";
  preserve_iconic_intros: boolean;
  outro_handling: "smart" | "full";
  transition_style: "smooth" | "dj" | "minimal";
  current_track_id: number | null;
  last_command: string | null;
  musical_direction_note: string;
}

export interface QueueItem {
  id: number;
  track_id: number;
  position: number;
  reason: string;
  locked: boolean;
  status: string;
  track: Track;
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  volume_percent: number | null;
  supports_volume?: boolean;
}

export interface PlaybackState {
  adapter: string;
  is_simulated: boolean;
  is_playing: boolean;
  progress_ms: number;
  duration_ms: number;
  volume_percent: number;
  device_name: string | null;
  device_id?: string | null;
  current_track: Track | null;
  start_position_ms: number;
  intro_skip_reason: string | null;
  recommended_end_ms?: number | null;
  planned_transition_ms?: number | null;
  transition_reason?: string | null;
  playback_error?: string | null;
}

export interface Capabilities {
  app?: string;
  version?: string;
  persistence_mode?: string;
  spotify_configured: boolean;
  spotify_connected: boolean;
  spotify_user: string | null;
  spotify_redirect_uri?: string;
  llm_configured: boolean;
  audio_analysis_mode: string;
  crossfade_supported: boolean;
  crossfade_note: string;
}

export interface PlayResult {
  adapter?: string;
  is_simulated?: boolean;
  uri?: string;
  start_position_ms?: number;
  intro_skip_reason?: string | null;
  error?: string;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  getCapabilities: () => req<Capabilities>("/capabilities"),
  getSpotifyLoginUrl: () => req<{ authorize_url: string }>("/auth/spotify/login"),
  getSpotifyToken: () => req<{ access_token: string }>("/auth/spotify/token"),
  logoutSpotify: () => req("/auth/spotify/logout", { method: "POST" }),
  listPlaylists: () => req<Playlist[]>("/playlists"),
  loadDemoPlaylist: () => req<Playlist>("/playlists/demo", { method: "POST" }),
  listRemoteSpotifyPlaylists: () =>
    req<Array<{ spotify_id: string; name: string; track_count: number; image_url?: string | null }>>("/playlists/spotify/remote"),
  importSpotifyPlaylist: (spotifyId: string) => req<Playlist>(`/playlists/spotify/${spotifyId}/import`, { method: "POST" }),
  refreshAllPlaylists: () =>
    req<{
      synced_count: number;
      playlists: Playlist[];
      remote_playlists: Array<{ spotify_id: string; name: string; track_count: number; image_url?: string | null }>;
    }>("/playlists/refresh", { method: "POST" }),
  reanalyzePlaylist: (playlistId: number) => req<{ updated: number; llm_analyzed: number }>(`/playlists/${playlistId}/reanalyze`, { method: "POST" }),
  selectPlaylist: (id: number) => req<DJSession>(`/playlists/${id}/select`, { method: "POST" }),
  getPlaylistTracks: (id: number) => req<Track[]>(`/playlists/${id}/tracks`),

  getSession: () => req<DJSession>("/dj/session"),
  getPresets: () => req<Record<string, unknown>>("/dj/presets"),
  updateMood: (body: Partial<DJSession>) => req<DJSession>("/dj/mood", { method: "PATCH", body: JSON.stringify(body) }),
  sendCommand: (command: string) => req<DJSession>("/dj/command", { method: "POST", body: JSON.stringify({ command }) }),
  getQueue: () => req<QueueItem[]>("/dj/queue"),
  rebuildQueue: () => req<QueueItem[]>("/dj/queue/rebuild", { method: "POST" }),
  toggleLock: (itemId: number) => req<QueueItem>(`/dj/queue/${itemId}/lock`, { method: "POST" }),
  removeQueueItem: (itemId: number) => req(`/dj/queue/${itemId}`, { method: "DELETE" }),
  reorderQueue: (orderedIds: number[]) => req<QueueItem[]>("/dj/queue/reorder", { method: "POST", body: JSON.stringify({ ordered_item_ids: orderedIds }) }),

  getDevices: () => req<{ devices: SpotifyDevice[]; preferred_device_id: string | null }>("/playback/devices"),
  selectDevice: (deviceId: string, deviceName?: string, transfer = true, play = false) =>
    req<{ status: string; device_id?: string; device_name?: string; error?: string }>("/playback/device", {
      method: "POST",
      body: JSON.stringify({ device_id: deviceId, device_name: deviceName, transfer, play }),
    }),
  getPlaybackState: () => req<PlaybackState>("/playback/state"),
  play: (trackId?: number, fade = false) =>
    req<PlayResult>(`/playback/play${trackId ? `?track_id=${trackId}&fade=${fade}` : `?fade=${fade}`}`, { method: "POST" }),
  pause: () => req<{ error?: string }>("/playback/pause", { method: "POST" }),
  next: (fade = false) => req<PlayResult>(`/playback/next?fade=${fade}`, { method: "POST" }),
  transitionNow: () => req<PlayResult>("/playback/transition/now", { method: "POST" }),
  cancelTransition: () => req("/playback/transition/cancel", { method: "POST" }),
  previous: (fade = false) => req<PlayResult>(`/playback/previous?fade=${fade}`, { method: "POST" }),
  seek: (positionMs: number) => req(`/playback/seek?position_ms=${positionMs}`, { method: "POST" }),
  setVolume: (vol: number) => req(`/playback/volume?volume_percent=${vol}`, { method: "POST" }),
};
