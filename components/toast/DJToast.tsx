"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { DJToastItem } from "@/app/hooks/useMehfil";

export function DJToast({
  toast,
  onDismiss,
  onTap,
}: {
  toast: DJToastItem | undefined;
  onDismiss: () => void;
  onTap: (toast: DJToastItem) => void;
}) {
  const [expiredUndoId, setExpiredUndoId] = useState<string | null>(null);
  const undoVisible = Boolean(toast && expiredUndoId !== toast.id);

  useEffect(() => {
    if (!toast) return;
    const hideTimer = setTimeout(() => {
      onDismiss();
    }, 4000);
    const undoTimer = setTimeout(() => {
      setExpiredUndoId(toast.id);
    }, 5000);
    return () => {
      clearTimeout(hideTimer);
      clearTimeout(undoTimer);
    };
  }, [toast, onDismiss]);

  return (
    <div className="pointer-events-none fixed top-0 left-0 right-0 z-[70] pt-safe flex justify-center px-[14px]">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            drag="y"
            dragConstraints={{ top: -80, bottom: 0 }}
            dragElastic={0.3}
            onDragEnd={(_, info) => {
              if (info.offset.y < -25 || info.velocity.y < -250) {
                onDismiss();
              }
            }}
            onClick={() => onTap(toast)}
            className="pointer-events-auto mt-2 w-full max-w-[440px] rounded-[22px] px-[14px] py-[11px] flex items-center gap-[11px] border border-white/[0.08] cursor-pointer"
            style={{
              background: "rgba(36, 28, 40, 0.94)",
              backdropFilter: "blur(14px)",
              boxShadow: "var(--shadow-toast)",
            }}
          >
            <span className="w-[9px] h-[9px] rounded-full bg-accent shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold text-ink truncate leading-tight">
                {toast.title}
              </p>
              <p className="text-[12px] text-muted truncate leading-tight mt-[2px]">
                {toast.subtitle}
              </p>
            </div>
            {toast.onUndo && undoVisible && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await toast.onUndo?.();
                  onDismiss();
                }}
                className="min-h-[36px] px-2 text-[13px] font-semibold text-accent hover:text-accent-hover shrink-0"
              >
                Undo
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
