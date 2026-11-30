from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SpotifyToken(Base):
    __tablename__ = "spotify_tokens"

    id = Column(Integer, primary_key=True, default=1)
    access_token = Column(Text, nullable=False)
    refresh_token = Column(Text, nullable=True)
    expires_at = Column(Float, nullable=False)
    spotify_user_id = Column(String(128), nullable=True)
    display_name = Column(String(256), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Playlist(Base):
    __tablename__ = "playlists"

    id = Column(Integer, primary_key=True, index=True)
    spotify_id = Column(String(128), unique=True, nullable=True, index=True)
    name = Column(String(256), nullable=False)
    description = Column(Text, default="")
    image_url = Column(Text, nullable=True)
    source = Column(String(32), default="spotify")  # "spotify" | "demo"
    last_synced_at = Column(DateTime(timezone=True), default=utcnow)

    tracks = relationship("Track", back_populates="playlist", cascade="all, delete-orphan")


class Track(Base):
    __tablename__ = "tracks"

    id = Column(Integer, primary_key=True, index=True)
    playlist_id = Column(Integer, ForeignKey("playlists.id", ondelete="CASCADE"), nullable=False, index=True)
    spotify_id = Column(String(128), nullable=True, index=True)
    uri = Column(String(256), nullable=False)
    name = Column(String(256), nullable=False)
    artists = Column(JSON, default=list)
    album_name = Column(String(256), default="")
    album_art_url = Column(Text, nullable=True)
    duration_ms = Column(Integer, nullable=False)
    release_year = Column(Integer, nullable=True)
    popularity = Column(Integer, nullable=True)
    isrc = Column(String(64), nullable=True)

    playlist = relationship("Playlist", back_populates="tracks")
    analysis = relationship("TrackAnalysis", back_populates="track", uselist=False, cascade="all, delete-orphan")


class TrackAnalysis(Base):
    __tablename__ = "track_analyses"

    id = Column(Integer, primary_key=True, index=True)
    track_id = Column(Integer, ForeignKey("tracks.id", ondelete="CASCADE"), unique=True, nullable=False)

    # Provenance: "estimated_heuristic" | "estimated_llm" | "verified_audio"
    analysis_source = Column(String(64), default="estimated_heuristic", nullable=False)
    genre = Column(String(128), default="Bollywood")
    era = Column(String(64), default="Classic")
    mood = Column(String(64), default="Nostalgic")

    energy = Column(Integer, default=5)
    danceability = Column(Integer, default=5)
    nostalgia = Column(Integer, default=7)
    romantic_intensity = Column(Integer, default=5)
    familiarity = Column(Integer, default=7)

    bpm = Column(Float, nullable=True)
    vocal_entry_ms = Column(Integer, nullable=True)
    intro_duration_ms = Column(Integer, nullable=True)
    outro_duration_ms = Column(Integer, nullable=True)
    iconic_intro = Column(Boolean, default=False)

    suitable_contexts = Column(JSON, default=list)
    transition_tags = Column(JSON, default=list)
    analysis_notes = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    track = relationship("Track", back_populates="analysis")


class DJSession(Base):
    __tablename__ = "dj_sessions"

    id = Column(Integer, primary_key=True, default=1)
    active_playlist_id = Column(Integer, ForeignKey("playlists.id", ondelete="SET NULL"), nullable=True)
    mood_preset = Column(String(64), default="Socializing")
    target_energy = Column(Integer, default=5)
    target_danceability = Column(Integer, default=5)
    target_nostalgia = Column(Integer, default=7)
    target_romantic = Column(Integer, default=5)
    energy_direction = Column(String(32), default="hold")
    ai_enabled = Column(Boolean, default=True)

    skip_long_intros = Column(String(16), default="auto")
    preserve_iconic_intros = Column(Boolean, default=True)
    outro_handling = Column(String(16), default="smart")
    transition_style = Column(String(16), default="smooth")

    current_track_id = Column(Integer, ForeignKey("tracks.id", ondelete="SET NULL"), nullable=True)
    last_command = Column(Text, nullable=True)
    musical_direction_note = Column(Text, default="Maintaining a warm, welcoming celebration atmosphere.")

    # Persisted playback state (for stateless/serverless deployments)
    preferred_device_id = Column(String(128), nullable=True)
    preferred_device_name = Column(String(256), nullable=True)
    user_volume_percent = Column(Integer, default=80)
    last_start_position_ms = Column(Integer, default=0)
    intro_skip_reason = Column(Text, nullable=True)
    planned_transition_ms = Column(Integer, nullable=True)
    transition_reason = Column(Text, nullable=True)
    playback_error = Column(Text, nullable=True)
    sim_is_playing = Column(Boolean, default=False)
    sim_base_progress_ms = Column(Integer, default=0)
    sim_started_at = Column(Float, default=0.0)

    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class QueueItem(Base):
    __tablename__ = "queue_items"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("dj_sessions.id", ondelete="CASCADE"), default=1, nullable=False)
    track_id = Column(Integer, ForeignKey("tracks.id", ondelete="CASCADE"), nullable=False)
    position = Column(Integer, nullable=False)
    reason = Column(Text, default="")
    locked = Column(Boolean, default=False)
    status = Column(String(32), default="queued")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    track = relationship("Track")
