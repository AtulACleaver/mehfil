"use client";

import { Drawer } from "vaul";
import { HelpCircle, Lock, Play, SkipForward, Trash2, Unlock } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { AlbumArt } from "@/components/common/AlbumArt";

export function TrackActionSheet({ ctrl }: { ctrl: MehfilController }) {
  const {
    actionMenuTrack,
    setActionMenuTrack,
    handlePlayTrack,
    handlePlayNextQueueItem,
    handleToggleLock,
    handleRemoveQueueItem,
    openWhyFor,
  } = ctrl;

  const open = Boolean(actionMenuTrack);
  const track = actionMenuTrack?.track;
  const queueItem = actionMenuTrack?.queueItem;

  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && setActionMenuTrack(null)}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] bg-sheet rounded-t-[28px] outline-none pb-safe">
          <div className="px-[20px] pt-[10px] pb-[24px] flex flex-col gap-[14px]">
            <div className="flex justify-center">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>

            {track && (
              <div className="flex items-center gap-[12px] pb-[8px] border-b border-line">
                <AlbumArt
                  src={track.album_art_url}
                  alt={track.name}
                  seed={track.id}
                  className="w-[48px] h-[48px] rounded-[8px]"
                />
                <div className="min-w-0 flex-1">
                  <Drawer.Title className="text-[16px] font-semibold text-ink truncate">
                    {track.name}
                  </Drawer.Title>
                  <p className="text-[13px] text-muted truncate">{track.artists.join(", ")}</p>
                </div>
              </div>
            )}

            {!track && <Drawer.Title className="sr-only">Track options</Drawer.Title>}

            <div className="flex flex-col gap-[6px]">
              {track && (
                <button
                  onClick={() => {
                    setActionMenuTrack(null);
                    handlePlayTrack(track);
                  }}
                  className="min-h-[50px] px-[14px] rounded-[14px] bg-control text-ink text-[15px] font-medium flex items-center gap-[12px]"
                >
                  <Play className="w-5 h-5 text-accent" />
                  Play now
                </button>
              )}

              {queueItem && (
                <>
                  <button
                    onClick={() => {
                      setActionMenuTrack(null);
                      handlePlayNextQueueItem(queueItem);
                    }}
                    className="min-h-[50px] px-[14px] rounded-[14px] bg-control text-ink text-[15px] font-medium flex items-center gap-[12px]"
                  >
                    <SkipForward className="w-5 h-5 text-accent" />
                    Play next
                  </button>

                  <button
                    onClick={() => {
                      setActionMenuTrack(null);
                      handleToggleLock(queueItem);
                    }}
                    className="min-h-[50px] px-[14px] rounded-[14px] bg-control text-ink text-[15px] font-medium flex items-center gap-[12px]"
                  >
                    {queueItem.locked ? (
                      <>
                        <Unlock className="w-5 h-5 text-accent" />
                        Unlock
                      </>
                    ) : (
                      <>
                        <Lock className="w-5 h-5 text-accent" />
                        Lock in place
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setActionMenuTrack(null);
                      handleRemoveQueueItem(queueItem);
                    }}
                    className="min-h-[50px] px-[14px] rounded-[14px] bg-control text-danger text-[15px] font-medium flex items-center gap-[12px]"
                  >
                    <Trash2 className="w-5 h-5" />
                    Remove from Up Next
                  </button>
                </>
              )}

              {track && (
                <button
                  onClick={() => {
                    setActionMenuTrack(null);
                    openWhyFor({ track, queueItem });
                  }}
                  className="min-h-[50px] px-[14px] rounded-[14px] bg-control text-ink text-[15px] font-medium flex items-center gap-[12px]"
                >
                  <HelpCircle className="w-5 h-5 text-muted" />
                  Why this song?
                </button>
              )}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
