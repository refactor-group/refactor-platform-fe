import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { useNextSession } from "@/lib/hooks/use-next-session";
import type { BriefingSessions } from "@/lib/hooks/use-briefing-sessions";
import { None, Some } from "@/types/option";

let briefing: BriefingSessions;
vi.mock("@/lib/hooks/use-briefing-sessions", () => ({
  useBriefingSessions: () => briefing,
}));

const selectNext = vi.fn();
vi.mock("@/lib/utils/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils/session")>()),
  selectNextUpcomingSession: (...args: unknown[]) => selectNext(...args),
}));

const NOW = DateTime.fromISO("2026-11-19T12:00:00", { zone: "America/Chicago" });
const session = { id: "sess-1" } as BriefingSessions["sessions"][number];
const refresh = vi.fn();

beforeEach(() => {
  selectNext.mockReset();
  briefing = { sessions: [session], isLoading: false, isError: false, refresh, now: NOW };
});

describe("useNextSession", () => {
  it("selects from the briefing's sessions at the briefing's now", () => {
    renderHook(() => useNextSession());
    expect(selectNext).toHaveBeenCalledWith(briefing.sessions, briefing.now);
  });

  it("wraps the selected session in Some", () => {
    selectNext.mockReturnValue(session);
    const { result } = renderHook(() => useNextSession());
    expect(result.current.session).toEqual(Some(session));
  });

  it("gives None when no session is upcoming", () => {
    selectNext.mockReturnValue(undefined);
    const { result } = renderHook(() => useNextSession());
    expect(result.current.session).toEqual(None);
  });

  it("passes loading, error, refresh and now through", () => {
    briefing = { ...briefing, isLoading: true, isError: true };
    const { result } = renderHook(() => useNextSession());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isError).toBe(true);
    expect(result.current.refresh).toBe(refresh);
    expect(result.current.now).toBe(NOW);
  });
});
