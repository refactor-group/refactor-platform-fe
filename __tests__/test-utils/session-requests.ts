import { useEffect } from "react";
import { act } from "@testing-library/react";
import { DateTime } from "ts-luxon";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { type Option, Some } from "@/types/option";
import { COACHEE_VIEWER, createMockRelationship } from "../test-utils";
import { NAMES } from "./move-requests";

export const BASE = "http://localhost:4000";
/** Tuesday, 9:00 AM in Chicago. */
export const NOW = DateTime.fromISO("2026-01-06T15:00:00Z");
export const ANN_BELL = { first_name: "Ann", last_name: "Bell" };

/** One where the viewer is coached and can ask for a session. */
export const requestableRelationship = (
  overrides: Parameters<typeof createMockRelationship>[0] = {},
  names: Parameters<typeof createMockRelationship>[1] = NAMES
) =>
  createMockRelationship(
    {
      viewer: COACHEE_VIEWER,
      reschedule_notice_hours: Some(24),
      default_coaching_session_duration_minutes: Some(60),
      ...overrides,
    },
    names
  );

const bare = <T>(option: Option<T>) => (option.some ? option.val : null);

/** A relationship as the backend sends it. */
export const relationshipWire = (r: CoachingRelationshipWithUserNames) => ({
  ...r,
  reschedule_notice_hours: bare(r.reschedule_notice_hours),
  default_coaching_session_duration_minutes: bare(r.default_coaching_session_duration_minutes),
});

/** A session request as the backend sends it. */
export const requestWire = (r: CoachingSessionRequest) => ({
  ...r,
  note: bare(r.note),
  answer_note: bare(r.answer_note),
  coaching_session_id: bare(r.coaching_session_id),
});

export const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

/** Holds an answer until `land` is called. */
export function held() {
  let land = () => {};
  const landing = new Promise<void>((resolve) => (land = resolve));
  return { landing, land };
}

let refetch: () => Promise<unknown>;

/** Render it in the tree under test, for `liveUpdate`. */
export function LiveUpdates() {
  const refresh = useRefreshCoachingSessions();
  useEffect(() => {
    refetch = refresh;
  }, [refresh]);
  return null;
}

/** Refetches what a live update would. */
export async function liveUpdate() {
  await act(() => refetch());
  await settle();
}

export const toasts = () => [
  ...document.querySelectorAll<HTMLElement>("[data-sonner-toast]:not([data-removed='true']) [data-kind]"),
];
/** The toasts' exact words, with a note's line break kept and non-breaking spaces made plain. */
export const said = () => toasts().map((t) => t.querySelector("p, span")!.textContent!.replaceAll("\u00a0", " "));
