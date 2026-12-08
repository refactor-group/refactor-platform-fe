import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { None, Some, type Option } from "@/types/option";
import { createMockEnrichedSession } from "../test-utils";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { PreparationKind, preparationOf, viewedAnchorOf } from "@/lib/session-readiness";

const VIEWER = "coach-1";
const OTHER = "coachee-1";
const NOV_10 = DateTime.fromISO("2026-11-10T15:00:00Z");
const NOV_12 = DateTime.fromISO("2026-11-12T15:00:00Z");
const NOV_14 = DateTime.fromISO("2026-11-14T15:00:00Z");

const topic = (user_id: string, created_at = NOV_10) => ({ ...defaultCoachingSessionTopic(), user_id, created_at });

function session(topics: ReturnType<typeof topic>[], viewed: Option<DateTime> = None) {
  return createMockEnrichedSession({ topics: Some(topics), viewer_last_viewed_at: viewed });
}

describe("preparationOf", () => {
  it("is Set when topics aren't included", () => {
    expect(preparationOf(createMockEnrichedSession({ topics: None }), VIEWER)).toEqual({ kind: PreparationKind.Set });
  });

  it("is Set with no topics", () => {
    expect(preparationOf(session([]), VIEWER)).toEqual({ kind: PreparationKind.Set });
  });

  it("is Ready when every topic is the viewer's own, even never viewed", () => {
    expect(preparationOf(session([topic(VIEWER), topic(VIEWER)]), VIEWER)).toEqual({ kind: PreparationKind.Ready });
  });

  it("is Review with every topic by the other person when never viewed", () => {
    expect(preparationOf(session([topic(OTHER), topic(OTHER)]), VIEWER)).toEqual({
      kind: PreparationKind.Review,
      newCount: 2,
    });
  });

  it("counts only the other person's topics as new", () => {
    expect(preparationOf(session([topic(VIEWER), topic(OTHER)]), VIEWER)).toEqual({
      kind: PreparationKind.Review,
      newCount: 1,
    });
  });

  it("is Ready once viewed after the other person's topics", () => {
    expect(preparationOf(session([topic(OTHER), topic(OTHER)], Some(NOV_12)), VIEWER)).toEqual({
      kind: PreparationKind.Ready,
    });
  });

  it("counts only the other person's topics created after the view", () => {
    expect(preparationOf(session([topic(OTHER, NOV_10), topic(OTHER, NOV_14)], Some(NOV_12)), VIEWER)).toEqual({
      kind: PreparationKind.Review,
      newCount: 1,
    });
  });

  it("is Ready for a topic created at exactly the viewed instant", () => {
    expect(preparationOf(session([topic(OTHER, NOV_12)], Some(NOV_12)), VIEWER)).toEqual({
      kind: PreparationKind.Ready,
    });
  });
});

describe("viewedAnchorOf", () => {
  it("is never when the viewer hasn't viewed the session", () => {
    expect(viewedAnchorOf(session([]))).toEqual({ kind: "never" });
  });

  it("is viewed at the last-viewed instant", () => {
    expect(viewedAnchorOf(session([], Some(NOV_12)))).toEqual({ kind: "viewed", at: NOV_12 });
  });
});
