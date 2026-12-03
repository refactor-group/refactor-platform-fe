import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { Liveness, MenuSession } from "@/components/ui/open-session/types";
import { TimelineStop, todayTimeline } from "@/lib/today-timeline";
import { None, Some } from "@/types/option";

const ZONE = "America/Chicago";
const at = (time: string) => DateTime.fromISO(`2026-08-25T${time}`, { zone: ZONE });

function entry(id: string, time: string, liveness: Liveness = "none"): { session: MenuSession } {
  return { session: { id, start: at(time), title: id, liveness } };
}

const day = (live: Liveness = "none") => [
  entry("a", "10:00"),
  entry("b", "11:00", live),
  entry("c", "15:05"),
  entry("d", "16:00"),
];

describe("todayTimeline", () => {
  it("marks done and upcoming stops and puts now between them", () => {
    const { rows, nowAt } = todayTimeline(day(), at("12:40"));
    expect(rows.map((r) => r.stop)).toEqual([
      TimelineStop.Done,
      TimelineStop.Done,
      TimelineStop.Upcoming,
      TimelineStop.Upcoming,
    ]);
    expect(nowAt).toEqual(Some(2));
  });

  it("gives only the next session a relative hint", () => {
    const { rows } = todayTimeline(day(), at("12:40"));
    expect(rows.map((r) => r.hint)).toEqual([None, None, Some("in 2 hr 25 min"), None]);
  });

  it("drops the now marker while a session is under way", () => {
    const { rows, nowAt } = todayTimeline(day("live"), at("11:20"));
    expect(rows[1].stop).toBe(TimelineStop.Live);
    expect(rows[1].hint).toEqual(Some("Live"));
    expect(rows[2].hint).toEqual(Some("in 3 hr 45 min"));
    expect(nowAt).toEqual(None);
  });

  it("treats a session in its first minutes as live", () => {
    const { rows, nowAt } = todayTimeline(day("soon"), at("11:02"));
    expect(rows[1].stop).toBe(TimelineStop.Live);
    expect(nowAt).toEqual(None);
  });

  it("keeps an imminent session upcoming with its countdown", () => {
    const { rows } = todayTimeline(day("soon"), at("10:55"));
    expect(rows[1].stop).toBe(TimelineStop.Upcoming);
    expect(rows[1].hint).toEqual(Some("in 5 min"));
  });

  it("never says now for a session that hasn't started", () => {
    const { rows } = todayTimeline(day(), DateTime.fromISO("2026-08-25T15:04:40", { zone: ZONE }));
    expect(rows[2].stop).toBe(TimelineStop.Upcoming);
    expect(rows[2].hint).toEqual(Some("in 1 min"));
  });

  it("puts now first before the day starts and last once it's over", () => {
    expect(todayTimeline(day(), at("08:00")).nowAt).toEqual(Some(0));
    const over = todayTimeline(day(), at("18:00"));
    expect(over.nowAt).toEqual(Some(4));
    expect(over.rows.every((r) => r.hint.none)).toBe(true);
  });
});
