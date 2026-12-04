import { cn } from "@/lib/utils";

/** A plumb line: the mark for "keeping work true to what was decided". */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("h-6 w-6", className)}>
      <rect width="24" height="24" rx="7" fill="var(--pine)" />
      <path d="M12 4.5v9" stroke="#e8f0ea" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 13.5l-3.2 3.6a.6.6 0 0 0 .45 1h5.5a.6.6 0 0 0 .45-1z" fill="#e8f0ea" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[19px] tracking-[-0.02em] text-pine", className)}>
      <LogoMark />
      recon
    </span>
  );
}
