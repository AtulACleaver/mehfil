"use client";

import { Globe } from "lucide-react";

function GitHubMark({ className = "w-[13px] h-[13px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.69-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.41-5.27 5.69.41.36.78 1.07.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function AuthorFooter({
  variant = "inline",
  appVersion,
}: {
  variant?: "bar" | "inline";
  appVersion?: string;
}) {
  const links = (
    <div className="flex items-center gap-[10px] flex-wrap justify-center">
      <span
        title="Atul Anand"
        className="inline-flex items-center justify-center px-[7px] py-[2px] rounded-full bg-white/[0.07] border border-white/[0.08] text-[11px] font-bold tracking-[0.08em] text-ink-2"
      >
        AA
      </span>
      <span className="text-white/20" aria-hidden="true">
        ·
      </span>
      <a
        href="https://atulanand.co"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-[5px] text-[12px] font-medium text-muted hover:text-ink transition-colors"
      >
        <Globe className="w-[13px] h-[13px] opacity-80" strokeWidth={1.9} />
        atulanand.co
      </a>
      <span className="text-white/20" aria-hidden="true">
        ·
      </span>
      <a
        href="https://github.com/AtulACleaver"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-[5px] text-[12px] font-medium text-muted hover:text-ink transition-colors"
      >
        <GitHubMark className="w-[13px] h-[13px] opacity-80" />
        GitHub
      </a>
    </div>
  );

  if (variant === "bar") {
    return (
      <footer className="col-span-2 h-[34px] px-[22px] bg-field border-t border-white/[0.05] flex items-center justify-between text-[12px] text-faint shrink-0">
        <span>Mehfil{appVersion ? ` v${appVersion}` : ""} · Event DJ</span>
        {links}
      </footer>
    );
  }

  return (
    <div className="flex flex-col items-center gap-[6px] text-[12px] text-faint pt-2">
      {appVersion && <span>Mehfil v{appVersion} · Event DJ</span>}
      {links}
    </div>
  );
}
