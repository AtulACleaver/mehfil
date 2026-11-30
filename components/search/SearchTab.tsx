"use client";

import { useMemo, useState } from "react";
import { Search as SearchIcon, X } from "lucide-react";
import { MehfilController } from "@/app/hooks/useMehfil";
import { Track } from "@/lib/api";
import { TrackRowWithLongPress } from "@/components/library/Library";

export function SearchTab({ ctrl }: { ctrl: MehfilController }) {
  const {
    activePlaylist,
    playlistTracksMap,
    setActionMenuTrack,
    handlePlayTrack,
  } = ctrl;

  const [query, setQuery] = useState("");

  const allTracks = useMemo(() => {
    const activeTracks = activePlaylist ? playlistTracksMap[activePlaylist.id] || [] : [];
    const seen = new Set(activeTracks.map((t) => t.id));
    const extras: Track[] = [];
    Object.values(playlistTracksMap).forEach((list) => {
      list.forEach((t) => {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          extras.push(t);
        }
      });
    });
    return [...activeTracks, ...extras];
  }, [activePlaylist, playlistTracksMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allTracks;
    return allTracks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.artists.some((a) => a.toLowerCase().includes(q)) ||
        t.album_name.toLowerCase().includes(q)
    );
  }, [allTracks, query]);

  return (
    <div className="flex flex-col h-full pt-safe">
      <div className="px-[20px] lg:px-[34px] pt-[14px] pb-[12px] shrink-0 space-y-[14px]">
        <h1 className="font-display text-[40px] leading-none text-ink tracking-[-0.01em]">
          Search
        </h1>
        <div className="h-[48px] rounded-[24px] bg-field border border-white/[0.12] px-[16px] flex items-center gap-[10px]">
          <SearchIcon className="w-[18px] h-[18px] text-faint shrink-0" strokeWidth={2} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a song or artist…"
            className="flex-1 bg-transparent text-[16px] text-ink placeholder:text-faint focus:outline-none min-w-0"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="w-[36px] h-[36px] flex items-center justify-center text-muted"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 scroll-y px-[20px] lg:px-[34px] pb-[180px] lg:pb-[40px]">
        {filtered.length === 0 ? (
          <p className="text-[14px] text-muted pt-6 text-center">
            {allTracks.length === 0 ? "Import a playlist in Library first." : "No matching songs."}
          </p>
        ) : (
          filtered.map((tr) => (
            <TrackRowWithLongPress
              key={tr.id}
              track={tr}
              onTap={() => handlePlayTrack(tr)}
              onLongPress={() => setActionMenuTrack({ track: tr })}
            />
          ))
        )}
      </div>
    </div>
  );
}
