import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { DateTime } from "ts-luxon";
import {
  CoachingSessionCountdownProvider,
  useCoachingSessionCountdown,
} from "@/lib/contexts/coaching-session-countdown-context";
import type { CoachingSession } from "@/types/coaching-session";
import { None, Some, type Option } from "@/types/option";
import { createMockSession } from "../../test-utils";

// Session A runs 15:00 to 16:00 UTC; B runs 17:00 to 18:00 UTC.
const A = createMockSession({ id: "a", date: "2026-12-03T15:00:00", duration_minutes: 60 });
const B = createMockSession({ id: "b", date: "2026-12-03T17:00:00", duration_minutes: 60 });
const TICK_MS = 15_000;
const MINUTE = 60_000;

interface Props {
  session: Option<CoachingSession>;
  isCancelled: boolean;
  callEndedAt?: Option<DateTime>;
}

// renderHook passes rerender props to the hook only, so the wrapper reads them from here.
function renderCountdown(initial: Props) {
  let props = initial;
  const view = renderHook(() => useCoachingSessionCountdown(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <CoachingSessionCountdownProvider
        session={props.session}
        isCancelled={props.isCancelled}
        callEndedAt={props.callEndedAt}
      >
        {children}
      </CoachingSessionCountdownProvider>
    ),
  });
  const rerender = (next: Props) => {
    props = next;
    view.rerender();
  };
  return { result: view.result, rerender };
}

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe("CoachingSessionCountdownProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T15:30:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is idle until the session has loaded", () => {
    const { result } = renderCountdown({ session: None, isCancelled: false });
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("counts down a loaded running session, with the same now it used", () => {
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    expect(result.current.state).toMatchObject({ kind: "running", minutesLeft: 30 });
    expect(result.current.now.toMillis()).toBe(Date.parse("2026-12-03T15:30:00Z"));
  });

  it("ticks every 15 seconds and not before", () => {
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(TICK_MS - 1);
    expect(result.current.now.toMillis()).toBe(Date.parse("2026-12-03T15:30:00Z"));
    advance(1);
    expect(result.current.now.toMillis()).toBe(Date.parse("2026-12-03T15:30:15Z"));
    advance(MINUTE);
    expect(result.current.state).toMatchObject({ kind: "running", minutesLeft: 29 });
  });

  it("goes into overtime for someone who stayed past the end", () => {
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(35 * MINUTE);
    expect(result.current.state).toEqual({ kind: "over", minutes: 5 });
  });

  it("counts arrival from when the session loads, not from mount", () => {
    vi.setSystemTime(new Date("2026-12-03T15:59:00Z"));
    const { result, rerender } = renderCountdown({ session: None, isCancelled: false });
    advance(2 * MINUTE);
    rerender({ session: Some(A), isCancelled: false });
    advance(3 * MINUTE);
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("keeps the arrival when the same session refreshes", () => {
    const { result, rerender } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(35 * MINUTE);
    rerender({ session: Some({ ...A, title: Some("Renamed") }), isCancelled: false });
    advance(TICK_MS);
    expect(result.current.state).toMatchObject({ kind: "over" });
  });

  it("starts a fresh arrival on another session", () => {
    vi.setSystemTime(new Date("2026-12-03T16:50:00Z"));
    const { result, rerender } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(75 * MINUTE);
    rerender({ session: None, isCancelled: false });
    rerender({ session: Some(B), isCancelled: false });
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("resets the arrival on coming back to a session after leaving it", () => {
    const { result, rerender } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(35 * MINUTE);
    expect(result.current.state).toMatchObject({ kind: "over" });
    rerender({ session: Some(B), isCancelled: false });
    rerender({ session: Some(A), isCancelled: false });
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("is idle for a canceled session, including one canceled while open", () => {
    const { result, rerender } = renderCountdown({ session: Some(A), isCancelled: true });
    expect(result.current.state).toEqual({ kind: "idle" });
    rerender({ session: Some(A), isCancelled: false });
    expect(result.current.state).toMatchObject({ kind: "running" });
    rerender({ session: Some(A), isCancelled: true });
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("freezes overtime when the call ends, then holds 30 minutes later", () => {
    const { result, rerender } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(42 * MINUTE);
    const endedAt = Some(DateTime.fromISO("2026-12-03T16:12:00Z"));
    rerender({ session: Some(A), isCancelled: false, callEndedAt: endedAt });
    expect(result.current.state).toEqual({ kind: "endedOver", minutes: 12, endedAt: endedAt.val });
    advance(29 * MINUTE);
    expect(result.current.state).toEqual({ kind: "endedOver", minutes: 12, endedAt: endedAt.val });
    advance(MINUTE);
    expect(result.current.state).toEqual({ kind: "held", endedAt: endedAt.val });
  });

  it("is idle for a canceled session whose call ended", () => {
    const endedAt = Some(DateTime.fromISO("2026-12-03T15:20:00Z"));
    const { result } = renderCountdown({ session: Some(A), isCancelled: true, callEndedAt: endedAt });
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("is idle outside a provider", () => {
    const { result } = renderHook(() => useCoachingSessionCountdown());
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("re-renders only consumers on a tick, not the provider's other children", () => {
    const renders = { bystander: 0, consumer: 0 };
    function Bystander() {
      renders.bystander += 1;
      return null;
    }
    function Consumer() {
      renders.consumer += 1;
      const { state } = useCoachingSessionCountdown();
      return <span>{state.kind}</span>;
    }
    render(
      <CoachingSessionCountdownProvider session={Some(A)} isCancelled={false}>
        <Bystander />
        <Consumer />
      </CoachingSessionCountdownProvider>
    );
    const before = { ...renders };
    advance(TICK_MS);
    expect(renders.consumer).toBeGreaterThan(before.consumer);
    expect(renders.bystander).toBe(before.bystander);
    expect(screen.getByText("running")).toBeTruthy();
  });

  it("never reports a now earlier than the arrival", () => {
    vi.setSystemTime(new Date("2026-12-03T15:59:55Z"));
    const { result, rerender } = renderCountdown({ session: None, isCancelled: false });
    advance(10_000);
    rerender({ session: Some(A), isCancelled: false });
    expect(result.current.state).toEqual({ kind: "idle" });
    expect(result.current.now.toMillis()).toBe(Date.parse("2026-12-03T16:00:05Z"));
  });

  it("keeps the same value when a new Some wraps the same session", () => {
    let renders = 0;
    function Consumer() {
      renders += 1;
      const { state } = useCoachingSessionCountdown();
      return <span>{state.kind}</span>;
    }
    const consumer = <Consumer />;
    const withSession = (session: Option<CoachingSession>) => (
      <CoachingSessionCountdownProvider session={session} isCancelled={false}>
        {consumer}
      </CoachingSessionCountdownProvider>
    );
    const { rerender } = render(withSession(Some(A)));
    const before = renders;
    rerender(withSession(Some(A)));
    expect(renders).toBe(before);
    rerender(withSession(Some({ ...A })));
    expect(screen.getByText("running")).toBeTruthy();
  });

  it("stays in overtime through 75 minutes of normal ticks", () => {
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    advance(75 * MINUTE);
    expect(result.current.state).toEqual({ kind: "over", minutes: 45 });
  });

  it("treats waking from a sleep past the end as a fresh arrival", () => {
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    vi.setSystemTime(new Date("2026-12-03T17:00:00Z"));
    advance(TICK_MS);
    expect(result.current.state).toEqual({ kind: "idle" });
  });

  it("keeps overtime after waking from a sleep before the end", () => {
    vi.setSystemTime(new Date("2026-12-03T15:10:00Z"));
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    vi.setSystemTime(new Date("2026-12-03T15:40:00Z"));
    advance(TICK_MS);
    expect(result.current.state).toMatchObject({ kind: "running" });
    advance(30 * MINUTE);
    expect(result.current.state).toMatchObject({ kind: "over" });
  });

  it("does not reset on a gap of exactly 5 minutes", () => {
    vi.setSystemTime(new Date("2026-12-03T15:56:00Z"));
    const { result } = renderCountdown({ session: Some(A), isCancelled: false });
    vi.setSystemTime(new Date("2026-12-03T16:01:00Z").getTime() - TICK_MS);
    advance(TICK_MS);
    expect(result.current.now.toMillis()).toBe(Date.parse("2026-12-03T16:01:00Z"));
    expect(result.current.state).toEqual({ kind: "over", minutes: 1 });
  });
});
