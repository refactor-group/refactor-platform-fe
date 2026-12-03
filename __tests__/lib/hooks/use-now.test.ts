import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useNow, useNowReading } from "@/lib/hooks/use-now";

const START = new Date("2026-11-05T15:00:00Z");

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
  });

  it("returns the current time on mount", () => {
    const { result } = renderHook(() => useNow(30_000));
    expect(result.current.toMillis()).toBe(START.getTime());
  });

  it("moves forward once per interval and not before", () => {
    const { result } = renderHook(() => useNow(30_000));
    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(result.current.toMillis()).toBe(START.getTime());
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.toMillis()).toBe(START.getTime() + 30_000);
  });

  it("stops ticking after unmount", () => {
    const { unmount } = renderHook(() => useNow(30_000));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  const becomeVisible = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };

  it("catches up when the tab becomes visible", () => {
    const { result } = renderHook(() => useNow(30_000));
    vi.setSystemTime(START.getTime() + 20_000);
    becomeVisible("visible");
    expect(result.current.toMillis()).toBe(START.getTime() + 20_000);
  });

  it("ignores the tab becoming hidden", () => {
    const { result } = renderHook(() => useNow(30_000));
    vi.setSystemTime(START.getTime() + 20_000);
    becomeVisible("hidden");
    expect(result.current.toMillis()).toBe(START.getTime());
  });

  it("removes its visibility listener on unmount", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = renderHook(() => useNow(30_000));
    const listener = add.mock.calls.find(([type]) => type === "visibilitychange")?.[1];
    unmount();
    expect(listener).toBeDefined();
    expect(remove).toHaveBeenCalledWith("visibilitychange", listener);
  });

  it("starts with previous equal to the first reading", () => {
    const { result } = renderHook(() => useNowReading(30_000));
    expect(result.current.previous.toMillis()).toBe(START.getTime());
    expect(result.current.now.toMillis()).toBe(START.getTime());
  });

  it("reports the reading just before when several ticks fire in one act", () => {
    const { result } = renderHook(() => useNowReading(30_000));
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(result.current.now.toMillis()).toBe(START.getTime() + 90_000);
    expect(result.current.previous.toMillis()).toBe(START.getTime() + 60_000);
  });

  it("reports the last interval reading as previous on a visibility catch-up", () => {
    const { result } = renderHook(() => useNowReading(30_000));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    vi.setSystemTime(START.getTime() + 600_000);
    becomeVisible("visible");
    expect(result.current.now.toMillis()).toBe(START.getTime() + 600_000);
    expect(result.current.previous.toMillis()).toBe(START.getTime() + 30_000);
  });
});
