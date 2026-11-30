"use client";

import { Drawer } from "vaul";
import { motion } from "motion/react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { AlbumArt } from "@/components/common/AlbumArt";

export function WhySheet({ ctrl }: { ctrl: MehfilController }) {
  const {
    activeSheet,
    setActiveSheet,
    whyTarget,
    djLog,
    handleSwapWhyTrack,
    handleToggleLock,
  } = ctrl;

  const open = activeSheet === "why";
  const track = whyTarget?.queueItem?.track || whyTarget?.track;
  const queueItem = whyTarget?.queueItem;
  const reasons = whyTarget?.reasons || ["Selected to keep tonight's mood flowing smoothly"];

  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && setActiveSheet(null)}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/65 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] bg-sheet rounded-t-[28px] outline-none pb-safe max-h-[86dvh] flex flex-col">
          <div className="px-[20px] pt-[10px] pb-[26px] flex flex-col gap-[18px] overflow-y-auto scroll-y">
            <div className="flex justify-center shrink-0">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>

            {track && (
              <div className="flex items-center gap-[12px]">
                <AlbumArt
                  src={track.album_art_url}
                  alt={track.name}
                  seed={track.id}
                  className="w-[52px] h-[52px] rounded-[10px]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-muted">
                    {queueItem ? "Coming up" : "Playing now"}
                  </p>
                  <Drawer.Title className="font-display text-[28px] leading-tight text-ink truncate">
                    {track.name}
                  </Drawer.Title>
                </div>
              </div>
            )}

            {!track && <Drawer.Title className="font-display text-[28px] text-ink">Tonight&apos;s flow</Drawer.Title>}

            {/* Plain-language bullet reasons */}
            <div className="flex flex-col gap-[12px] text-[15px] leading-[1.4] text-ink">
              {reasons.map((r, idx) => (
                <div key={idx} className="flex items-start gap-[10px]">
                  <span className="w-[6px] h-[6px] rounded-full bg-accent mt-[8px] shrink-0" />
                  <span>{r}</span>
                </div>
              ))}
            </div>

            <p className="text-[12px] text-faint">Mood and intro timing are estimates.</p>

            {/* TONIGHT SO FAR log */}
            <div className="pt-[4px] border-t border-line flex flex-col gap-[8px]">
              <span className="text-[12px] font-bold tracking-[0.12em] uppercase text-faint pt-[10px]">
                Tonight so far
              </span>
              {djLog.length === 0 ? (
                <p className="text-[14px] text-muted">Mehfil is warming up for the evening.</p>
              ) : (
                djLog.slice(0, 6).map((entry) => (
                  <div key={entry.id} className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="text-ink truncate">{entry.title}</span>
                    <span className="text-faint shrink-0">{entry.time}</span>
                  </div>
                ))
              )}
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-[8px] pt-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleSwapWhyTrack}
                className="h-[46px] rounded-[23px] bg-control text-ink text-[15px] font-semibold"
              >
                Swap it
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={async () => {
                  if (queueItem) {
                    await handleToggleLock(queueItem);
                  }
                  setActiveSheet(null);
                }}
                className="h-[46px] rounded-[23px] bg-accent text-on-accent text-[15px] font-bold"
              >
                {queueItem?.locked ? "Unlock" : "Lock it in"}
              </motion.button>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
