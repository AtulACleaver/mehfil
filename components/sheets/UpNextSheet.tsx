"use client";

import { useRef, useState } from "react";
import { Drawer } from "vaul";
import { motion, Reorder, useDragControls, useMotionValue } from "motion/react";
import { Lock, MoreHorizontal } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { QueueItem } from "@/lib/api";
import { AlbumArt } from "@/components/common/AlbumArt";

export function TransitionCard({ ctrl, compact = false }: { ctrl: MehfilController; compact?: boolean }) {
  const { playback, queue, deviceSupportsVolume, handleMixNow, handleLetFinish } = ctrl;
  if (!playback?.planned_transition_ms || !playback.is_playing) return null;

  const remainingMs = Math.max(0, playback.planned_transition_ms - playback.progress_ms);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / 15000) * 100));
  const nextSongName = queue[0]?.track?.name || "next track";
  const subline = deviceSupportsVolume
    ? "Fades in right before the vocals"
    : "Jumps in right before the vocals";

  if (compact) {
    return (
      <div className="bg-control rounded-[16px] p-[12px] flex items-center gap-[12px]">
        <div
          className="w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0"
          style={{
            background: `conic-gradient(var(--color-accent) 0% ${pct}%, rgb(255 255 255 / 0.12) ${pct}% 100%)`,
          }}
        >
          <span className="w-[28px] h-[28px] rounded-full bg-control flex items-center justify-center text-[12px] font-bold text-ink">
            {secondsLeft}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink truncate">
            Mixing into {nextSongName}
          </p>
        </div>
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={handleMixNow}
          className="px-[12px] h-[36px] rounded-[16px] bg-accent text-on-accent text-[13px] font-bold shrink-0"
        >
          Mix now
        </motion.button>
      </div>
    );
  }

  return (
    <div className="bg-control rounded-[20px] p-[12px] flex flex-col gap-[12px] shrink-0">
      <div className="flex items-center gap-[12px]">
        <div
          className="w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0"
          style={{
            background: `conic-gradient(var(--color-accent) 0% ${pct}%, rgb(255 255 255 / 0.12) ${pct}% 100%)`,
          }}
        >
          <span className="w-[32px] h-[32px] rounded-full bg-control flex items-center justify-center text-[13px] font-bold text-ink">
            {secondsLeft}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink truncate">
            Mixing into {nextSongName}
          </p>
          <p className="text-[12px] text-muted mt-[1px]">{subline}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-[8px]">
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={handleMixNow}
          className="h-[44px] rounded-[22px] bg-accent text-on-accent text-[14px] font-bold"
        >
          Mix now
        </motion.button>
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={handleLetFinish}
          className="h-[44px] rounded-[22px] border border-white/20 text-ink text-[14px] font-semibold"
        >
          Let it finish
        </motion.button>
      </div>
    </div>
  );
}

function UpNextRow({
  item,
  ctrl,
  onClickRow,
}: {
  item: QueueItem;
  ctrl: MehfilController;
  onClickRow?: () => void;
}) {
  const dragControls = useDragControls();
  const x = useMotionValue(0);
  const [revealed, setRevealed] = useState(false);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPressRef = useRef(false);

  const clearLP = () => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={dragControls}
      className="relative overflow-hidden border-b border-line"
    >
      {/* Revealed swipe-left actions */}
      <div className="absolute right-0 top-0 bottom-0 flex z-0">
        <button
          type="button"
          onClick={() => {
            setRevealed(false);
            ctrl.handlePlayNextQueueItem(item);
          }}
          className="w-[78px] bg-accent text-on-accent flex items-center justify-center text-[13px] font-bold"
        >
          Play next
        </button>
        <button
          type="button"
          onClick={() => {
            setRevealed(false);
            ctrl.handleRemoveQueueItem(item);
          }}
          className="w-[78px] bg-danger text-ink flex items-center justify-center text-[13px] font-bold"
        >
          Remove
        </button>
      </div>

      {/* Foreground row */}
      <motion.div
        style={{ x }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -156, right: 0 }}
        dragElastic={0.1}
        animate={{ x: revealed ? -156 : 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }}
        onDragStart={() => clearLP()}
        onDragEnd={(_, info) => {
          if (info.offset.x < -190 || info.velocity.x < -750) {
            ctrl.handleRemoveQueueItem(item);
          } else if (info.offset.x < -60) {
            setRevealed(true);
          } else {
            setRevealed(false);
          }
        }}
        onPointerDown={() => {
          didLongPressRef.current = false;
          longPressRef.current = setTimeout(() => {
            didLongPressRef.current = true;
            ctrl.setActionMenuTrack({ track: item.track, queueItem: item });
          }, 500);
        }}
        onPointerUp={clearLP}
        onPointerCancel={clearLP}
        onClick={() => {
          if (didLongPressRef.current) return;
          if (revealed) {
            setRevealed(false);
            return;
          }
          if (onClickRow) onClickRow();
          else ctrl.openWhyFor({ queueItem: item });
        }}
        className="relative z-10 bg-sheet lg:bg-app min-h-[64px] py-[9px] flex items-center gap-[12px]"
      >
        <AlbumArt
          src={item.track.album_art_url}
          alt={item.track.name}
          seed={item.track.id}
          className="w-[46px] h-[46px] rounded-[8px]"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink truncate">{item.track.name}</p>
          <p className="text-[13px] text-muted truncate mt-[2px] flex items-center gap-[5px]">
            {item.locked && (
              <>
                <Lock className="w-[12px] h-[12px] text-accent shrink-0" strokeWidth={2.3} />
                <span className="text-accent font-medium">Locked</span>
                <span>·</span>
              </>
            )}
            <span className="truncate">{item.track.artists.join(", ")}</span>
          </p>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            clearLP();
            ctrl.setActionMenuTrack({ track: item.track, queueItem: item });
          }}
          aria-label={`More actions for ${item.track.name}`}
          className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-white/10 shrink-0"
        >
          <MoreHorizontal className="w-[18px] h-[18px]" />
        </button>

        {/* Drag handle ONLY for unlocked tracks */}
        {!item.locked ? (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              clearLP();
              dragControls.start(e);
            }}
            className="w-[44px] h-[44px] -mr-2 flex flex-col items-center justify-center gap-[3.5px] cursor-grab active:cursor-grabbing touch-none shrink-0"
            aria-label="Reorder song"
          >
            <span className="w-[16px] h-[2px] bg-[#6e6070] rounded-full" />
            <span className="w-[16px] h-[2px] bg-[#6e6070] rounded-full" />
            <span className="w-[16px] h-[2px] bg-[#6e6070] rounded-full" />
          </div>
        ) : (
          <div className="w-[24px] shrink-0" />
        )}
      </motion.div>
    </Reorder.Item>
  );
}

export function UpNextPanel({
  ctrl,
  compact = false,
}: {
  ctrl: MehfilController;
  compact?: boolean;
}) {
  const { queue, handleReorderQueue, handleRefreshQueue, openWhyFor } = ctrl;
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pullStartY = useRef<number | null>(null);

  const triggerPullRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await handleRefreshQueue();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-baseline justify-between mb-[12px] shrink-0">
        <h2 className={`font-display leading-none text-ink ${compact ? "text-[30px]" : "text-[36px]"}`}>
          Up Next
        </h2>
        <span className="text-[14px] text-muted">
          {refreshing ? "Refreshing…" : `${queue.length} songs`}
        </span>
      </div>

      <TransitionCard ctrl={ctrl} compact={compact} />

      <div
        ref={scrollRef}
        onTouchStart={(e) => {
          if (scrollRef.current && scrollRef.current.scrollTop <= 0) {
            pullStartY.current = e.touches[0].clientY;
          } else {
            pullStartY.current = null;
          }
        }}
        onTouchEnd={(e) => {
          if (pullStartY.current !== null) {
            const delta = e.changedTouches[0].clientY - pullStartY.current;
            if (delta > 65) {
              triggerPullRefresh();
            }
          }
          pullStartY.current = null;
        }}
        className="flex-1 scroll-y mt-[8px] pr-1"
      >
        {queue.length === 0 ? (
          <p className="text-[14px] text-muted py-8 text-center">
            Pick a playlist to queue songs for tonight.
          </p>
        ) : (
          <Reorder.Group axis="y" values={queue} onReorder={handleReorderQueue}>
            {queue.map((item) => (
              <UpNextRow
                key={item.id}
                item={item}
                ctrl={ctrl}
                onClickRow={() => openWhyFor({ queueItem: item })}
              />
            ))}
          </Reorder.Group>
        )}
      </div>
    </div>
  );
}

export function UpNextSheet({ ctrl }: { ctrl: MehfilController }) {
  const { activeSheet, setActiveSheet } = ctrl;
  const open = activeSheet === "upnext";

  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && setActiveSheet(null)}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] h-[82dvh] bg-sheet rounded-t-[28px] outline-none pb-safe flex flex-col">
          <Drawer.Title className="sr-only">Up Next</Drawer.Title>
          <div className="px-[20px] pt-[10px] pb-[16px] flex-1 min-h-0 flex flex-col">
            <div className="flex justify-center mb-[10px] shrink-0">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>
            <UpNextPanel ctrl={ctrl} />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
