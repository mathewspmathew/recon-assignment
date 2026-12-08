"use client";

import { RulerSlider } from "@/components/motion/range-slider-ruler";
import { BAND_CLASS, BANDS, bandOf } from "@/lib/priority";
import type { Band } from "@/lib/types";
import { cn } from "@/lib/utils";

const ORDER: Band[] = ["tip", "warn", "stop", "block"];

/**
 * The one bold element in the product: priority as a physical scale.
 * The beUI ruler scrolls under a fixed needle; above it, the four bands show
 * what this number makes Recon do, and the current band lights up.
 */
export function PriorityRuler({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const band = bandOf(value);
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-sm text-muted-foreground">Priority</p>
          <p className="mt-1 flex items-baseline gap-3">
            <span className={cn("tabular text-[56px] leading-none tracking-[-0.03em] transition-colors", BAND_CLASS[band].text)}>
              {value}
            </span>
            <span className="text-[15px] text-foreground">{BANDS[band].does}</span>
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-[3fr_4fr_2fr_1fr] gap-1.5" aria-hidden>
        {ORDER.map((b) => (
          <div
            key={b}
            className={cn(
              "rounded-lg px-3 py-2 text-xs transition-colors",
              b === band ? BAND_CLASS[b].solid : "bg-muted text-muted-foreground",
            )}
          >
            <span className="font-medium">{BANDS[b].label}</span> <span className="opacity-80">{BANDS[b].range}</span>
          </div>
        ))}
      </div>

      <RulerSlider
        className="mt-3"
        min={1}
        max={10}
        step={1}
        gap={34}
        majorEvery={1}
        value={value}
        onValueChange={onChange}
        aria-label="Priority from 1 to 10"
        formatValueText={(v) => `Priority ${v}, ${BANDS[bandOf(v)].label}`}
      />
    </div>
  );
}
