from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class TrackAnalysisOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    analysis_source: str
    genre: str
    era: str
    mood: str
    energy: int
    danceability: int
    nostalgia: int
    romantic_intensity: int
    familiarity: int
    bpm: Optional[float] = None
    vocal_entry_ms: Optional[int] = None
    intro_duration_ms: Optional[int] = None
    outro_duration_ms: Optional[int] = None
    iconic_intro: bool = False
    suitable_contexts: list[str] = []
    transition_tags: list[str] = []
    analysis_notes: str = ""


class TrackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    playlist_id: int
    spotify_id: Optional[str] = None
    uri: str
    name: str
    artists: list[str]
    album_name: str
    album_art_url: Optional[str] = None
    duration_ms: int
    release_year: Optional[int] = None
    popularity: Optional[int] = None
    analysis: Optional[TrackAnalysisOut] = None


class PlaylistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    spotify_id: Optional[str] = None
    name: str
    description: str
    image_url: Optional[str] = None
    source: str
    last_synced_at: Optional[datetime] = None
    track_count: int = 0


class MoodUpdateRequest(BaseModel):
    mood_preset: Optional[str] = None
    target_energy: Optional[int] = Field(default=None, ge=1, le=10)
    target_danceability: Optional[int] = Field(default=None, ge=1, le=10)
    target_nostalgia: Optional[int] = Field(default=None, ge=1, le=10)
    target_romantic: Optional[int] = Field(default=None, ge=1, le=10)
    energy_direction: Optional[Literal["ramp_up", "hold", "cool_down"]] = None
    ai_enabled: Optional[bool] = None
    skip_long_intros: Optional[Literal["auto", "on", "off"]] = None
    preserve_iconic_intros: Optional[bool] = None
    outro_handling: Optional[Literal["smart", "full"]] = None
    transition_style: Optional[Literal["smooth", "dj", "minimal"]] = None


class MoodCommandRequest(BaseModel):
    command: str = Field(..., min_length=2, max_length=500)


class QueueItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    track_id: int
    position: int
    reason: str
    locked: bool
    status: str
    track: TrackOut


class QueueReorderRequest(BaseModel):
    ordered_item_ids: list[int]


class DJSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    active_playlist_id: Optional[int] = None
    mood_preset: str
    target_energy: int
    target_danceability: int
    target_nostalgia: int
    target_romantic: int
    energy_direction: str
    ai_enabled: bool
    skip_long_intros: str
    preserve_iconic_intros: bool
    outro_handling: str
    transition_style: str
    current_track_id: Optional[int] = None
    last_command: Optional[str] = None
    musical_direction_note: str


class PlaybackStateOut(BaseModel):
    adapter: str  # "spotify_connect" | "simulated"
    is_simulated: bool
    is_playing: bool
    progress_ms: int
    duration_ms: int
    volume_percent: int
    device_name: Optional[str] = None
    device_id: Optional[str] = None
    current_track: Optional[TrackOut] = None
    start_position_ms: int = 0
    intro_skip_reason: Optional[str] = None
    recommended_end_ms: Optional[int] = None
    planned_transition_ms: Optional[int] = None
    transition_reason: Optional[str] = None
    playback_error: Optional[str] = None
