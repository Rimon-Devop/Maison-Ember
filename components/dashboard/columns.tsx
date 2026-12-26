"use client";

import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { scaleFor } from "@/features/reports/report";

export interface Column {
  key: string;
  /** Under the axis. */
  short: string;
  /** Read out with the value. */
  long: string;
  value: number;
}

/**
 * Columns for one measure over time. Pointing, touching or the arrow keys pick a column, and its
 * value stands above the plot, where a finger does not cover it.
 */
export function Columns({
  label,
  columns,
  format,
  axis,
  summary,
}: {
  label: string;
  columns: readonly Column[];
  format: (value: number) => string;
  axis: (value: number) => string;
  summary: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const active = picked === null ? null : (columns[picked] ?? null);
  const { low, high, ticks } = scaleFor(columns.map((column) => column.value));
  const top = (value: number) => ((high - value) / (high - low)) * 100;
  const band = 100 / columns.length;
  const every = Math.ceil(columns.length / 7);

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * columns.length);
    setPicked(Math.min(columns.length - 1, Math.max(0, index)));
  };
  const move = (event: KeyboardEvent) => {
    const at = picked ?? columns.length - 1;
    const next = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      Home: 0,
      End: columns.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(Math.min(columns.length - 1, Math.max(0, next)));
  };
  return (
    <div>
      <p className="mt-1 min-h-6 text-stone" data-testid="readout">
        {active ? (
          <>
            <strong className="font-semibold text-charcoal">{format(active.value)}</strong>{" "}
            {active.long}
          </>
        ) : (
          summary
        )}
      </p>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label}: choose a column to read it`}
        aria-valuemin={1}
        aria-valuemax={columns.length}
        aria-valuenow={(picked ?? columns.length - 1) + 1}
        aria-valuetext={active ? `${active.long}: ${format(active.value)}` : summary}
        className="relative mt-4 ml-14 h-44 touch-pan-y"
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={() => setPicked(null)}
        onKeyDown={move}
        onFocus={() => setPicked((current) => current ?? columns.length - 1)}
        onBlur={() => setPicked(null)}
      >
        <div aria-hidden="true">
          {ticks.map((tick) => (
            <div
              key={tick}
              className={`absolute inset-x-0 border-t ${tick === 0 ? "border-stone" : "border-hairline"}`}
              style={{ top: `${top(tick)}%` }}
            >
              <span className="absolute right-full -translate-y-1/2 pr-2 text-sm whitespace-nowrap text-stone tabular-nums">
                {axis(tick)}
              </span>
            </div>
          ))}
          {columns.map(({ key, value }, index) => (
            <span
              key={key}
              className={`absolute max-w-6 -translate-x-1/2 ${value < 0 ? "rounded-b-[4px]" : "rounded-t-[4px]"} ${picked === null || picked === index ? "bg-pine" : "bg-pine/45"}`}
              style={{
                left: `${band * (index + 0.5)}%`,
                width: `${band * 0.7}%`,
                top: `${Math.min(top(value), top(0))}%`,
                height: `${Math.abs(top(value) - top(0))}%`,
              }}
            />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-1 ml-14 h-6 text-sm text-stone">
        {columns.map(
          ({ key, short }, index) =>
            index % every === 0 && (
              <span
                key={key}
                className={`absolute -translate-x-1/2 whitespace-nowrap ${index % (every * 2) === 0 ? "" : "max-sm:hidden"}`}
                style={{ left: `${band * (index + 0.5)}%` }}
              >
                {short}
              </span>
            ),
        )}
      </div>
    </div>
  );
}
