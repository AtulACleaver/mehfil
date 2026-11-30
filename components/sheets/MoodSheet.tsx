"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { MehfilController, MOOD_LIST } from "@/app/hooks/useMehfil";
import { AlbumArt } from "@/components/common/AlbumArt";

export function MoodSheet({ ctrl }: { ctrl: MehfilController }) {
  const {
    activeSheet,
    setActiveSheet,
    moodSheetMode,
    startingPlaylist,
    playlistTracksMap,
    session,
    activeDeviceDisplayName,
    busy,
    handleStartWithMood,
    handleChangeMood,
  } = ctrl;

  const open = activeSheet === "mood";
  const [selectedOverride, setSelectedOverride] = useState<string | null>(null);
  const selectedMood = selectedOverride ?? session?.mood_preset ?? "Calm & Elegant";

  const playlistArt =
    startingPlaylist?.image_url ||
    (startingPlaylist ? playlistTracksMap[startingPlaylist.id]?.[0]?.album_art_url : null);

  const selectedLabel =
    MOOD_LIST.find((m) => m.id === selectedMood)?.label || selectedMood;

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setSelectedOverride(null);
          setActiveSheet(null);
        }
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] bg-sheet rounded-t-[28px] outline-none pb-safe">
          <div className="px-[20px] pt-[10px] pb-[24px] flex flex-col gap-[20px]">
            {/* Grabber */}
            <div className="flex justify-center">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>

            {/* Header */}
            <div className="flex items-center gap-[12px]">
              <AlbumArt
                src={playlistArt}
                alt={startingPlaylist?.name || "Mehfil"}
                seed={startingPlaylist?.id || "mood"}
                className="w-[52px] h-[52px] rounded-[10px]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-muted truncate">
                  {startingPlaylist
                    ? `${startingPlaylist.name} · ${startingPlaylist.track_count} songs`
                    : "Choose tonight's vibe"}
                </p>
                <Drawer.Title className="font-display text-[30px] leading-none text-ink mt-[3px]">
                  {moodSheetMode === "start" ? "How does it start?" : "Change the mood"}
                </Drawer.Title>
              </div>
            </div>

            {/* 3x3 preset grid */}
            <div className="grid grid-cols-3 gap-[8px]">
              {MOOD_LIST.map((preset) => {
                const isSelected = selectedMood === preset.id;
                return (
                  <motion.button
                    key={preset.id}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    animate={{ scale: isSelected ? [1, 0.97, 1] : 1 }}
                    transition={{ duration: 0.22 }}
                    onClick={async () => {
                      setSelectedOverride(preset.id);
                      if (moodSheetMode === "change") {
                        setSelectedOverride(null);
                        setActiveSheet(null);
                        await handleChangeMood(preset.id);
                      }
                    }}
                    className={`h-[92px] rounded-[16px] p-[12px] text-left flex items-end text-[14px] font-semibold transition-colors ${
                      isSelected
                        ? "bg-accent-soft border-2 border-accent text-accent-soft-ink p-[10px]"
                        : "bg-control text-ink border border-transparent"
                    }`}
                  >
                    <span className="leading-tight">{preset.label}</span>
                  </motion.button>
                );
              })}
            </div>

            {/* Start button & Speaker confirmation (Start mode only) */}
            {moodSheetMode === "start" && startingPlaylist && (
              <div className="flex flex-col gap-[12px]">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  disabled={busy}
                  onClick={() => handleStartWithMood(startingPlaylist.id, selectedMood)}
                  className="w-full h-[54px] rounded-full bg-accent hover:bg-accent-hover text-on-accent flex items-center justify-center gap-[8px] text-[16px] font-bold disabled:opacity-50"
                >
                  <Play className="w-[16px] h-[16px] fill-current" />
                  Start with {selectedLabel}
                </motion.button>

                <div className="text-[13px] text-faint text-center">
                  Plays on {activeDeviceDisplayName} ·{" "}
                  <button
                    type="button"
                    onClick={() => setActiveSheet("speaker")}
                    className="text-accent font-medium min-h-[44px] px-1 inline-flex items-center"
                  >
                    Change
                  </button>
                </div>
              </div>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
