import { describe, expect, it } from "vitest";
import { formatMeeting, nextWeekday, weeklySchedule, zonedDate, zonedToUtc } from "../time";

describe("time helpers", () => {
  it("converts local wall time to UTC across time zones", () => {
    expect(zonedToUtc("2027-01-07", "19:00", "America/Denver").toISOString()).toBe("2027-01-08T02:00:00.000Z");
    expect(zonedToUtc("2027-07-08", "19:00", "America/Denver").toISOString()).toBe("2027-07-09T01:00:00.000Z");
    expect(zonedToUtc("2027-01-07", "19:00", "America/New_York").toISOString()).toBe("2027-01-08T00:00:00.000Z");
  });

  it("finds the next given weekday", () => {
    expect(nextWeekday("2027-01-04", 4)).toBe("2027-01-07"); // Mon -> Thu
    expect(nextWeekday("2027-01-07", 4)).toBe("2027-01-07"); // same day
    expect(nextWeekday("2027-01-08", 4)).toBe("2027-01-14");
  });

  it("schedules weekly meetings that keep local time through daylight saving", () => {
    const dates = weeklySchedule("thu_eve", "19:00", "2027-03-01", 3, "America/Los_Angeles");
    const local = dates.map((d) => formatMeeting(d, "America/Los_Angeles"));
    expect(local).toEqual(["Thu, Mar 4 at 7:00 PM", "Thu, Mar 11 at 7:00 PM", "Thu, Mar 18 at 7:00 PM"]);
    expect(zonedDate(dates[0], "America/Los_Angeles")).toBe("2027-03-04");
  });
});
