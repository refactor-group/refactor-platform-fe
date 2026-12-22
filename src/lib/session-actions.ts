import type { DateTime } from "ts-luxon";
import { MOVE_REQUEST_TITLE, type MoveRequestAvailability, moveRequestAvailability } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import { sessionLocked, startedBy } from "@/lib/week-grid/card";
import { canScheduleSessionsIn, schedulingBlockedBy, type CoachingRelationship } from "@/types/coaching-relationship";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import type { Option } from "@/types/option";

export enum SessionAction {
  OpenSession = "open-session",
  Reschedule = "reschedule",
  RequestNewTime = "request-new-time",
  ViewSeries = "view-series",
  EditSeries = "edit-series",
  ShareLink = "share-link",
  ResendInvite = "resend-invite",
  DeleteSession = "delete-session",
  DeleteSeries = "delete-series",
  ScheduleNext = "schedule-next",
  StopRecording = "stop-recording",
}

export enum SessionActionGroup {
  Navigate = "navigate",
  Schedule = "schedule",
  Share = "share",
  Recording = "recording",
  Destructive = "destructive",
}

export enum SessionRemoval {
  Cancel = "cancel",
  Remove = "remove",
}

export interface SessionActionContext {
  /** May schedule and cancel in this relationship, from the backend. */
  canSchedule: boolean;
  /** Locked (see `sessionLocked`): only Open session and the delete item remain. */
  isLocked: boolean;
  /** Its start has passed: a one-off's invite can't be resent, though the session may still be edited today. */
  hasStarted: boolean;
  /** Nobody's leaving blocks scheduling; if it does, nothing can be rescheduled or resent. */
  schedulingOpen: boolean;
  isCancelled: boolean;
  /** A later session in this relationship is already booked. */
  laterSessionBooked: boolean;
  /** The viewer controls recording and one is under way: neither terminal nor processing. */
  recordingStoppable: boolean;
  /** Asking the scheduler for another time. */
  moveRequest: MoveRequestAvailability;
}

export interface SessionActionItem {
  action: SessionAction;
  group: SessionActionGroup;
}

interface SessionActionRule {
  action: SessionAction;
  group: SessionActionGroup;
  shown: (session: EnrichedCoachingSession, context: SessionActionContext) => boolean;
}

const inSeries = (session: CoachingSession) => session.coaching_session_series_id.some;

const schedulerUpcoming = (c: SessionActionContext) => c.canSchedule && !c.isLocked;

const canScheduleNow = (c: SessionActionContext) => schedulerUpcoming(c) && c.schedulingOpen;

const RULES: SessionActionRule[] = [
  { action: SessionAction.OpenSession, group: SessionActionGroup.Navigate, shown: () => true },
  {
    action: SessionAction.Reschedule,
    group: SessionActionGroup.Schedule,
    shown: (_s, c) => canScheduleNow(c),
  },
  {
    action: SessionAction.ViewSeries,
    group: SessionActionGroup.Schedule,
    shown: (s, c) => inSeries(s) && schedulerUpcoming(c),
  },
  {
    action: SessionAction.EditSeries,
    group: SessionActionGroup.Schedule,
    shown: (s, c) => inSeries(s) && canScheduleNow(c),
  },
  {
    action: SessionAction.ShareLink,
    group: SessionActionGroup.Share,
    shown: (_s, c) => schedulerUpcoming(c),
  },
  {
    action: SessionAction.ResendInvite,
    group: SessionActionGroup.Share,
    // The series resend covers its later sessions; a one-off has none once it starts.
    shown: (s, c) => canScheduleNow(c) && (inSeries(s) || !c.hasStarted),
  },
  {
    action: SessionAction.DeleteSession,
    group: SessionActionGroup.Destructive,
    shown: (_s, c) => c.canSchedule,
  },
  {
    action: SessionAction.DeleteSeries,
    group: SessionActionGroup.Destructive,
    shown: (s, c) => inSeries(s) && schedulerUpcoming(c),
  },
];

export function sessionActionsFor(
  session: EnrichedCoachingSession,
  context: SessionActionContext
): SessionActionItem[] {
  return RULES.filter((rule) => rule.shown(session, context)).map(({ action, group }) => ({ action, group }));
}

interface HeaderActionRule {
  action: SessionAction;
  group: SessionActionGroup;
  shown: (context: SessionActionContext) => boolean;
}

const HEADER_RULES: HeaderActionRule[] = [
  { action: SessionAction.ShareLink, group: SessionActionGroup.Share, shown: () => true },
  {
    action: SessionAction.Reschedule,
    group: SessionActionGroup.Schedule,
    shown: (c) => !c.isCancelled && canScheduleNow(c),
  },
  {
    action: SessionAction.RequestNewTime,
    group: SessionActionGroup.Schedule,
    shown: (c) => c.moveRequest.kind !== "hidden",
  },
  {
    action: SessionAction.ScheduleNext,
    group: SessionActionGroup.Schedule,
    shown: (c) => !c.isCancelled && c.canSchedule && c.schedulingOpen && !c.laterSessionBooked,
  },
  {
    action: SessionAction.StopRecording,
    group: SessionActionGroup.Recording,
    shown: (c) => !c.isCancelled && c.recordingStoppable,
  },
  {
    action: SessionAction.DeleteSession,
    group: SessionActionGroup.Destructive,
    shown: (c) => !c.isCancelled && c.canSchedule,
  },
];

export interface HeaderActionContextInput {
  session: CoachingSession;
  relationship: CoachingRelationship;
  now: DateTime;
  timezone: string;
  isCancelled: boolean;
  laterSessionBooked: boolean;
  recordingStoppable: boolean;
  /** The relationship's notice period for asking to move a session. */
  noticeHours: Option<number>;
}

/** The header's context, from the same rules as the dashboard's session cards. */
export function headerActionContext({
  session,
  relationship,
  now,
  timezone,
  noticeHours,
  ...header
}: HeaderActionContextInput): SessionActionContext {
  const start = sessionStartIn(session.date, timezone);
  const flags = {
    canSchedule: canScheduleSessionsIn(relationship),
    isLocked: sessionLocked(session, now, timezone),
    hasStarted: startedBy(start, now),
    schedulingOpen: schedulingBlockedBy(relationship).none,
    ...header,
  };
  return { ...flags, moveRequest: moveRequestAvailability({ ...flags, start, now, noticeHours }) };
}

/** The session page header's menu. */
export function sessionHeaderActionsFor(context: SessionActionContext): SessionActionItem[] {
  return HEADER_RULES.filter((rule) => rule.shown(context)).map(({ action, group }) => ({ action, group }));
}

export function sessionRemovalFor(isLocked: boolean): SessionRemoval {
  return isLocked ? SessionRemoval.Remove : SessionRemoval.Cancel;
}

function removalLabel(removal: SessionRemoval): string {
  switch (removal) {
    case SessionRemoval.Cancel:
      return "Cancel session…";
    case SessionRemoval.Remove:
      return "Remove session…";
    default: {
      const _exhaustive: never = removal;
      throw new Error(`Unhandled removal: ${_exhaustive}`);
    }
  }
}

export function sessionActionLabel(
  action: SessionAction,
  session: CoachingSession,
  context: SessionActionContext
): string {
  switch (action) {
    case SessionAction.OpenSession:
      return "Open session";
    case SessionAction.Reschedule:
      return "Reschedule…";
    case SessionAction.RequestNewTime:
      return `${MOVE_REQUEST_TITLE}…`;
    case SessionAction.ViewSeries:
      return "View series";
    case SessionAction.EditSeries:
      return "Edit series…";
    case SessionAction.ShareLink:
      return "Copy session link";
    case SessionAction.ResendInvite:
      return inSeries(session) ? "Resend series invite" : "Resend invite";
    case SessionAction.DeleteSession:
      return removalLabel(sessionRemovalFor(context.isLocked));
    case SessionAction.DeleteSeries:
      return "Cancel series…";
    case SessionAction.ScheduleNext:
      return "Schedule next session…";
    case SessionAction.StopRecording:
      return "Stop recording…";
    default: {
      const _exhaustive: never = action;
      throw new Error(`Unhandled action: ${_exhaustive}`);
    }
  }
}
