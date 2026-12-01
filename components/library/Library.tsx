"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ChevronLeft, MoreHorizontal, Play, RefreshCw, Sparkles } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { Playlist, Track } from "@/lib/api";
import { AlbumArt } from "@/components/common/AlbumArt";

export function Library({ ctrl }: { ctrl: MehfilController }) {
  const {
    caps,
    playlists,
    remotePlaylists,
    playlistTracksMap,
    busy,
    setStartingPlaylistId,
    setMoodSheetMode,
    setActiveSheet,
    setActionMenuTrack,
    handleLoadDemo,
    handleConnectSpotify,
    handleImportSpotify,
    handleRefreshPlaylists,
    handlePlayTrack,
    fetchTracksForPlaylist,
  } = ctrl;

  const [inspectingPlaylist, setInspectingPlaylist] = useState<Playlist | null>(null);

  const openPlaylist = async (pl: Playlist) => {
    setInspectingPlaylist(pl);
    if (!playlistTracksMap[pl.id]) {
      await fetchTracksForPlaylist(pl.id);
    }
  };

  const startPlaylistWithMood = (plId: number) => {
    setStartingPlaylistId(plId);
    setMoodSheetMode("start");
    setActiveSheet("mood");
  };

  // Track inspection view for a selected playlist
  if (inspectingPlaylist) {
    const tracks: Track[] = playlistTracksMap[inspectingPlaylist.id] || [];
    return (
      <div className="flex flex-col h-full pt-safe">
        <div className="px-[20px] lg:px-[34px] pt-[12px] pb-[12px] flex items-center justify-between gap-2 shrink-0 border-b border-line">
          <button
            onClick={() => setInspectingPlaylist(null)}
            className="min-h-[44px] flex items-center gap-1 text-[15px] font-medium text-accent -ml-2 px-2"
          >
            <ChevronLeft className="w-5 h-5" strokeWidth={2} />
            Library
          </button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => startPlaylistWithMood(inspectingPlaylist.id)}
            className="min-h-[44px] px-4 rounded-full bg-accent text-on-accent text-[14px] font-semibold flex items-center gap-1.5"
          >
            <Play className="w-4 h-4 fill-current" />
            Start
          </motion.button>
        </div>

        <div className="flex-1 scroll-y px-[20px] lg:px-[34px] pt-[14px] pb-[180px] lg:pb-[40px]">
          <h2 className="font-display text-[32px] leading-tight text-ink">
            {inspectingPlaylist.name}
          </h2>
          <p className="text-[13px] text-muted mb-[14px]">
            {tracks.length} songs · Tap to play, hold for options
          </p>

          <div>
            {tracks.map((tr) => (
              <TrackRowWithLongPress
                key={tr.id}
                track={tr}
                onTap={() => handlePlayTrack(tr)}
                onLongPress={() => setActionMenuTrack({ track: tr })}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const importedSpotifyIds = new Set(playlists.map((p) => p.spotify_id).filter(Boolean));
  const unimportedRemote = remotePlaylists.filter((rp) => !importedSpotifyIds.has(rp.spotify_id));
  const hasDemo = playlists.some((p) => p.source === "demo");

  return (
    <div className="flex flex-col h-full pt-safe">
      <div className="px-[20px] lg:px-[34px] pt-[14px] pb-[12px] flex items-center justify-between shrink-0">
        <h1 className="font-display text-[40px] leading-none text-ink tracking-[-0.01em]">
          Library
        </h1>
        <motion.button
          whileTap={{ scale: 0.96 }}
          disabled={busy}
          onClick={handleRefreshPlaylists}
          aria-label="Refresh all playlists"
          className="min-h-[44px] px-[14px] rounded-full bg-control hover:bg-white/10 text-ink text-[14px] font-semibold flex items-center gap-[7px] disabled:opacity-60"
        >
          <RefreshCw className={`w-[15px] h-[15px] ${busy ? "animate-spin" : ""}`} strokeWidth={2} />
          Refresh
        </motion.button>
      </div>

      <div className="flex-1 scroll-y px-[20px] lg:px-[34px] pb-[180px] lg:pb-[40px] space-y-[24px]">
        {/* Spotify Connect banner if not connected */}
        {!caps?.spotify_connected && (
          <div className="bg-raised rounded-[22px] p-[16px] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-ink">Connect Spotify</p>
              <p className="text-[13px] text-muted mt-[2px]">
                Bring in your own playlists for live playback
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={handleConnectSpotify}
              className="min-h-[44px] px-4 rounded-full bg-accent text-on-accent text-[14px] font-semibold shrink-0"
            >
              Connect
            </motion.button>
          </div>
        )}

        {/* Ready playlists */}
        {playlists.length > 0 && (
          <section>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint mb-[8px]">
              Ready for tonight
            </h2>
            <div>
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="min-h-[64px] py-[8px] flex items-center gap-[12px] border-b border-line"
                >
                  <button
                    onClick={() => openPlaylist(pl)}
                    className="flex-1 min-w-0 flex items-center gap-[12px] text-left min-h-[48px]"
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
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    onClick={() => startPlaylistWithMood(pl.id)}
                    aria-label={`Start ${pl.name}`}
                    className="w-[44px] h-[44px] rounded-full bg-control text-accent flex items-center justify-center shrink-0"
                  >
                    <Play className="w-[18px] h-[18px] ml-[2px] fill-current" />
                  </motion.button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Demo row if not loaded yet */}
        {!hasDemo && (
          <section>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint mb-[8px]">
              Try without Spotify
            </h2>
            <motion.button
              whileTap={{ scale: 0.98 }}
              disabled={busy}
              onClick={async () => {
                const pl = await handleLoadDemo();
                if (pl) startPlaylistWithMood(pl.id);
              }}
              className="w-full min-h-[64px] py-[8px] flex items-center gap-[12px] border-b border-line text-left disabled:opacity-50"
            >
              <div className="w-[48px] h-[48px] rounded-[8px] bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-medium text-ink">25th Anniversary Classics</p>
                <p className="text-[13px] text-muted mt-[2px]">Demo · 20 songs</p>
              </div>
            </motion.button>
          </section>
        )}

        {/* Remote Spotify playlists ready to import */}
        {caps?.spotify_connected && unimportedRemote.length > 0 && (
          <section>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint mb-[8px]">
              From your Spotify
            </h2>
            <div>
              {unimportedRemote.map((rp) => (
                <motion.button
                  key={rp.spotify_id}
                  whileTap={{ scale: 0.98 }}
                  disabled={busy}
                  onClick={async () => {
                    const pl = await handleImportSpotify(rp.spotify_id, rp.name);
                    if (pl) startPlaylistWithMood(pl.id);
                  }}
                  className="w-full min-h-[64px] py-[8px] flex items-center gap-[12px] border-b border-line text-left disabled:opacity-50"
                >
                  <AlbumArt
                    src={rp.image_url}
                    alt={rp.name}
                    seed={rp.spotify_id}
                    className="w-[48px] h-[48px] rounded-[8px]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-medium text-ink truncate">{rp.name}</p>
                    <p className="text-[13px] text-muted mt-[2px]">
                      Spotify · {rp.track_count} songs · Tap to import
                    </p>
                  </div>
                </motion.button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export function TrackRowWithLongPress({
  track,
  onTap,
  onLongPress,
}: {
  track: Track;
  onTap: () => void;
  onLongPress: () => void;
}) {
  const [pressing, setPressing] = useState(false);

  return (
    <motion.div
      animate={{ scale: pressing ? 0.985 : 1 }}
      transition={{ duration: 0.12 }}
      onPointerDown={() => {
        setPressing(true);
        const t = setTimeout(() => {
          setPressing(false);
          onLongPress();
        }, 500);
        const clear = () => {
          clearTimeout(t);
          setPressing(false);
          window.removeEventListener("pointerup", clear);
          window.removeEventListener("pointercancel", clear);
          window.removeEventListener("pointermove", clearMove);
        };
        const clearMove = () => clear();
        window.addEventListener("pointerup", clear, { once: true });
        window.addEventListener("pointercancel", clear, { once: true });
        window.addEventListener("pointermove", clearMove, { once: true });
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onLongPress();
      }}
      onClick={onTap}
      className="min-h-[62px] py-[9px] flex items-center gap-[12px] border-b border-line cursor-pointer"
    >
      <AlbumArt
        src={track.album_art_url}
        alt={track.name}
        seed={track.id}
        className="w-[46px] h-[46px] rounded-[8px]"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink truncate">{track.name}</p>
        <p className="text-[13px] text-muted truncate mt-[2px]">
          {track.artists.join(", ")}
        </p>
      </div>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onLongPress();
        }}
        aria-label={`More actions for ${track.name}`}
        className="w-[44px] h-[44px] -mr-2 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-white/10 shrink-0"
      >
        <MoreHorizontal className="w-[18px] h-[18px]" />
      </button>
    </motion.div>
  );
}
