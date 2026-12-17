import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { useBriefingSessions } from "@/lib/hooks/use-briefing-sessions";
import type { Week } from "@/lib/week-grid/week";

const weekSessions = vi.fn();
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: (week: Week) => weekSessions(week),
}));

const TZ = "America/Chicago";
const THURSDAY = DateTime.fromISO("2026-11-19T12:00:00", { zone: TZ });
const SUNDAY = DateTime.fromISO("2026-11-22T20:00:00", { zone: TZ });
let now = THURSDAY;
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => now }));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => TZ }));

const THIS_MONDAY = "2026-11-16";
const NEXT_MONDAY = "2026-11-23";
const loaded = { isLoading: false, isError: false };
const refresh = vi.fn();
const nextRefresh = vi.fn();

const fridaySession = { id: "fri", date: "2026-11-20T15:00:00" };
const mondaySession = { id: "mon", date: "2026-11-23T15:00:00" }; // 09:00 Chicago
const tuesdaySession = { id: "tue", date: "2026-11-24T15:00:00" };

let byWeek: Record<string, object>;

beforeEach(() => {
  now = THURSDAY;
  refresh.mockReset();
  nextRefresh.mockReset();
  byWeek = {
    [THIS_MONDAY]: { sessions: [fridaySession], ...loaded, refresh },
    [NEXT_MONDAY]: { sessions: [mondaySession, tuesdaySession], ...loaded, refresh: nextRefresh },
  };
  weekSessions.mockReset().mockImplementation((week: Week) => byWeek[week.days[0].toISODate()!]);
});

describe("useBriefingSessions", () => {
  it("reads the current week, Monday through Sunday in the user's zone", () => {
    renderHook(() => useBriefingSessions());
    const week: Week = weekSessions.mock.calls[0][0];
    expect(week.days[0].toISODate()).toBe("2026-11-16");
    expect(week.days[6].toISODate()).toBe("2026-11-22");
    expect(week.days[0].zoneName).toBe(TZ);
    expect(week.days[6].zoneName).toBe(TZ);
  });

  it("reads next week, Monday through Sunday", () => {
    renderHook(() => useBriefingSessions());
    const next: Week = weekSessions.mock.calls[1][0];
    expect(next.days[0].toISODate()).toBe("2026-11-23");
    expect(next.days[6].toISODate()).toBe("2026-11-29");
  });

  it("passes this week's loading and error through", () => {
    byWeek[THIS_MONDAY] = { sessions: [], isLoading: true, isError: true, refresh };
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isError).toBe(true);
  });

  it("isn't loading while a zone switch refetches with this week's sessions kept up", () => {
    byWeek[THIS_MONDAY] = { sessions: [fridaySession], isLoading: true, refetching: true, isError: false, refresh };
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.isLoading).toBe(false);
    expect(result.current.sessions).toEqual([fridaySession]);
  });

  it("on Thursday, returns only this week's sessions", () => {
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.sessions).toEqual([fridaySession]);
  });

  it("on Sunday, adds next Monday's sessions and leaves out Tuesday's", () => {
    now = SUNDAY;
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.sessions).toEqual([fridaySession, mondaySession]);
  });

  it("on Sunday, includes a Monday evening session that is Tuesday in UTC", () => {
    now = DateTime.fromISO("2026-11-22T08:00:00", { zone: TZ });
    const mondayEvening = { id: "mon-eve", date: "2026-11-24T03:00:00" }; // 21:00 Monday Chicago
    byWeek[NEXT_MONDAY] = { sessions: [mondayEvening], ...loaded, refresh: nextRefresh };
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.sessions).toContain(mondayEvening);
  });

  it("keeps sessions and now stable across renders with unchanged inputs", () => {
    now = SUNDAY;
    const { result, rerender } = renderHook(() => useBriefingSessions());
    const first = result.current;
    rerender();
    expect(result.current.sessions).toBe(first.sessions);
    expect(result.current.now).toEqual(first.now);
    expect(result.current.now.toMillis()).toBe(first.now.toMillis());
  });

  it("lets next week's loading and error count only on Sunday", () => {
    byWeek[NEXT_MONDAY] = { sessions: [], isLoading: true, isError: true, refresh: nextRefresh };
    const thursday = renderHook(() => useBriefingSessions()).result.current;
    expect(thursday.isLoading).toBe(false);
    expect(thursday.isError).toBe(false);

    now = SUNDAY;
    const sunday = renderHook(() => useBriefingSessions()).result.current;
    expect(sunday.isLoading).toBe(true);
    expect(sunday.isError).toBe(true);
  });

  it("refreshes both weeks", () => {
    const { result } = renderHook(() => useBriefingSessions());
    result.current.refresh();
    expect(refresh).toHaveBeenCalledOnce();
    expect(nextRefresh).toHaveBeenCalledOnce();
  });

  it("returns now in the user's zone", () => {
    now = THURSDAY.toUTC();
    const { result } = renderHook(() => useBriefingSessions());
    expect(result.current.now.zoneName).toBe(TZ);
    expect(result.current.now.toMillis()).toBe(THURSDAY.toMillis());
  });
});
