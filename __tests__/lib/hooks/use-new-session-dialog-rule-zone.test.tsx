import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { DateTime, Settings } from "ts-luxon";
import { useRouter } from "next/navigation";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { useEnrichedCoachingSessionsForUser, useNearestEachCoachingSessions } from "@/lib/api/coaching-sessions";
import { CoachingSessionSeriesApi, useCoachingSessionSeries } from "@/lib/api/coaching-session-series";
import { useOAuthConnections } from "@/lib/api/oauth-connection";
import { useOrganizationList } from "@/lib/api/organizations";
import { useNewSessionDialog } from "@/lib/hooks/use-new-session-dialog";
import { useLoadedSeries } from "@/lib/hooks/use-schedule-data";
import { useProfileTimezone, useUserTimezone } from "@/lib/hooks/use-user-timezone";
import type { Cadence } from "@/lib/scheduling";
import { None, Some } from "@/types/option";
import { Frequency, Weekday } from "@/types/recurrence";
import { createMockSession } from "../../test-utils";
import { ALL, NEAREST, NOW, RELATIONSHIPS } from "../scheduling/roster";

vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: vi.fn(), useProfileTimezone: vi.fn() }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ userId: "me", isACoach: true, canScheduleSessions: true, userSession: { id: "me", timezone: "America/Chicago" } }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/api/coaching-relationships", () => ({ useCoachingRelationshipList: vi.fn() }));
vi.mock("@/lib/api/organizations", () => ({ useOrganizationList: vi.fn() }));
vi.mock("@/lib/api/oauth-connection", () => ({ useOAuthConnections: vi.fn() }));
vi.mock("@/lib/api/users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/users")>()),
  useUser: () => ({
    user: { id: "me", default_coaching_session_duration_minutes: 50, working_hours_start: "09:00", working_hours_end: "17:00" },
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  }),
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-sessions")>();
  return { ...actual, useNearestEachCoachingSessions: vi.fn(), useEnrichedCoachingSessionsForUser: vi.fn() };
});
vi.mock("@/lib/api/coaching-session-series", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-session-series")>();
  return {
    ...actual,
    CoachingSessionSeriesApi: { ...actual.CoachingSessionSeriesApi, create: vi.fn() },
    useCoachingSessionSeries: vi.fn(),
  };
});
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const TOKYO = "Asia/Tokyo";
const CHICAGO = "America/Chicago";
const createSeries = vi.mocked(CoachingSessionSeriesApi.create);
const originalNow = Settings.now;

function zones(display: string, profile: string) {
  vi.mocked(useUserTimezone).mockReturnValue(display);
  vi.mocked(useProfileTimezone).mockReturnValue(profile);
}

beforeEach(() => {
  vi.clearAllMocks();
  Settings.now = () => NOW.toMillis();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
  vi.mocked(useRouter).mockReturnValue({ push: vi.fn() } as unknown as ReturnType<typeof useRouter>);
  vi.mocked(useCoachingRelationshipList).mockReturnValue({
    relationships: RELATIONSHIPS,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useCoachingRelationshipList>);
  vi.mocked(useOrganizationList).mockReturnValue({
    organizations: [{ id: "org-1", name: "Acme Corp" }],
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOrganizationList>);
  vi.mocked(useNearestEachCoachingSessions).mockReturnValue({ sessions: NEAREST, isLoading: false, isError: undefined });
  vi.mocked(useEnrichedCoachingSessionsForUser).mockReturnValue({
    enrichedSessions: ALL,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useEnrichedCoachingSessionsForUser>);
  vi.mocked(useOAuthConnections).mockReturnValue({
    connections: [{ provider: "google" }],
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOAuthConnections>);
  createSeries.mockResolvedValue({ coaching_sessions: Array(8).fill(createMockSession()) } as unknown as Awaited<
    ReturnType<typeof CoachingSessionSeriesApi.create>
  >);
});

afterEach(() => {
  Settings.now = originalNow;
  vi.unstubAllGlobals();
});

interface Picks {
  /** The day as the display zone has it. */
  day: string;
  cadence: Cadence;
  /** Days besides the start's own, which the dialog picks itself. */
  weekdays?: Weekday[];
}

/** Sara, 9:00 AM on `day`, repeating, with the dialog on its last step. */
function schedule(displayZone: string, { day, cadence, weekdays }: Picks) {
  const onClose = vi.fn();
  const { result } = renderHook(() => useNewSessionDialog({ kind: "schedule", date: None }, { kind: "none" }, onClose));
  act(() => result.current.who.onSelect("sara"));
  act(() => result.current.when.onSelectDay(DateTime.fromISO(day, { zone: displayZone })));
  act(() => result.current.when.onTimeChange("09:00"));
  act(() => result.current.repeat.onRepeatChange(Some(cadence)));
  if (weekdays) act(() => result.current.repeat.onWeekdaysChange(weekdays));
  for (let step = 0; step < 3 && result.current.onNext.some; step += 1) {
    const { onNext } = result.current;
    act(() => onNext.some && onNext.val());
  }
  return result;
}

function confirm(result: ReturnType<typeof schedule>) {
  const { lead } = result.current;
  if (lead.kind !== "confirm") throw new Error(`Expected a confirm lead, got ${lead.kind}`);
  act(() => lead.onConfirm());
  return lead;
}

const WEEKLY: Cadence = { frequency: Frequency.Weekly, interval: 1 };
const BIWEEKLY: Cadence = { frequency: Frequency.Biweekly, interval: 1 };
const MONTHLY: Cadence = { frequency: Frequency.Monthly, interval: 1 };

describe("useNewSessionDialog with a profile zone other than the display zone", () => {
  it("sends a Tokyo Wednesday as the Tuesday it is in Chicago", async () => {
    zones(TOKYO, CHICAGO);
    const result = schedule(TOKYO, { day: "2026-12-16", cadence: WEEKLY });

    expect(result.current.repeat.error).toEqual(None);
    expect(confirm(result).disabled).toBe(false);

    await waitFor(() => expect(createSeries).toHaveBeenCalledTimes(1));
    expect(createSeries).toHaveBeenCalledWith(
      {
        coaching_relationship_id: "rel-s",
        start_at: "2026-12-16T00:00:00",
        duration_minutes: 50,
        recurrence: { frequency: Frequency.Weekly, by_weekdays: [Weekday.Tue], count: 8 },
      },
      TOKYO
    );
  });

  it("shows the last session on its Tokyo date", () => {
    zones(TOKYO, CHICAGO);
    const result = schedule(TOKYO, { day: "2026-12-16", cadence: WEEKLY });

    // Eight Wednesdays from December 16; Tuesdays in Chicago.
    expect(result.current.repeat.lastSession).toEqual(Some("the last on Wed, Feb 3, 2027"));
  });

  it("refuses a repeat no Chicago rule can produce, and sends nothing", () => {
    zones(TOKYO, CHICAGO);
    const result = schedule(TOKYO, { day: "2026-12-14", cadence: BIWEEKLY, weekdays: [Weekday.Mon, Weekday.Wed] });

    expect(result.current.repeat.error).toEqual(Some("Switch to Chicago time to set this repeat."));
    expect(confirm(result).disabled).toBe(true);
    expect(createSeries).not.toHaveBeenCalled();
  });
});

describe("a monthly repeat with a profile zone other than the display zone", () => {
  it("refuses a start past the 28th in the profile zone", () => {
    zones(TOKYO, CHICAGO);
    // 9:00 AM September 1 in Tokyo is 7:00 PM August 31 in Chicago.
    const result = schedule(TOKYO, { day: "2026-09-01", cadence: MONTHLY });

    expect(result.current.repeat.error).toEqual(Some("Monthly sessions must start on or before the 28th in Chicago time."));
  });

  it("accepts the 29th in the display zone when it is the 28th in the profile zone", () => {
    zones(TOKYO, CHICAGO);
    // 9:00 AM August 29 in Tokyo is 7:00 PM August 28 in Chicago.
    const result = schedule(TOKYO, { day: "2026-08-29", cadence: MONTHLY });

    expect(result.current.repeat.error).toEqual(None);
  });
});

describe("useLoadedSeries", () => {
  it("reads the series in the display zone, where its end date is a day on screen", () => {
    zones(TOKYO, CHICAGO);
    const loadSeries = vi.mocked(useCoachingSessionSeries);
    loadSeries.mockReturnValue({ isLoading: true, isError: false } as unknown as ReturnType<typeof useCoachingSessionSeries>);

    renderHook(() => useLoadedSeries("series-1"));

    expect(loadSeries).toHaveBeenCalledWith("series-1", TOKYO);
  });
});

describe("useNewSessionDialog with the profile zone as the display zone", () => {
  it("sends the same request as before for the same picks", async () => {
    zones(CHICAGO, CHICAGO);
    const result = schedule(CHICAGO, { day: "2026-12-16", cadence: WEEKLY });

    expect(result.current.repeat.error).toEqual(None);
    confirm(result);

    await waitFor(() => expect(createSeries).toHaveBeenCalledTimes(1));
    // What the unchanged payload builder returned for these picks.
    expect(createSeries).toHaveBeenCalledWith(
      {
        coaching_relationship_id: "rel-s",
        start_at: "2026-12-16T15:00:00",
        duration_minutes: 50,
        recurrence: { frequency: "weekly", by_weekdays: ["Wed"], count: 8 },
      },
      CHICAGO
    );
  });

  it("accepts biweekly Monday and Wednesday", () => {
    zones(CHICAGO, CHICAGO);
    const result = schedule(CHICAGO, { day: "2026-12-14", cadence: BIWEEKLY, weekdays: [Weekday.Mon, Weekday.Wed] });

    expect(result.current.repeat.error).toEqual(None);
  });
});
