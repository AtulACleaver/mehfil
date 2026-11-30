"use client";

import { motion } from "motion/react";
import { MehfilController } from "@/app/hooks/useMehfil";

export function TakeoverModal({ ctrl }: { ctrl: MehfilController }) {
  const { takeoverDevice, handleTakeOverParty, handleJustWatch } = ctrl;
  if (!takeoverDevice) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-[20px]">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-[360px] bg-sheet border border-line rounded-[24px] p-[22px] flex flex-col gap-[14px]"
        style={{ boxShadow: "var(--shadow-toast)" }}
      >
        <h2 className="font-display text-[30px] leading-tight text-ink">
          Take over the party?
        </h2>
        <p className="text-[14px] text-muted leading-relaxed">
          Mehfil is currently playing on <span className="text-ink font-medium">{takeoverDevice.name}</span>. Move control and audio to this device?
        </p>
        <div className="grid grid-cols-2 gap-[8px] pt-2">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handleJustWatch}
            className="h-[46px] rounded-full bg-control text-ink text-[15px] font-semibold"
          >
            Just watch
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handleTakeOverParty}
            className="h-[46px] rounded-full bg-accent text-on-accent text-[15px] font-bold"
          >
            Take over
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}
