import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { DateTime } from "ts-luxon";
import { WeekGridStoreProvider, useWeekGridStore } from "@/lib/providers/week-grid-store-provider";
import { useMoveSession } from "@/lib/hooks/use-move-session";
import { None, Some } from "@/types/option";
import { createMockEnrichedSession, createMockMoveRequest } from "../../test-utils";

const move = vi.fn();
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-sessions")>();
  return { ...actual, CoachingSessionApi: { ...actual.CoachingSessionApi, move: (...a: unknown[]) => move(...a) } };
});

const revalidate = vi.fn();
vi.mock("@/lib/hooks/use-sse-cache-invalidation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-sse-cache-invalidation")>()),
  useRefreshCoachingSessions: () => () => revalidate(vi.fn(), "", "/coaching_sessions"),
}));

const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast }));

const showNotAMember = vi.fn();
vi.mock("@/lib/hooks/use-not-a-member-toast", () => ({ useNotAMemberToast: () => showNotAMember }));

const TZ = "America/Chicago";
const session = createMockEnrichedSession({ id: "s-1", date: "2026-08-18T19:30:00", duration_minutes: 50 });
const TO = DateTime.fromISO("2026-08-20T10:00", { zone: TZ });

const wrapper = ({ children }: { children: ReactNode }) => <WeekGridStoreProvider>{children}</WeekGridStoreProvider>;
function setup() {
  return renderHook(() => ({ move: useMoveSession(), moved: useWeekGridStore((s) => s.recentlyMoved) }), { wrapper });
}
const flush = () => act(async () => {});

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  move.mockResolvedValue({});
});

describe("useMoveSession", () => {
  it("writes only the new start, in UTC, and the duration", async () => {
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(move).toHaveBeenCalledTimes(1);
    const [id, body] = move.mock.calls[0];
    expect(id).toBe("s-1");
    expect(body).toEqual({ date: "2026-08-20T15:00:00", duration_minutes: 50 });
  });

  it("refreshes session reads, marks the card moved, and offers Undo", async () => {
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(revalidate).toHaveBeenCalledWith(expect.anything(), expect.any(String), "/coaching_sessions");
    expect(result.current.moved).toEqual([{ id: "s-1", closedRequest: None }]);
    const [message, options] = toast.mock.calls[0];
    expect(message).toBe("Moved Ehab to Thu, 10:00 AM · this session only");
    expect(options.action.label).toBe("Undo");
  });

  it("confirms the move without waiting for the refetch", async () => {
    revalidate.mockReturnValueOnce(new Promise(() => {}));
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(result.current.moved).toHaveLength(1);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("remembers the request the move closed", async () => {
    const { result } = setup();
    const asked = { ...session, move_request: Some(createMockMoveRequest()) };
    act(() => result.current.move({ session: asked, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(result.current.moved).toEqual([{ id: "s-1", closedRequest: Some("mr-1") }]);
  });

  it("Undo writes the previous start back and refreshes again", async () => {
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    act(() => toast.mock.calls[0][1].action.onClick());
    await flush();
    expect(move).toHaveBeenCalledTimes(2);
    expect(move.mock.calls[1][1]).toEqual({ date: "2026-08-18T19:30:00", duration_minutes: 50 });
    expect(revalidate).toHaveBeenCalledTimes(2);
    expect(result.current.moved).toEqual([]);
  });

  it("says so when the move fails, and marks nothing", async () => {
    move.mockRejectedValue(new Error("boom"));
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Couldn't move the session · Try again");
    expect(result.current.moved).toEqual([]);
  });

  it("leaves a refusal over someone who left the organization to the refusal toast", async () => {
    const error = Object.assign(new Error("409"), {
      response: { status: 409, data: { details: { reason: "participant_not_a_member", user_id: "u-1" } } },
    });
    move.mockRejectedValue(error);
    const { result } = setup();
    act(() => result.current.move({ session, name: "Ehab Bandar", to: TO }));
    await flush();
    expect(showNotAMember).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "participant_not_a_member" }),
      "schedule_sessions",
      expect.any(Function)
    );
    expect(showNotAMember.mock.calls[0][2]()).toEqual({ some: true, none: false, val: "Ehab Bandar" });
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.moved).toEqual([]);
  });
});
