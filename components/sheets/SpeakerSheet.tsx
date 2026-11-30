"use client";

import { Drawer } from "vaul";
import { motion } from "motion/react";
import { Check, Laptop, RefreshCw, Smartphone, Speaker, Tablet } from "lucide-react";
import { formatDeviceLabel, MehfilController } from "@/app/hooks/useMehfil";
import { SpotifyDevice } from "@/lib/api";

function DeviceIcon({ type }: { type: string }) {
  const t = type.toLowerCase();
  if (t === "smartphone") return <Smartphone className="w-5 h-5" strokeWidth={1.85} />;
  if (t === "tablet") return <Tablet className="w-5 h-5" strokeWidth={1.85} />;
  if (t === "computer") return <Laptop className="w-5 h-5" strokeWidth={1.85} />;
  return <Speaker className="w-5 h-5" strokeWidth={1.85} />;
}

export function SpeakerSheet({ ctrl }: { ctrl: MehfilController }) {
  const {
    activeSheet,
    setActiveSheet,
    caps,
    devices,
    browserDeviceId,
    playback,
    formFactor,
    isMobileOrTablet,
    speakerWakeMode,
    setSpeakerWakeMode,
    busy,
    refreshDevices,
    handleSelectDevice,
    handleLoadDemo,
  } = ctrl;

  const open = activeSheet === "speaker";
  const allDevices: SpotifyDevice[] = [...devices];
  if (browserDeviceId && !allDevices.some((d) => d.id === browserDeviceId)) {
    allDevices.unshift({
      id: browserDeviceId,
      name: "Mehfil Console (Browser)",
      type: "Computer",
      is_active: true,
      volume_percent: 85,
      supports_volume: true,
    });
  }

  const showWakeSpotify = speakerWakeMode || allDevices.length === 0;

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setSpeakerWakeMode(false);
          setActiveSheet(null);
        }
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] bg-sheet rounded-t-[28px] outline-none pb-safe">
          <div className="px-[20px] pt-[10px] pb-[26px] flex flex-col gap-[18px]">
            <div className="flex justify-center">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>

            <div className="flex items-center justify-between">
              <Drawer.Title className="font-display text-[30px] leading-none text-ink">
                Play on
              </Drawer.Title>
              <button
                type="button"
                onClick={refreshDevices}
                aria-label="Refresh speakers"
                className="w-[44px] h-[44px] rounded-full bg-control text-ink-2 flex items-center justify-center"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {showWakeSpotify ? (
              <div className="bg-control rounded-[20px] p-[18px] flex flex-col gap-[12px]">
                <p className="text-[16px] font-semibold text-ink">
                  {isMobileOrTablet ? "Wake Spotify first" : "No speaker active yet"}
                </p>
                <p className="text-[14px] text-muted leading-relaxed">
                  {isMobileOrTablet
                    ? "Mobile devices put the Spotify app to sleep when it hasn't been opened recently. Tap below to open Spotify once, then switch back to Mehfil—music will start automatically."
                    : caps?.spotify_connected
                    ? "Open Spotify on this computer (or tap Refresh once the browser player finishes connecting) to pick a speaker."
                    : "Connect Spotify in Settings, open Spotify on your computer, or try Demo Mode right now."}
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setSpeakerWakeMode(true);
                    window.location.href = "spotify:";
                  }}
                  className="h-[52px] rounded-full bg-accent text-on-accent font-bold text-[15px]"
                >
                  {isMobileOrTablet ? "Wake Spotify" : "Open Spotify App"}
                </motion.button>
                {allDevices.length > 0 && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setSpeakerWakeMode(false)}
                    className="h-[46px] rounded-full bg-white/10 hover:bg-white/15 text-ink font-semibold text-[14px]"
                  >
                    Choose another active speaker ({allDevices.length})
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  disabled={busy}
                  onClick={async () => {
                    setSpeakerWakeMode(false);
                    setActiveSheet(null);
                    await handleLoadDemo();
                  }}
                  className="h-[46px] rounded-full bg-white/10 hover:bg-white/15 text-ink font-semibold text-[14px] disabled:opacity-50"
                >
                  Try Demo Mode instead
                </motion.button>
              </div>
            ) : (
              <div className="flex flex-col gap-[8px]">
                {allDevices.map((dev) => {
                  const selected =
                    playback?.device_id === dev.id ||
                    (!playback?.device_id && dev.is_active);
                  const label = formatDeviceLabel(dev, formFactor);
                  return (
                    <motion.button
                      key={dev.id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => handleSelectDevice(dev)}
                      className={`min-h-[56px] px-[16px] rounded-[16px] flex items-center gap-[12px] text-left border ${
                        selected
                          ? "bg-accent-soft border-accent text-accent-soft-ink"
                          : "bg-control border-transparent text-ink"
                      }`}
                    >
                      <DeviceIcon type={dev.type} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold truncate">{label}</p>
                        <p className="text-[12px] text-muted">
                          {dev.supports_volume === false ? "Volume controlled on device" : dev.type}
                        </p>
                      </div>
                      {selected && <Check className="w-5 h-5 text-accent shrink-0" />}
                    </motion.button>
                  );
                })}
              </div>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
