"use client";

import { Track } from "@/lib/api";

const FALLBACK_SWATCHES = ["#8a3344", "#c47a2c", "#34507a", "#5e3d70", "#2f6b5a", "#9c5a2e"];

export function fallbackColorFor(seed: string | number): string {
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_SWATCHES[hash % FALLBACK_SWATCHES.length];
}

export function AlbumArt({
  src,
  alt,
  seed,
  className = "w-12 h-12 rounded-[8px]",
}: {
  src?: string | null;
  alt: string;
  seed?: string | number;
  className?: string;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        className={`object-cover shrink-0 bg-control ${className}`}
        draggable={false}
      />
    );
  }
  return (
    <div
      className={`shrink-0 flex items-center justify-center ${className}`}
      style={{ backgroundColor: fallbackColorFor(seed ?? alt) }}
      aria-label={alt}
    />
  );
}

export function PlaylistMosaic({
  tracks,
  fallbackImage,
  playlistName,
  className = "h-[150px] rounded-[14px]",
}: {
  tracks?: Track[];
  fallbackImage?: string | null;
  playlistName: string;
  className?: string;
}) {
  const artUrls = (tracks || [])
    .map((t) => t.album_art_url)
    .filter((u): u is string => Boolean(u));
  const uniqueUrls = Array.from(new Set(artUrls)).slice(0, 4);

  if (uniqueUrls.length >= 4) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 gap-[4px] overflow-hidden ${className}`}>
        {uniqueUrls.map((url, idx) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={idx}
            src={url}
            alt={playlistName}
            className="w-full h-full object-cover"
            draggable={false}
          />
        ))}
      </div>
    );
  }

  if (fallbackImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallbackImage}
        alt={playlistName}
        className={`w-full object-cover ${className}`}
        draggable={false}
      />
    );
  }

  return (
    <div className={`grid grid-cols-2 grid-rows-2 gap-[4px] overflow-hidden ${className}`}>
      <div style={{ backgroundColor: "#8a3344" }} />
      <div style={{ backgroundColor: "#c47a2c" }} />
      <div style={{ backgroundColor: "#34507a" }} />
      <div style={{ backgroundColor: "#5e3d70" }} />
    </div>
  );
}
