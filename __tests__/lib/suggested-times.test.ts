import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { CalendarState } from "@/lib/person-calendar";
import { suggestedTimes } from "@/lib/suggested-times";
import { None, Some } from "@/types/option";

const at = (time: string) => DateTime.fromISO(`2026-08-18T${time}`, { zone: "America/Chicago" });
const block = (id: string, start: string, end: string) => ({ id, personName: None, start: at(start), end: at(end) });

const suggest = (kind: CalendarState["kind"]) =>
  suggestedTimes({
    day: at("00:00"),
    minutes: 60,
    usual: Some({ weekday: 2, minute: 14 * 60 + 30 }),
    coachStarts: [],
    own: [block("own", "10:00", "11:00")],
    calendar: { busy: [block("theirs", "12:00", "13:00")], calendarOn: () => ({ kind }) },
    hours: { start: 9 * 60, end: 17 * 60 },
    now: at("08:00"),
  }).map((start) => start.toFormat("HH:mm"));

describe("suggestedTimes", () => {
  it.each(["known", "failed", "unknown", "notRead"] as const)("offers up to five times free for both when theirs is %s", (kind) => {
    expect(suggest(kind)).toEqual(["09:00", "11:00", "13:00", "14:00", "14:30"]);
  });

  it("offers nothing while theirs is being read", () => {
    expect(suggest("checking")).toEqual([]);
  });
});
