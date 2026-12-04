import type { Band } from "./types";

export const BANDS: Record<Band, { label: string; range: string; does: string }> = {
  tip: { label: "Tip", range: "1–3", does: "Mentions it and lets them carry on" },
  warn: { label: "Warn", range: "4–7", does: "Warns and asks them to confirm" },
  stop: { label: "Stop", range: "8–10", does: "Stops them until they give a reason" },
};

export function bandOf(priority: number): Band {
  if (priority <= 3) return "tip";
  if (priority <= 7) return "warn";
  return "stop";
}

/** Text and surface classes per band, using the theme's tip / warn / stop colours. */
export const BAND_CLASS: Record<Band, { text: string; soft: string; solid: string; ring: string }> = {
  tip: { text: "text-tip", soft: "bg-tip/10 text-[#5f5f5b]", solid: "bg-tip text-white", ring: "ring-tip/40" },
  warn: { text: "text-warn", soft: "bg-warn/10 text-warn", solid: "bg-warn text-white", ring: "ring-warn/40" },
  stop: { text: "text-stop", soft: "bg-stop/10 text-stop", solid: "bg-stop text-white", ring: "ring-stop/40" },
};
