import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeleteSessionAction } from "@/lib/hooks/use-delete-session-action";
import { SessionRemoval } from "@/lib/session-actions";
import { createMockEnrichedSession } from "../../test-utils";

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userSession: { id: "coach-1" } }),
}));
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: (...args: unknown[]) => toastError(...args) }),
}));

const NOW = new Date("2026-08-18T18:00:00Z");
const UPCOMING = createMockEnrichedSession({ id: "s-upcoming", date: "2026-08-20T15:00:00" });
const PAST = createMockEnrichedSession({ id: "s-past", date: "2026-08-10T15:00:00" });

function renderAction(deleteAndSettle: (...args: unknown[]) => Promise<void>) {
  return renderHook(() => useDeleteSessionAction({ userTimezone: "America/Chicago", deleteAndSettle }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useDeleteSessionAction", () => {
  it("asks first, naming an upcoming session's removal a cancellation", () => {
    const deleteAndSettle = vi.fn(() => Promise.resolve());
    const hook = renderAction(deleteAndSettle);
    act(() => hook.result.current.request(UPCOMING));
    expect(hook.result.current.dialog.session?.id).toBe("s-upcoming");
    expect(hook.result.current.dialog.removal).toBe(SessionRemoval.Cancel);
    expect(deleteAndSettle).not.toHaveBeenCalled();
  });

  it("names a past session's removal a removal", () => {
    const hook = renderAction(vi.fn(() => Promise.resolve()));
    act(() => hook.result.current.request(PAST));
    expect(hook.result.current.dialog.removal).toBe(SessionRemoval.Remove);
  });

  it("runs the caller's settle step on confirm, then closes", async () => {
    const deleteAndSettle = vi.fn(() => Promise.resolve());
    const hook = renderAction(deleteAndSettle);
    act(() => hook.result.current.request(UPCOMING));
    await act(() => hook.result.current.dialog.onConfirm());
    expect(deleteAndSettle).toHaveBeenCalledWith(UPCOMING, SessionRemoval.Cancel);
    expect(hook.result.current.dialog.session).toBeUndefined();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("shows the failure toast when the settle step rejects", async () => {
    const hook = renderAction(vi.fn(() => Promise.reject(new Error("network down"))));
    act(() => hook.result.current.request(UPCOMING));
    await act(() => hook.result.current.dialog.onConfirm());
    expect(toastError).toHaveBeenCalledWith("Couldn't cancel the session · Try again");
    expect(hook.result.current.dialog.session).toBeUndefined();
  });

  it("deletes nothing when dismissed", () => {
    const deleteAndSettle = vi.fn(() => Promise.resolve());
    const hook = renderAction(deleteAndSettle);
    act(() => hook.result.current.request(UPCOMING));
    act(() => hook.result.current.dialog.onCancel());
    expect(hook.result.current.dialog.session).toBeUndefined();
    expect(deleteAndSettle).not.toHaveBeenCalled();
  });
});
