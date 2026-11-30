"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  House,
  Library as LibraryIcon,
  Pause,
  Play,
  Search,
  Settings,
  SkipForward,
} from "lucide-react";
import { MehfilController, TabKey } from "@/app/hooks/useMehfil";
import { AlbumArt } from "@/components/common/AlbumArt";
import { AuthorFooter } from "@/components/common/AuthorFooter";
import { Home } from "@/components/home/Home";
import { Library } from "@/components/library/Library";
import { SearchTab } from "@/components/search/SearchTab";
import { NowPlaying } from "@/components/nowplaying/NowPlaying";

function useIsDesktopWide() {
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isWide;
}

export function AppShell({ ctrl }: { ctrl: MehfilController }) {
  const isWide = useIsDesktopWide();
  const {
    activeTab,
    setActiveTab,
    npExpanded,
    setNpExpanded,
    playlists,
    playlistTracksMap,
    activePlaylist,
    playback,
    activeDeviceDisplayName,
    setStartingPlaylistId,
    setMoodSheetMode,
    setActiveSheet,
    handlePlayToggle,
    handleNext,
  } = ctrl;

  const track = playback?.current_track || null;

  // Desktop / iPad Landscape (>= 1024px)
  if (isWide) {
    return (
      <div className="h-dvh w-screen bg-app text-ink grid grid-cols-[240px_1fr] grid-rows-[minmax(0,1fr)_auto] overflow-hidden">
        {/* 240px Sidebar */}
        <aside className="bg-field border-r border-white/[0.05] px-[18px] py-[30px] flex flex-col min-h-0">
          <div className="font-display text-[32px] leading-none text-ink px-[10px] pb-[18px]">
            Mehfil
          </div>

          <nav className="flex flex-col gap-[6px]">
            {(
              [
                { id: "home", label: "Home", Icon: House },
                { id: "library", label: "Library", Icon: LibraryIcon },
                { id: "search", label: "Search", Icon: Search },
              ] as Array<{ id: TabKey; label: string; Icon: typeof House }>
            ).map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`min-h-[44px] px-[12px] py-[11px] rounded-[12px] flex items-center gap-[10px] text-[16px] text-left transition-colors ${
                    active
                      ? "bg-control font-semibold text-accent"
                      : "font-medium text-ink hover:bg-white/[0.04]"
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" strokeWidth={2} />
                  {label}
                </button>
              );
            })}
          </nav>

          <span className="text-[12px] font-bold tracking-[0.12em] text-faint px-[12px] pt-[22px] pb-[6px]">
            PLAYLISTS
          </span>

          <div className="flex-1 scroll-y space-y-[2px]">
            {playlists.map((pl) => {
              const isCurr = pl.id === activePlaylist?.id;
              return (
                <button
                  key={pl.id}
                  onClick={() => {
                    setStartingPlaylistId(pl.id);
                    setMoodSheetMode("start");
                    setActiveSheet("mood");
                  }}
                  className={`w-full min-h-[44px] px-[12px] py-[8px] rounded-[10px] flex items-center gap-[10px] text-left text-[15px] transition-colors ${
                    isCurr ? "text-ink font-semibold bg-white/[0.04]" : "text-ink-2 hover:bg-white/[0.03]"
                  }`}
                >
                  <AlbumArt
                    src={pl.image_url || playlistTracksMap[pl.id]?.[0]?.album_art_url}
                    alt={pl.name}
                    seed={pl.id}
                    className="w-[28px] h-[28px] rounded-[6px]"
                  />
                  <span className="truncate">{pl.name}</span>
                </button>
              );
            })}
          </div>

          {activeTab !== "home" && track && (
            <div className="mt-3 p-[10px] rounded-[14px] bg-control border border-white/[0.06] flex items-center gap-[10px]">
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                className="min-w-0 flex-1 flex items-center gap-[9px] text-left"
              >
                <AlbumArt
                  src={track.album_art_url}
                  alt={track.name}
                  seed={track.id}
                  className="w-[34px] h-[34px] rounded-[7px]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-ink truncate">{track.name}</p>
                  <p className="text-[11px] text-muted truncate">{track.artists.join(", ")}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={handlePlayToggle}
                aria-label={playback?.is_playing ? "Pause" : "Play"}
                className="w-[34px] h-[34px] rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-ink shrink-0"
              >
                {playback?.is_playing ? (
                  <Pause className="w-[15px] h-[15px] fill-current" />
                ) : (
                  <Play className="w-[15px] h-[15px] ml-[1px] fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next"
                className="w-[34px] h-[34px] rounded-full hover:bg-white/10 flex items-center justify-center text-ink-2 shrink-0"
              >
                <SkipForward className="w-[15px] h-[15px] fill-current" />
              </button>
            </div>
          )}

          <button
            onClick={() => setActiveSheet("settings")}
            className="min-h-[44px] px-[12px] py-[10px] rounded-[12px] flex items-center gap-[10px] text-[15px] text-muted hover:text-ink hover:bg-white/[0.04] mt-2"
          >
            <Settings className="w-[18px] h-[18px]" strokeWidth={2} />
            Settings
          </button>
        </aside>

        {/* Right Main Area */}
        <main className="min-w-0 min-h-0 h-full overflow-hidden">
          {activeTab === "home" && <NowPlaying ctrl={ctrl} variant="ipad" />}
          {activeTab === "library" && <Library ctrl={ctrl} />}
          {activeTab === "search" && <SearchTab ctrl={ctrl} />}
        </main>

        <AuthorFooter variant="bar" appVersion={ctrl.caps?.version} />
      </div>
    );
  }

  // Mobile / Portrait (< 1024px)
  return (
    <div className="h-dvh w-screen bg-app text-ink relative overflow-hidden flex flex-col">
      {/* Keep all three tabs mounted client-side so scroll/state never resets */}
      <div className="flex-1 min-h-0 relative">
        <div className={activeTab === "home" ? "h-full" : "hidden h-full"}>
          <Home ctrl={ctrl} />
        </div>
        <div className={activeTab === "library" ? "h-full" : "hidden h-full"}>
          <Library ctrl={ctrl} />
        </div>
        <div className={activeTab === "search" ? "h-full" : "hidden h-full"}>
          <SearchTab ctrl={ctrl} />
        </div>
      </div>

      {/* Floating Mini-player */}
      {!npExpanded && (
        <motion.div
          drag="y"
          dragConstraints={{ top: -80, bottom: 0 }}
          dragElastic={0.25}
          onDragEnd={(_, info) => {
            if (info.offset.y < -30 || info.velocity.y < -300) {
              setNpExpanded(true);
            }
          }}
          onClick={() => setNpExpanded(true)}
          className="fixed left-[8px] right-[8px] z-20 h-[58px] rounded-[16px] bg-control px-[10px] flex items-center gap-[12px] cursor-pointer"
          style={{
            bottom: "calc(82px + env(safe-area-inset-bottom) + 8px)",
            boxShadow: "var(--shadow-float)",
          }}
        >
          <motion.div layoutId="np-art" className="w-[40px] h-[40px] rounded-[8px] overflow-hidden shrink-0">
            <AlbumArt
              src={track?.album_art_url}
              alt={track?.name || "Mehfil"}
              seed={track?.id || "mini"}
              className="w-[40px] h-[40px] rounded-[8px]"
            />
          </motion.div>

          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-semibold text-ink truncate leading-tight">
              {track ? track.name : "Not playing"}
            </p>
            <p className="text-[12px] text-muted truncate leading-tight mt-[1px]">
              {activeDeviceDisplayName}
            </p>
          </div>

          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handlePlayToggle();
            }}
            aria-label={playback?.is_playing ? "Pause" : "Play"}
            className="w-[44px] h-[44px] flex items-center justify-center text-ink shrink-0"
          >
            {playback?.is_playing ? (
              <Pause className="w-[22px] h-[22px] fill-current" />
            ) : (
              <Play className="w-[22px] h-[22px] ml-[2px] fill-current" />
            )}
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            aria-label="Next song"
            className="w-[44px] h-[44px] -ml-1 flex items-center justify-center text-ink shrink-0"
          >
            <SkipForward className="w-[22px] h-[22px] fill-current" />
          </motion.button>
        </motion.div>
      )}

      {/* Bottom Tab Bar (82px + safe area) */}
      <nav
        className="fixed left-0 right-0 bottom-0 z-20 border-t border-white/[0.06] grid grid-cols-3 pt-[9px] pb-safe"
        style={{
          height: "calc(82px + env(safe-area-inset-bottom))",
          background: "rgba(18, 14, 21, 0.96)",
          backdropFilter: "blur(16px)",
        }}
      >
        {(
          [
            { id: "home", label: "Home", Icon: House },
            { id: "library", label: "Library", Icon: LibraryIcon },
            { id: "search", label: "Search", Icon: Search },
          ] as Array<{ id: TabKey; label: string; Icon: typeof House }>
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => {
                setNpExpanded(false);
                setActiveTab(id);
              }}
              className={`min-h-[44px] flex flex-col items-center gap-[4px] text-[11px] font-semibold ${
                active ? "text-accent" : "text-inactive"
              }`}
            >
              <Icon className="w-[24px] h-[24px]" strokeWidth={2} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Full-screen Now Playing overlay */}
      <AnimatePresence>
        {npExpanded && <NowPlaying ctrl={ctrl} variant="mobile" />}
      </AnimatePresence>
    </div>
  );
}
