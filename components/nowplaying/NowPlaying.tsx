"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronUp,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Speaker,
  Volume2,
} from "lucide-react";
import {
  formatRemaining,
  formatTime,
  MehfilController,
  MOOD_LIST,
} from "@/app/hooks/useMehfil";
import { AlbumArt } from "@/components/common/AlbumArt";
import { UpNextPanel } from "@/components/sheets/UpNextSheet";

function getContextualPrompts(moodPreset: string | undefined): [string, string] {
  const m = (moodPreset || "").toLowerCase();
  if (m.includes("party") || m.includes("celebration") || m.includes("warm")) {
    return [
      "Slow things down for dinner",
      "Play an emotional classic everyone loves",
    ];
  }
  return [
    "Get people on the dance floor, don't go crazy yet",
    "Play nostalgic songs everyone knows",
  ];
}

export function NowPlaying({
  ctrl,
  variant,
}: {
  ctrl: MehfilController;
  variant: "mobile" | "ipad";
}) {
  const {
    caps,
    playlists,
    activePlaylist,
    playback,
    session,
    glowColor,
    activeDeviceDisplayName,
    deviceSupportsVolume,
    isActiveController,
    busy,
    setNpExpanded,
    setStartingPlaylistId,
    setMoodSheetMode,
    setActiveSheet,
    openWhyFor,
    handlePlayToggle,
    handleNext,
    handlePrev,
    handleSeek,
    handleVolumeChange,
    handleSendCommand,
    handleChangeMood,
    handleLoadDemo,
    handleConnectSpotify,
  } = ctrl;

  const [cmdText, setCmdText] = useState("");
  const [cmdFocused, setCmdFocused] = useState(false);
  const artRef = useRef<HTMLDivElement | null>(null);

  const track = playback?.current_track || null;
  const durationMs = playback?.duration_ms || track?.duration_ms || 0;
  const progressMs = playback?.progress_ms || 0;
  const pct = durationMs > 0 ? Math.min(100, (progressMs / durationMs) * 100) : 0;

  const moodLabel =
    MOOD_LIST.find((m) => m.id === session?.mood_preset)?.label ||
    session?.mood_preset ||
    "Socializing";

  const [chip1, chip2] = useMemo(
    () => getContextualPrompts(session?.mood_preset),
    [session?.mood_preset]
  );

  const onScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!durationMs) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    handleSeek(Math.floor(ratio * durationMs));
  };

  const submitCommand = async (text?: string) => {
    const val = (text ?? cmdText).trim();
    if (!val) return;
    setCmdFocused(false);
    if (!text) setCmdText("");
    await handleSendCommand(val);
  };

  if (variant === "ipad") {
    const topMoods = ["Calm & Elegant", "Nostalgic", "Celebration"];
    const activeMood = session?.mood_preset;
    const chips = activeMood && !topMoods.includes(activeMood)
      ? [activeMood, "Nostalgic", "Celebration"]
      : topMoods;
    const startPlaylist = activePlaylist || playlists[0] || null;
    const volumeVal = playback?.volume_percent ?? 85;

    return (
      <div
        className="h-full w-full grid grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px] grid-rows-[1fr_auto] gap-[20px] xl:gap-[28px] px-[26px] xl:px-[34px] pt-[24px] xl:pt-[34px] pb-[20px] xl:pb-[28px] overflow-hidden"
        style={{
          background: `radial-gradient(90% 70% at 25% 0%, ${glowColor} 0%, var(--color-app) 70%)`,
        }}
      >
        {/* Left: Art, Title, Scrubber, Transport, Volume */}
        <div className="flex flex-col min-w-0 min-h-0 scroll-y pr-1">
          <div className="my-auto flex flex-col gap-[18px] xl:gap-[22px] py-[8px]">
            <motion.div
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.45}
              onDragEnd={(_, info) => {
                if (info.offset.x < -100 || info.velocity.x < -500) handleNext();
                else if (info.offset.x > 100 || info.velocity.x > 500) handlePrev();
              }}
              className="w-[min(340px,36dvh)] xl:w-[min(380px,40dvh)] h-[min(340px,36dvh)] xl:h-[min(380px,40dvh)] rounded-[20px] overflow-hidden cursor-grab active:cursor-grabbing shrink-0"
              style={{ boxShadow: "0 30px 60px rgb(0 0 0 / 0.45)" }}
            >
              <AlbumArt
                src={track?.album_art_url}
                alt={track?.name || "Mehfil"}
                seed={track?.id || "ipad-np"}
                className="w-full h-full rounded-[20px]"
              />
            </motion.div>

            <div className="max-w-[380px] flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[34px] xl:text-[44px] leading-tight text-ink truncate">
                  {track ? track.name : "Ready for tonight"}
                </h2>
                <p className="text-[16px] xl:text-[18px] text-ink-3 truncate mt-[4px]">
                  {track
                    ? track.artists.join(", ")
                    : isActiveController
                    ? "Pick a playlist to start"
                    : `Playing on ${activeDeviceDisplayName}`}
                </p>
              </div>
              {track && (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openWhyFor({ track })}
                  aria-label="Why this song"
                  className="w-[44px] h-[44px] rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-ink shrink-0"
                >
                  <MoreHorizontal className="w-5 h-5" />
                </motion.button>
              )}
            </div>

            {!track && (
              <div className="flex flex-wrap items-center gap-[10px]">
                {startPlaylist && (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setStartingPlaylistId(startPlaylist.id);
                      setMoodSheetMode("start");
                      setActiveSheet("mood");
                    }}
                    className="min-h-[44px] px-[18px] rounded-full bg-accent text-on-accent text-[14px] font-bold"
                  >
                    Start {startPlaylist.name}
                  </motion.button>
                )}
                {!caps?.spotify_connected && caps?.spotify_configured && (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    onClick={handleConnectSpotify}
                    className="min-h-[44px] px-[16px] rounded-full bg-control hover:bg-white/10 text-ink text-[14px] font-semibold"
                  >
                    Connect Spotify
                  </motion.button>
                )}
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  disabled={busy}
                  onClick={handleLoadDemo}
                  className="min-h-[44px] px-[16px] rounded-full bg-control hover:bg-white/10 text-ink text-[14px] font-semibold disabled:opacity-50"
                >
                  Try Demo
                </motion.button>
              </div>
            )}

            <div className="max-w-[380px] flex flex-col gap-[6px]">
              <div
                onClick={onScrubClick}
                className="h-[24px] flex items-center cursor-pointer"
              >
                <div className="w-full h-[6px] rounded-full bg-white/[0.18] relative overflow-hidden">
                  <div
                    className="absolute left-0 top-0 bottom-0 bg-ink rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <div className="flex justify-between text-[13px] text-muted font-sans tabular-nums">
                <span>{formatTime(progressMs)}</span>
                <span>{formatRemaining(progressMs, durationMs)}</span>
              </div>
            </div>

            <div className="max-w-[380px] flex items-center gap-[36px] xl:gap-[44px] pl-[28px] xl:pl-[40px]">
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={handlePrev}
                aria-label="Previous"
                className="w-[48px] h-[48px] flex items-center justify-center text-ink"
              >
                <SkipBack className="w-[34px] h-[34px] fill-current" />
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={handlePlayToggle}
                aria-label={playback?.is_playing ? "Pause" : "Play"}
                className="w-[60px] h-[60px] flex items-center justify-center text-ink"
              >
                {playback?.is_playing ? (
                  <Pause className="w-[50px] h-[50px] fill-current" />
                ) : (
                  <Play className="w-[50px] h-[50px] ml-[4px] fill-current" />
                )}
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={handleNext}
                aria-label="Next"
                className="w-[48px] h-[48px] flex items-center justify-center text-ink"
              >
                <SkipForward className="w-[34px] h-[34px] fill-current" />
              </motion.button>
            </div>

            {deviceSupportsVolume && (
              <div className="max-w-[380px] flex items-center gap-[10px] text-ink-3">
                <Volume2 className="w-[18px] h-[18px] shrink-0" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volumeVal}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="flex-1 accent-[var(--color-accent)] cursor-pointer h-[6px]"
                />
                <span className="text-[12px] text-muted tabular-nums w-[34px] text-right">
                  {volumeVal}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Persistent Up Next panel */}
        <div className="bg-[rgba(18,14,21,0.6)] rounded-[24px] p-[20px] min-h-0 flex flex-col">
          <UpNextPanel ctrl={ctrl} compact />
        </div>

        {/* Bottom Host Strip */}
        <div className="col-span-2 flex flex-wrap xl:grid xl:grid-cols-[auto_1fr_auto] gap-[10px] xl:gap-[14px] items-center">
          <div className="flex items-center gap-[8px] flex-wrap">
            {chips.map((m) => {
              const active = session?.mood_preset === m;
              const shortLabel = MOOD_LIST.find((x) => x.id === m)?.label || m;
              return (
                <motion.button
                  key={m}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleChangeMood(m)}
                  className={`min-h-[44px] px-[16px] rounded-[22px] text-[14px] font-semibold border ${
                    active
                      ? "bg-accent-soft border-[1.5px] border-accent text-accent-soft-ink"
                      : "bg-control border-transparent text-ink"
                  }`}
                >
                  {shortLabel}
                </motion.button>
              );
            })}
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setMoodSheetMode("change");
                setActiveSheet("mood");
              }}
              className="min-h-[44px] px-[16px] rounded-[22px] bg-control text-ink text-[14px] font-semibold"
            >
              More…
            </motion.button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCommand();
            }}
            className="flex-1 min-w-[240px] h-[48px] rounded-[24px] bg-field border border-white/10 flex items-center gap-[10px] pl-[18px] pr-[6px]"
          >
            <span className="w-[9px] h-[9px] rounded-full bg-accent shrink-0" />
            <input
              type="text"
              value={cmdText}
              onChange={(e) => setCmdText(e.target.value)}
              placeholder="Tell Mehfil what the room needs…"
              className="flex-1 bg-transparent text-[16px] text-ink placeholder:text-faint focus:outline-none min-w-0"
            />
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="submit"
              disabled={busy || !cmdText.trim()}
              aria-label="Send mood command"
              className="w-[36px] h-[36px] rounded-full bg-accent text-on-accent flex items-center justify-center font-bold disabled:opacity-40 shrink-0"
            >
              ↑
            </motion.button>
          </form>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveSheet("speaker")}
            className="ml-auto h-[48px] px-[16px] rounded-[24px] bg-white/10 flex items-center gap-[8px] text-[14px] font-semibold text-ink shrink-0"
          >
            <Speaker className="w-[18px] h-[18px]" strokeWidth={2} />
            <span className="max-w-[140px] truncate">{activeDeviceDisplayName}</span>
          </motion.button>
        </div>
      </div>
    );
  }

  // Mobile full-screen Now Playing sheet
  return (
    <motion.div
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 360, damping: 36 }}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.6 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 120 || info.velocity.y > 500) {
          setNpExpanded(false);
        }
      }}
      className="fixed inset-0 z-30 flex flex-col pt-safe pb-safe overflow-hidden"
      style={{
        background: `radial-gradient(130% 55% at 50% 0%, ${glowColor} 0%, var(--color-app) 75%)`,
      }}
    >
      {/* Grabber */}
      <div
        onClick={() => setNpExpanded(false)}
        className="pt-[6px] pb-[10px] flex justify-center shrink-0 cursor-pointer"
      >
        <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.35)]" />
      </div>

      {/* Main artwork & transport */}
      <div className="flex-1 flex flex-col justify-center px-[24px] gap-[18px] min-h-0">
        {/* Swipeable Artwork with shared layoutId */}
        <motion.div
          ref={artRef}
          layoutId="np-art"
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.45}
          onDragEnd={(_, info) => {
            const w = artRef.current?.offsetWidth || 300;
            if (info.offset.x < -(w * 0.3) || info.velocity.x < -500) {
              handleNext();
            } else if (info.offset.x > w * 0.3 || info.velocity.x > 500) {
              handlePrev();
            }
          }}
          className="w-[min(76vw,300px,38dvh)] aspect-square mx-auto rounded-[16px] overflow-hidden"
          style={{ boxShadow: "var(--shadow-art)" }}
        >
          <AlbumArt
            src={track?.album_art_url}
            alt={track?.name || "Mehfil"}
            seed={track?.id || "np"}
            className="w-full h-full rounded-[16px]"
          />
        </motion.div>

        {/* Title, Artists & ··· menu */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[30px] leading-[1.05] text-ink truncate">
              {track ? track.name : "Not playing"}
            </h2>
            <p className="text-[15px] text-ink-3 truncate mt-[3px]">
              {track
                ? track.artists.join(", ")
                : isActiveController
                ? "Pick a playlist to start"
                : `Playing on ${activeDeviceDisplayName}`}
            </p>
          </div>
          {track && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => openWhyFor({ track })}
              aria-label="Track details and why this song"
              className="w-[44px] h-[44px] -mr-1.5 flex items-center justify-center shrink-0"
            >
              <span className="w-[32px] h-[32px] rounded-full bg-white/10 flex items-center justify-center text-ink">
                <MoreHorizontal className="w-4 h-4" />
              </span>
            </motion.button>
          )}
        </div>

        {/* Scrubber */}
        <div className="flex flex-col gap-[4px]">
          <div
            onClick={onScrubClick}
            className="h-[24px] flex items-center cursor-pointer"
          >
            <div className="w-full h-[5px] rounded-full bg-white/[0.18] relative overflow-hidden">
              <div
                className="absolute left-0 top-0 bottom-0 bg-ink rounded-full"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <div className="flex justify-between text-[12px] text-muted tabular-nums">
            <span>{formatTime(progressMs)}</span>
            <span>{formatRemaining(progressMs, durationMs)}</span>
          </div>
        </div>

        {/* Transport */}
        <div className="flex items-center justify-evenly">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handlePrev}
            aria-label="Previous"
            className="w-[52px] h-[52px] flex items-center justify-center text-ink"
          >
            <SkipBack className="w-[34px] h-[34px] fill-current" />
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handlePlayToggle}
            aria-label={playback?.is_playing ? "Pause" : "Play"}
            className="w-[62px] h-[62px] flex items-center justify-center text-ink"
          >
            {playback?.is_playing ? (
              <Pause className="w-[50px] h-[50px] fill-current" />
            ) : (
              <Play className="w-[50px] h-[50px] ml-[3px] fill-current" />
            )}
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handleNext}
            aria-label="Next"
            className="w-[52px] h-[52px] flex items-center justify-center text-ink"
          >
            <SkipForward className="w-[34px] h-[34px] fill-current" />
          </motion.button>
        </div>
      </div>

      {/* Pinned bottom stack */}
      <div className="px-[14px] pb-[22px] pt-[8px] flex flex-col gap-[10px] shrink-0">
        {/* Contextual 2 chips only when Tell Mehfil is focused */}
        <AnimatePresence>
          {cmdFocused && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="flex gap-[8px] overflow-x-auto pb-1"
            >
              {[chip1, chip2].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    submitCommand(chip);
                  }}
                  onClick={() => submitCommand(chip)}
                  className="px-[12px] py-[8px] rounded-[16px] bg-control text-[13px] text-ink-2 whitespace-nowrap shrink-0 border border-line"
                >
                  “{chip}”
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tell Mehfil input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitCommand();
          }}
          className="h-[48px] rounded-[24px] bg-field border border-white/[0.12] flex items-center gap-[10px] pl-[18px] pr-[5px]"
        >
          <input
            type="text"
            value={cmdText}
            onFocus={() => setCmdFocused(true)}
            onBlur={() => setTimeout(() => setCmdFocused(false), 150)}
            onChange={(e) => setCmdText(e.target.value)}
            placeholder="Tell Mehfil what the room needs…"
            className="flex-1 bg-transparent text-[16px] text-ink placeholder:text-faint focus:outline-none min-w-0"
          />
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="submit"
            disabled={busy || !cmdText.trim()}
            aria-label="Send mood instruction"
            className="w-[38px] h-[38px] rounded-full bg-accent text-on-accent flex items-center justify-center font-bold disabled:opacity-40 shrink-0"
          >
            ↑
          </motion.button>
        </form>

        {/* Mood Pill + Speaker + Up Next */}
        <div className="flex items-center gap-[8px]">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              setMoodSheetMode("change");
              setActiveSheet("mood");
            }}
            className="flex-1 h-[48px] rounded-[24px] bg-white/10 flex items-center gap-[10px] px-[16px] min-w-0"
          >
            <span className="w-[9px] h-[9px] rounded-full bg-accent shrink-0" />
            <span className="text-[15px] text-ink-3 truncate">{moodLabel}</span>
            <ChevronUp className="w-[16px] h-[16px] text-faint ml-auto shrink-0" strokeWidth={2.5} />
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveSheet("speaker")}
            aria-label="Select speaker"
            className="w-[48px] h-[48px] rounded-full bg-white/10 flex items-center justify-center text-ink shrink-0"
          >
            <Speaker className="w-[20px] h-[20px]" strokeWidth={2} />
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveSheet("upnext")}
            aria-label="Up Next queue"
            className="w-[48px] h-[48px] rounded-full bg-white/10 flex items-center justify-center text-ink shrink-0"
          >
            <ListMusic className="w-[20px] h-[20px]" strokeWidth={2} />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}
