import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { MoveRequestAvailability } from "@/lib/move-request";
import { None, Some } from "@/types/option";
import {
  COACHEE_VIEWER,
  COLLEAGUE_VIEWER,
  createMockEnrichedSession,
  createMockRelationship,
  createMockSession,
} from "../test-utils";
import {
  SessionAction,
  SessionActionGroup,
  SessionRemoval,
  headerActionContext,
  sessionActionLabel,
  sessionActionsFor,
  sessionHeaderActionsFor,
  sessionRemovalFor,
} from "@/lib/session-actions";

const oneOff = createMockEnrichedSession();
const inSeries = createMockEnrichedSession({ coaching_session_series_id: Some("series-1") });

const HIDDEN: MoveRequestAvailability = { kind: "hidden" };
const HEADER_FLAGS = { isCancelled: false, laterSessionBooked: false, recordingStoppable: false };
const HEADER_ONLY = { ...HEADER_FLAGS, moveRequest: HIDDEN };
const COACH_UPCOMING = { canSchedule: true, isLocked: false, hasStarted: false, schedulingOpen: true, ...HEADER_ONLY };
const COACH_PAST = { canSchedule: true, isLocked: true, hasStarted: true, schedulingOpen: true, ...HEADER_ONLY };
const COACHEE_UPCOMING = { canSchedule: false, isLocked: false, hasStarted: false, schedulingOpen: true, ...HEADER_ONLY };
const COACHEE_PAST = { canSchedule: false, isLocked: true, hasStarted: true, schedulingOpen: true, ...HEADER_ONLY };
// Ended earlier today: still editable, but its invite can no longer be resent.
const COACH_STARTED_TODAY = { canSchedule: true, isLocked: false, hasStarted: true, schedulingOpen: true, ...HEADER_ONLY };
// The coachee is no longer a member of the organization.
const COACH_COACHEE_NOT_MEMBER = { ...COACH_UPCOMING, schedulingOpen: false };

const actions = (session = oneOff, context = COACH_UPCOMING) =>
  sessionActionsFor(session, context).map((i) => i.action);

describe("sessionActionsFor", () => {
  it("gives a coach the one-off actions for an upcoming session, in menu order", () => {
    expect(actions()).toEqual([
      SessionAction.OpenSession,
      SessionAction.Reschedule,
      SessionAction.ShareLink,
      SessionAction.ResendInvite,
      SessionAction.DeleteSession,
    ]);
  });

  it("adds the series actions for an upcoming series session", () => {
    expect(actions(inSeries)).toEqual([
      SessionAction.OpenSession,
      SessionAction.Reschedule,
      SessionAction.ViewSeries,
      SessionAction.EditSeries,
      SessionAction.ShareLink,
      SessionAction.ResendInvite,
      SessionAction.DeleteSession,
      SessionAction.DeleteSeries,
    ]);
  });

  it("gives a coach only Open and Remove on a past session, series or not", () => {
    expect(actions(oneOff, COACH_PAST)).toEqual([SessionAction.OpenSession, SessionAction.DeleteSession]);
    expect(actions(inSeries, COACH_PAST)).toEqual([SessionAction.OpenSession, SessionAction.DeleteSession]);
  });

  it("keeps a started one-off editable today but stops offering its invite", () => {
    const items = actions(oneOff, COACH_STARTED_TODAY);
    expect(items).toContain(SessionAction.Reschedule);
    expect(items).not.toContain(SessionAction.ResendInvite);
  });

  it("still offers the series invite from a series session that started today", () => {
    expect(actions(inSeries, COACH_STARTED_TODAY)).toContain(SessionAction.ResendInvite);
  });

  it("gives a coachee only Open session", () => {
    for (const context of [COACHEE_UPCOMING, COACHEE_PAST]) {
      expect(actions(oneOff, context)).toEqual([SessionAction.OpenSession]);
      expect(actions(inSeries, context)).toEqual([SessionAction.OpenSession]);
    }
  });

  it("groups items as navigate, schedule, share, then destructive", () => {
    expect(sessionActionsFor(inSeries, COACH_UPCOMING).map((i) => i.group)).toEqual([
      SessionActionGroup.Navigate,
      SessionActionGroup.Schedule,
      SessionActionGroup.Schedule,
      SessionActionGroup.Schedule,
      SessionActionGroup.Share,
      SessionActionGroup.Share,
      SessionActionGroup.Destructive,
      SessionActionGroup.Destructive,
    ]);
  });
});

describe("sessionActionLabel", () => {
  it.each([
    [SessionAction.OpenSession, oneOff, COACH_UPCOMING, "Open session"],
    [SessionAction.Reschedule, oneOff, COACH_UPCOMING, "Reschedule…"],
    [SessionAction.RequestNewTime, oneOff, COACHEE_UPCOMING, "Request a new time…"],
    [SessionAction.ViewSeries, inSeries, COACH_UPCOMING, "View series"],
    [SessionAction.EditSeries, inSeries, COACH_UPCOMING, "Edit series…"],
    [SessionAction.ShareLink, oneOff, COACH_UPCOMING, "Copy session link"],
    [SessionAction.ResendInvite, oneOff, COACH_UPCOMING, "Resend invite"],
    [SessionAction.ResendInvite, inSeries, COACH_UPCOMING, "Resend series invite"],
    [SessionAction.DeleteSession, oneOff, COACH_UPCOMING, "Cancel session…"],
    [SessionAction.DeleteSession, oneOff, COACH_PAST, "Remove session…"],
    [SessionAction.DeleteSeries, inSeries, COACH_UPCOMING, "Cancel series…"],
    [SessionAction.ScheduleNext, oneOff, COACH_UPCOMING, "Schedule next session…"],
    [SessionAction.StopRecording, oneOff, COACH_UPCOMING, "Stop recording…"],
  ])("labels %s", (action, session, context, label) => {
    expect(sessionActionLabel(action, session, context)).toBe(label);
  });

  it("never says Delete", () => {
    const labels = [COACH_UPCOMING, COACH_PAST].flatMap((context) =>
      sessionActionsFor(inSeries, context).map((i) => sessionActionLabel(i.action, inSeries, context))
    );
    expect(labels.join(" ")).not.toMatch(/delete/i);
  });
});

describe("sessionRemovalFor", () => {
  it("cancels an upcoming session and removes a past one", () => {
    expect(sessionRemovalFor(false)).toBe(SessionRemoval.Cancel);
    expect(sessionRemovalFor(true)).toBe(SessionRemoval.Remove);
  });
});

describe("sessionActionsFor when the coachee is no longer a member", () => {
  const items = (session = oneOff) => sessionActionsFor(session, COACH_COACHEE_NOT_MEMBER);

  it("drops Reschedule, Edit series and Resend invite, keeping open, share and cancel", () => {
    expect(items(inSeries).map((i) => i.action)).toEqual([
      SessionAction.OpenSession,
      SessionAction.ViewSeries,
      SessionAction.ShareLink,
      SessionAction.DeleteSession,
      SessionAction.DeleteSeries,
    ]);
  });

  it("offers Resend invite again while both are members", () => {
    expect(sessionActionsFor(inSeries, COACH_UPCOMING).map((i) => i.action)).toContain(SessionAction.ResendInvite);
  });
});

describe("sessionHeaderActionsFor", () => {
  const header = (context = COACH_UPCOMING) => sessionHeaderActionsFor(context).map((i) => i.action);
  const EVERYTHING_ON = { ...COACH_UPCOMING, recordingStoppable: true };

  it("gives a coach Copy, Reschedule, Schedule next and Cancel on an upcoming session", () => {
    expect(header()).toEqual([
      SessionAction.ShareLink,
      SessionAction.Reschedule,
      SessionAction.ScheduleNext,
      SessionAction.DeleteSession,
    ]);
  });

  it("drops Schedule next once a later session is booked", () => {
    expect(header({ ...COACH_UPCOMING, laterSessionBooked: true })).not.toContain(SessionAction.ScheduleNext);
  });

  it("keeps Schedule next on a locked past session, offering Remove", () => {
    expect(header(COACH_PAST)).toEqual([
      SessionAction.ShareLink,
      SessionAction.ScheduleNext,
      SessionAction.DeleteSession,
    ]);
    expect(sessionActionLabel(SessionAction.DeleteSession, oneOff, COACH_PAST)).toBe("Remove session…");
  });

  it("offers only Copy and Cancel while scheduling is blocked", () => {
    expect(header(COACH_COACHEE_NOT_MEMBER)).toEqual([SessionAction.ShareLink, SessionAction.DeleteSession]);
  });

  it("puts Stop recording before Cancel", () => {
    expect(header(EVERYTHING_ON)).toEqual([
      SessionAction.ShareLink,
      SessionAction.Reschedule,
      SessionAction.ScheduleNext,
      SessionAction.StopRecording,
      SessionAction.DeleteSession,
    ]);
  });

  it("gives a coachee only Copy", () => {
    expect(header(COACHEE_UPCOMING)).toEqual([SessionAction.ShareLink]);
    expect(header(COACHEE_PAST)).toEqual([SessionAction.ShareLink]);
  });

  it("gives a cancelled session only Copy", () => {
    expect(header({ ...EVERYTHING_ON, isCancelled: true })).toEqual([SessionAction.ShareLink]);
  });

  it("groups Stop recording on its own", () => {
    const groups = sessionHeaderActionsFor(EVERYTHING_ON).map((i) => i.group);
    expect(groups).toEqual([
      SessionActionGroup.Share,
      SessionActionGroup.Schedule,
      SessionActionGroup.Schedule,
      SessionActionGroup.Recording,
      SessionActionGroup.Destructive,
    ]);
  });
});

describe("headerActionContext", () => {
  const NOW = DateTime.fromISO("2026-08-18T18:00:00Z");
  const header = { now: NOW, timezone: "America/Chicago", noticeHours: None, ...HEADER_FLAGS };

  it("lets the coach schedule an upcoming session", () => {
    const session = createMockSession({ date: "2026-08-20T15:00:00" });
    expect(headerActionContext({ session, relationship: createMockRelationship(), ...header })).toEqual(COACH_UPCOMING);
  });

  it("locks a session that ended on an earlier day", () => {
    const session = createMockSession({ date: "2026-08-10T15:00:00" });
    expect(headerActionContext({ session, relationship: createMockRelationship(), ...header })).toEqual(COACH_PAST);
  });

  it("closes scheduling when the other person left, and gives the coachee no scheduling", () => {
    const session = createMockSession({ date: "2026-08-20T15:00:00" });
    const blocked = createMockRelationship({ scheduling_blocked_by: "user-2" });
    expect(headerActionContext({ session, relationship: blocked, ...header })).toEqual(COACH_COACHEE_NOT_MEMBER);
    const coachee = createMockRelationship({ viewer: COACHEE_VIEWER });
    expect(headerActionContext({ session, relationship: coachee, ...header })).toEqual(COACHEE_UPCOMING);
  });
});

describe("Request a new time", () => {
  const NOW = DateTime.fromISO("2026-08-18T18:00:00Z");
  const COACHEE = createMockRelationship({ viewer: COACHEE_VIEWER });
  const FAR = "2026-08-20T15:00:00";
  const NEAR = "2026-08-18T21:00:00";

  const contextFor = (date: string, overrides: Partial<Parameters<typeof headerActionContext>[0]> = {}) =>
    headerActionContext({
      session: createMockSession({ date }),
      relationship: COACHEE,
      now: NOW,
      timezone: "America/Chicago",
      noticeHours: Some(24),
      ...HEADER_FLAGS,
      ...overrides,
    });
  const header = (...args: Parameters<typeof contextFor>) =>
    sessionHeaderActionsFor(contextFor(...args)).map((i) => i.action);

  it("is offered to a coachee, both in time and too late", () => {
    expect(contextFor(FAR).moveRequest).toEqual({ kind: "open" });
    expect(contextFor(NEAR).moveRequest).toMatchObject({ kind: "tooLate", startsIn: "3 hours" });
    for (const date of [FAR, NEAR]) {
      expect(header(date)).toEqual([SessionAction.ShareLink, SessionAction.RequestNewTime]);
    }
  });

  it("is hidden while the notice period isn't known", () => {
    expect(header(FAR, { noticeHours: None })).toEqual([SessionAction.ShareLink]);
  });

  it("is never offered to a scheduler, or on a cancelled session", () => {
    expect(header(FAR, { relationship: createMockRelationship() })).not.toContain(SessionAction.RequestNewTime);
    const colleague = createMockRelationship({ viewer: COLLEAGUE_VIEWER });
    expect(header(FAR, { relationship: colleague })).not.toContain(SessionAction.RequestNewTime);
    expect(header(FAR, { isCancelled: true })).toEqual([SessionAction.ShareLink]);
  });

  it("never reaches the dashboard's menu", () => {
    for (const date of [FAR, NEAR]) {
      expect(sessionActionsFor(inSeries, contextFor(date)).map((i) => i.action)).toEqual([SessionAction.OpenSession]);
    }
  });
});
