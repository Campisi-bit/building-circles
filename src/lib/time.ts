/** Weekday (0 = Sunday) and default start time for each sign-up slot. */
export const SLOT_SCHEDULE: Record<string, { weekday: number; time: string }> = {
  mon_eve: { weekday: 1, time: "19:00" },
  tue_eve: { weekday: 2, time: "19:00" },
  wed_eve: { weekday: 3, time: "19:00" },
  thu_eve: { weekday: 4, time: "19:00" },
  fri_eve: { weekday: 5, time: "19:00" },
  sat_morn: { weekday: 6, time: "10:00" },
  sat_aft: { weekday: 6, time: "14:00" },
  sun_morn: { weekday: 0, time: "10:00" },
  sun_aft: { weekday: 0, time: "14:00" },
};

/** Offset of `timeZone` from UTC at `date`, in minutes (e.g. -420 for Denver in winter). */
function offsetMinutes(date: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** The instant when the wall clock in `timeZone` reads `date` (YYYY-MM-DD) at `time` (HH:MM). */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes handle the hour around daylight-saving changes.
  let utc = guess - offsetMinutes(new Date(guess), timeZone) * 60000;
  utc = guess - offsetMinutes(new Date(utc), timeZone) * 60000;
  return new Date(utc);
}

/** Calendar date (YYYY-MM-DD) in `timeZone` for an instant. */
export function zonedDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** First date on or after `fromDate` (YYYY-MM-DD) that falls on `weekday`. */
export function nextWeekday(fromDate: string, weekday: number): string {
  const [y, m, d] = fromDate.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  const add = (weekday - day.getUTCDay() + 7) % 7;
  day.setUTCDate(day.getUTCDate() + add);
  return day.toISOString().slice(0, 10);
}

/** Add whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + days));
  return day.toISOString().slice(0, 10);
}

/** "Thu, Jan 8 at 7:00 PM" in the building's time zone. */
export function formatMeeting(at: Date, timeZone: string): string {
  const date = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(at);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  return `${date} at ${time}`;
}

/** Plan dates for `count` weekly meetings starting on the first `slot` day on/after `fromDate`. */
export function weeklySchedule(slot: string, startTime: string, fromDate: string, count: number, timeZone: string) {
  const sched = SLOT_SCHEDULE[slot];
  if (!sched) throw new Error(`Unknown slot ${slot}`);
  const first = nextWeekday(fromDate, sched.weekday);
  return Array.from({ length: count }, (_, i) => zonedToUtc(addDays(first, i * 7), startTime, timeZone));
}
