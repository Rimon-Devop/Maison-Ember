import { msg, t } from "@/lib/words";

export interface Service {
  /** 0 = Sunday */
  day: number;
  /** Minutes after local midnight */
  start: number;
  end: number;
}

export const DAY_NAMES = [
  msg("Sunday"),
  msg("Monday"),
  msg("Tuesday"),
  msg("Wednesday"),
  msg("Thursday"),
  msg("Friday"),
  msg("Saturday"),
] as const;
/** The week as guests read it, starting on Monday. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

const two = (value: number) => String(value).padStart(2, "0");
/** 1050 becomes 17:30, and the end of the day becomes 00:00. */
export const toClock = (minute: number) =>
  `${two(Math.floor(minute / 60) % 24)}:${two(minute % 60)}`;

/** Reads a time field. As a closing time, 00:00 means the end of that day. */
export function fromClock(value: string, closing = false): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  if (!match) return null;
  const minute = Number(match[1]) * 60 + Number(match[2]);
  return closing && minute === 0 ? 1440 : minute;
}

export function timesOn(hours: readonly Service[], day: number): string {
  return hours
    .filter((service) => service.day === day)
    .toSorted((a, b) => a.start - b.start)
    .map((service) =>
      t("{start} to {end}", { start: toClock(service.start), end: toClock(service.end) }),
    )
    .join(` ${t("and")} `);
}

/** One line per run of days with the same times, such as "Wednesday to Sunday, 17:30 to 22:30". */
export function describeHours(hours: readonly Service[]): string[] {
  const runs: { days: number[]; times: string }[] = [];
  let previous: { days: number[]; times: string } | undefined;
  for (const day of WEEK) {
    const times = timesOn(hours, day);
    if (previous && times && previous.times === times) previous.days.push(day);
    else {
      previous = { days: [day], times };
      if (times) runs.push(previous);
    }
  }
  return runs.map(({ days, times }) => {
    const names = days.map((day) => t(DAY_NAMES[day]!));
    const span =
      names.length > 2
        ? t("{from} to {until}", { from: names[0]!, until: names.at(-1)! })
        : names.join(` ${t("and")} `);
    return `${span}, ${times}`;
  });
}

/** Today's weekday and time at the restaurant. */
export function localNow(timeZone: string, now: Date): { day: number; time: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return {
    day: DAY_NAMES.findIndex((name) => name === part("weekday")),
    time: `${part("hour")}:${part("minute")}`,
  };
}
