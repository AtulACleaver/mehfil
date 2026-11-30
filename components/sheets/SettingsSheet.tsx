"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";

export function SettingsSheet({ ctrl }: { ctrl: MehfilController }) {
  const {
    activeSheet,
    setActiveSheet,
    caps,
    session,
    busy,
    handleConnectSpotify,
    handleLogoutSpotify,
    handleLoadDemo,
    handleUpdateSettings,
  } = ctrl;

  const open = activeSheet === "settings";
  const [copiedUri, setCopiedUri] = useState(false);

  const copyRedirectUri = async () => {
    if (!caps?.spotify_redirect_uri) return;
    try {
      await navigator.clipboard.writeText(caps.spotify_redirect_uri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && setActiveSheet(null)}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-[540px] max-h-[88dvh] bg-sheet rounded-t-[28px] outline-none pb-safe flex flex-col">
          <div className="px-[20px] pt-[10px] pb-[28px] flex flex-col gap-[22px] scroll-y">
            <div className="flex justify-center shrink-0">
              <span className="w-[38px] h-[5px] rounded-full bg-[rgba(244,236,226,0.3)]" />
            </div>

            <Drawer.Title className="font-display text-[32px] leading-none text-ink">
              Settings
            </Drawer.Title>

            {/* Spotify account */}
            <section className="bg-card rounded-[20px] p-[16px] flex flex-col gap-[12px]">
              <span className="text-[12px] font-bold tracking-[0.12em] uppercase text-faint">
                Spotify Account
              </span>
              {caps?.spotify_connected ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-semibold text-ink">
                      {caps.spotify_user || "Connected"}
                    </p>
                    <p className="text-[13px] text-muted">Spotify Premium connected</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleConnectSpotify}
                      className="min-h-[44px] px-3 rounded-full bg-control text-ink text-[13px] font-medium"
                    >
                      Reconnect
                    </button>
                    <button
                      onClick={handleLogoutSpotify}
                      className="min-h-[44px] px-3 rounded-full bg-control text-danger text-[13px] font-medium"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[14px] text-muted">Not connected</p>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    onClick={handleConnectSpotify}
                    className="min-h-[44px] px-4 rounded-full bg-accent text-on-accent text-[14px] font-semibold"
                  >
                    Connect Spotify
                  </motion.button>
                </div>
              )}

              {caps?.spotify_redirect_uri && (
                <div className="pt-[10px] border-t border-white/[0.06] flex flex-col gap-[6px]">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
                    Spotify Redirect URI for this URL
                  </span>
                  <div className="flex items-center gap-[8px]">
                    <code className="flex-1 min-w-0 truncate rounded-[10px] bg-control px-[10px] py-[8px] text-[12px] text-ink-2">
                      {caps.spotify_redirect_uri}
                    </code>
                    <button
                      type="button"
                      onClick={copyRedirectUri}
                      className="min-h-[36px] px-[10px] rounded-[10px] bg-control hover:bg-white/10 text-ink text-[12px] font-semibold flex items-center gap-[5px] shrink-0"
                    >
                      {copiedUri ? (
                        <>
                          <Check className="w-[14px] h-[14px] text-accent" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-[14px] h-[14px]" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">
                    Add this exact URL under Spotify Developer Dashboard → Settings → Redirect URIs.
                  </p>
                </div>
              )}
            </section>

            {/* Transitions & Intro rules */}
            {session && (
              <section className="bg-card rounded-[20px] p-[16px] flex flex-col gap-[14px]">
                <span className="text-[12px] font-bold tracking-[0.12em] uppercase text-faint">
                  Transitions
                </span>

                <div>
                  <p className="text-[14px] font-medium text-ink mb-[8px]">Pre-vocal intro skip</p>
                  <div className="grid grid-cols-3 gap-[8px]">
                    {(["auto", "on", "off"] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => handleUpdateSettings({ skip_long_intros: mode })}
                        className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold uppercase ${
                          session.skip_long_intros === mode
                            ? "bg-accent-soft border border-accent text-accent-soft-ink"
                            : "bg-control text-muted"
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between min-h-[44px]">
                  <span className="text-[14px] text-ink">Smart outro trim</span>
                  <button
                    onClick={() =>
                      handleUpdateSettings({
                        outro_handling: session.outro_handling === "smart" ? "full" : "smart",
                      })
                    }
                    className={`min-h-[38px] px-4 rounded-full text-[13px] font-semibold ${
                      session.outro_handling === "smart"
                        ? "bg-accent text-on-accent"
                        : "bg-control text-muted"
                    }`}
                  >
                    {session.outro_handling === "smart" ? "On" : "Full outro"}
                  </button>
                </div>

                <div className="flex items-center justify-between min-h-[44px]">
                  <span className="text-[14px] text-ink">Mehfil AI sequencing</span>
                  <button
                    onClick={() => handleUpdateSettings({ ai_enabled: !session.ai_enabled })}
                    className={`min-h-[38px] px-4 rounded-full text-[13px] font-semibold ${
                      session.ai_enabled ? "bg-accent text-on-accent" : "bg-control text-muted"
                    }`}
                  >
                    {session.ai_enabled ? "On" : "Off"}
                  </button>
                </div>
              </section>
            )}

            {/* Demo Mode & AI info */}
            <section className="bg-card rounded-[20px] p-[16px] flex flex-col gap-[12px]">
              <span className="text-[12px] font-bold tracking-[0.12em] uppercase text-faint">
                Engine & Demo
              </span>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-medium text-ink">25th Anniversary Demo</p>
                  <p className="text-[12px] text-muted">Simulated playback for testing</p>
                </div>
                <button
                  disabled={busy}
                  onClick={async () => {
                    await handleLoadDemo();
                    setActiveSheet(null);
                  }}
                  className="min-h-[44px] px-4 rounded-full bg-control text-ink text-[13px] font-semibold disabled:opacity-50"
                >
                  Load Demo
                </button>
              </div>
              <div className="pt-2 border-t border-line text-[13px] text-muted flex justify-between">
                <span>AI Mood & Analysis</span>
                <span className="text-ink">{caps?.llm_configured ? "Gemini AI" : "Built-in"}</span>
              </div>
              <div className="text-[13px] text-muted flex justify-between">
                <span>Storage</span>
                <span className="text-ink">
                  {caps?.persistence_mode === "postgres"
                    ? "Postgres (Persistent)"
                    : caps?.persistence_mode === "local_sqlite"
                    ? "Local SQLite"
                    : "Temporary"}
                </span>
              </div>
            </section>

            {/* About */}
            <div className="text-center text-[13px] text-faint pt-1">
              Mehfil v{caps?.version || "1.0"} · Event DJ
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
