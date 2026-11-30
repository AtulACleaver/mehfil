"use client";

import { motion } from "motion/react";
import { Play, User } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { AlbumArt, PlaylistMosaic } from "@/components/common/AlbumArt";
import { AuthorFooter } from "@/components/common/AuthorFooter";

export function Home({ ctrl }: { ctrl: MehfilController }) {
  const {
    caps,
    playlists,
    playlistTracksMap,
    activePlaylist,
    session,
    busy,
    setStartingPlaylistId,
    setMoodSheetMode,
    setActiveSheet,
    setActiveTab,
    handleLoadDemo,
    handleConnectSpotify,
  } = ctrl;

  const otherPlaylists = playlists.filter((p) => p.id !== activePlaylist?.id);

  const openStartMood = (playlistId: number) => {
    setStartingPlaylistId(playlistId);
    setMoodSheetMode("start");
    setActiveSheet("mood");
  };

  return (
    <div className="flex flex-col h-full pt-safe">
      {/* Header */}
      <div className="px-[20px] lg:px-[34px] pt-[14px] pb-[12px] flex items-center justify-between shrink-0">
        <h1 className="font-display text-[40px] leading-none text-ink tracking-[-0.01em]">
          Tonight
        </h1>
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={() => setActiveSheet("settings")}
          aria-label="Open Settings"
          className="w-[44px] h-[44px] -mr-[5px] flex items-center justify-center rounded-full"
        >
          <span className="w-[34px] h-[34px] rounded-full bg-control flex items-center justify-center text-ink-2 border border-line">
            <User className="w-[17px] h-[17px]" strokeWidth={1.85} />
          </span>
        </motion.button>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 scroll-y px-[20px] lg:px-[34px] pb-[180px] lg:pb-[40px] space-y-[22px]">
        {activePlaylist ? (
          <div className="bg-raised rounded-[22px] p-[14px] flex flex-col gap-[14px]">
            <PlaylistMosaic
              tracks={playlistTracksMap[activePlaylist.id]}
              fallbackImage={activePlaylist.image_url}
              playlistName={activePlaylist.name}
            />
            <div className="flex items-center justify-between gap-[10px]">
              <div className="min-w-0">
                <h2 className="text-[18px] font-semibold text-ink truncate leading-tight">
                  {activePlaylist.name}
                </h2>
                <p className="text-[14px] text-muted mt-[3px] truncate">
                  {activePlaylist.track_count} songs · starts {session?.mood_preset || "Calm & Elegant"}
                </p>
              </div>
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={() => openStartMood(activePlaylist.id)}
                aria-label={`Start ${activePlaylist.name}`}
                className="w-[52px] h-[52px] rounded-full bg-accent hover:bg-accent-hover text-on-accent flex items-center justify-center shrink-0"
              >
                <Play className="w-[22px] h-[22px] ml-[2px] fill-current" strokeWidth={1.75} />
              </motion.button>
            </div>
          </div>
        ) : (
          <div className="bg-raised rounded-[22px] p-[18px] flex flex-col gap-[16px]">
            <div className="grid grid-cols-2 grid-rows-2 gap-[4px] h-[132px] rounded-[14px] overflow-hidden">
              <div style={{ backgroundColor: "#8a3344" }} />
              <div style={{ backgroundColor: "#c47a2c" }} />
              <div style={{ backgroundColor: "#34507a" }} />
              <div style={{ backgroundColor: "#5e3d70" }} />
            </div>
            <div>
              <h2 className="font-display text-[28px] leading-tight text-ink">
                Ready for tonight
              </h2>
              <p className="text-[14px] text-muted mt-1">
                Connect your Spotify playlist or try the 25th Anniversary classics right away.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-[10px]">
              {!caps?.spotify_connected ? (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={handleConnectSpotify}
                  className="flex-1 min-h-[48px] rounded-full bg-accent hover:bg-accent-hover text-on-accent font-semibold text-[15px] px-5"
                >
                  Connect Spotify
                </motion.button>
              ) : (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setActiveTab("library")}
                  className="flex-1 min-h-[48px] rounded-full bg-accent hover:bg-accent-hover text-on-accent font-semibold text-[15px] px-5"
                >
                  Pick a Spotify Playlist
                </motion.button>
              )}
              <motion.button
                whileTap={{ scale: 0.96 }}
                disabled={busy}
                onClick={async () => {
                  const pl = await handleLoadDemo();
                  if (pl) openStartMood(pl.id);
                }}
                className="flex-1 min-h-[48px] rounded-full bg-control text-ink font-semibold text-[15px] px-5 disabled:opacity-50"
              >
                Try Demo Playlist
              </motion.button>
            </div>
          </div>
        )}

        {/* Start something new */}
        <section className="flex flex-col gap-[4px]">
          <div className="flex items-baseline justify-between pb-[6px]">
            <h3 className="text-[19px] font-semibold text-ink">Start something new</h3>
            <button
              onClick={() => setActiveTab("library")}
              className="min-h-[44px] flex items-center text-[14px] font-medium text-accent hover:text-accent-hover"
            >
              See all
            </button>
          </div>

          {otherPlaylists.length > 0 ? (
            otherPlaylists.map((pl) => (
              <motion.button
                key={pl.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => openStartMood(pl.id)}
                className="w-full min-h-[64px] py-[8px] flex items-center gap-[12px] border-b border-line text-left"
              >
                <AlbumArt
                  src={pl.image_url || playlistTracksMap[pl.id]?.[0]?.album_art_url}
                  alt={pl.name}
                  seed={pl.id}
                  className="w-[48px] h-[48px] rounded-[8px]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium text-ink truncate">{pl.name}</p>
                  <p className="text-[13px] text-muted mt-[2px]">
                    {pl.source === "demo" ? "Demo" : "Spotify"} · {pl.track_count} songs
                  </p>
                </div>
              </motion.button>
            ))
          ) : (
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab("library")}
              className="w-full min-h-[64px] py-[8px] flex items-center gap-[12px] border-b border-line text-left"
            >
              <div className="w-[48px] h-[48px] rounded-[8px] bg-control shrink-0 flex items-center justify-center text-accent font-display text-[22px]">
                +
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-medium text-ink">
                  {caps?.spotify_connected ? "Import another Spotify playlist" : "Connect Spotify or load Demo"}
                </p>
                <p className="text-[13px] text-muted mt-[2px]">Browse your playlists in Library</p>
              </div>
            </motion.button>
          )}
        </section>

        <AuthorFooter appVersion={caps?.version} />
      </div>
    </div>
  );
}
