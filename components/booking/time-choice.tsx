import type { Time } from "@/lib/api/bookings";

/** Start times as large radio buttons. Full times stay visible and cannot be chosen. */
export function TimeChoice({
  times,
  value,
  onChange,
  legend = "Start time",
}: {
  times: readonly Time[];
  value: string | null;
  onChange: (startsAt: string) => void;
  legend?: string;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2.5 sm:gap-3">
        {times.map(({ startsAt, label, available }) => (
          <label
            key={startsAt}
            className={`relative flex min-h-13.5 items-center justify-center rounded-control border border-stone px-1 text-center text-lg tabular-nums has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-charcoal ${
              available
                ? "cursor-pointer bg-bone font-semibold hover:border-charcoal has-checked:bg-charcoal has-checked:text-bone"
                : "border-dashed text-ink-soft"
            }`}
          >
            <input
              type="radio"
              name="time"
              value={startsAt}
              disabled={!available}
              checked={value === startsAt}
              onChange={() => onChange(startsAt)}
              className="absolute inset-0 cursor-[inherit] opacity-0"
            />
            <span className={available ? "" : "line-through"}>{label}</span>
            {!available && <span className="sr-only">, full</span>}
          </label>
        ))}
      </div>
      {times.some((time) => !time.available) && <p className="mt-4">Crossed-out times are full.</p>}
    </fieldset>
  );
}

export const NO_TIMES: Record<string, string> = {
  closed: "The restaurant is closed on this day.",
  closed_that_day: "The restaurant is closed on this date.",
  too_late: "It is too late to book online for this day.",
  no_tables: "Online booking for this restaurant is not available yet.",
  full: "No tables match this date and party size.",
};
