"use client";

import { useMehfil } from "@/app/hooks/useMehfil";
import { AppShell } from "@/components/shell/AppShell";
import { DJToast } from "@/components/toast/DJToast";
import { MoodSheet } from "@/components/sheets/MoodSheet";
import { UpNextSheet } from "@/components/sheets/UpNextSheet";
import { WhySheet } from "@/components/sheets/WhySheet";
import { SpeakerSheet } from "@/components/sheets/SpeakerSheet";
import { SettingsSheet } from "@/components/sheets/SettingsSheet";
import { TrackActionSheet } from "@/components/sheets/TrackActionSheet";
import { TakeoverModal } from "@/components/modals/TakeoverModal";

export default function MehfilPage() {
  const ctrl = useMehfil();

  return (
    <>
      <DJToast
        toast={ctrl.toastQueue[0]}
        onDismiss={ctrl.dismissCurrentToast}
        onTap={ctrl.openWhyFromToast}
      />

      <AppShell ctrl={ctrl} />

      <MoodSheet ctrl={ctrl} />
      <UpNextSheet ctrl={ctrl} />
      <WhySheet ctrl={ctrl} />
      <SpeakerSheet ctrl={ctrl} />
      <SettingsSheet ctrl={ctrl} />
      <TrackActionSheet ctrl={ctrl} />

      <TakeoverModal ctrl={ctrl} />
    </>
  );
}
