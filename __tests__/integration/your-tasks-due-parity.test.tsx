import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { DateTime, Settings } from "ts-luxon";
import { isOpenAction } from "@/lib/actions-due";
import { usePanelActions } from "@/lib/hooks/use-panel-actions";
import { useYourTasks, YourTasksStateKind } from "@/lib/hooks/use-your-tasks";
import { toSessionDate } from "@/lib/session-window";
import { type Task, TaskKind } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { ItemStatus, type Id } from "@/types/general";
import { noName } from "@/types/membership";
import { None, Some, type Option } from "@/types/option";
import { createMockAction, createMockEnrichedSession } from "../test-utils";

// Your tasks' due actions at a session are the Due tab's, narrowed to the viewer's open ones.

const TZ = "America/Chicago";
const VIEWER = "coach-1";
const OTHER = "coachee-1";
const REL_1 = "rel-1";
const REL_2 = "rel-2";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: TZ });
const local = (iso: string) => DateTime.fromISO(iso, { zone: TZ });

function session(id: string, start: string, rel: Id): EnrichedCoachingSession {
  return createMockEnrichedSession({
    id,
    coaching_relationship_id: rel,
    date: toSessionDate(local(start)),
    topics: Some([]),
  });
}

const OLDER = session("s-older", "2026-11-05T14:00:00", REL_1);
const LAST_WEEK = session("s-last-week", "2026-11-12T14:00:00", REL_1);
const TODAY = session("s-today", "2026-11-19T14:00:00", REL_1);
const FRIDAY = session("s-friday", "2026-11-20T10:00:00", REL_2);

function action(
  id: string,
  due: Option<string>,
  overrides: Partial<Action> = {}
): Action {
  return createMockAction({
    id,
    coaching_session_id: LAST_WEEK.id,
    due_by: due.some ? Some(local(due.val)) : None,
    created_at: local("2026-11-01T09:00:00"),
    assignee_ids: [VIEWER],
    status: ItemStatus.NotStarted,
    ...overrides,
  });
}

const DUE = Some("2026-11-17T12:00:00");

const REL_1_ACTIONS = [
  action("not-started", Some("2026-11-16T12:00:00")),
  action("in-progress", DUE, { status: ItemStatus.InProgress }),
  action("completed", DUE, { status: ItemStatus.Completed }),
  action("on-hold", DUE, { status: ItemStatus.OnHold }),
  action("wont-do", DUE, { status: ItemStatus.WontDo }),
  action("other-only", DUE, { assignee_ids: [OTHER] }),
  action("both", DUE, { assignee_ids: [VIEWER, OTHER] }),
  action("undated", None),
  action("before-previous", Some("2026-11-10T12:00:00"), { coaching_session_id: OLDER.id }),
  action("created-today", Some("2026-11-18T12:00:00"), { coaching_session_id: TODAY.id }),
];
const REL_2_ACTIONS = [action("rel-2-open", Some("2026-11-19T09:00:00"), { coaching_session_id: "s-rel-2-old" })];

const ACTIONS_BY_REL: Record<Id, Action[]> = { [REL_1]: REL_1_ACTIONS, [REL_2]: REL_2_ACTIONS };
const SESSIONS_BY_REL: Record<Id, EnrichedCoachingSession[]> = {
  [REL_1]: [OLDER, LAST_WEEK, TODAY],
  [REL_2]: [FRIDAY],
};

const isViewers = (a: Action) => (a.assignee_ids ?? []).includes(VIEWER);
const VIEWER_ACTIONS: ReadonlyMap<Id, Action[]> = new Map(
  Object.entries(ACTIONS_BY_REL).map(([rel, actions]) => [rel, actions.filter(isViewers)])
);

const h = vi.hoisted(() => ({ refresh: () => {} }));

vi.mock("@/lib/api/user-actions", () => ({
  useUserActionsList: (_: Id, params: { coaching_session_id?: Id; coaching_relationship_id?: Id }) => ({
    actions: params.coaching_relationship_id
      ? ACTIONS_BY_REL[params.coaching_relationship_id]
      : Object.values(ACTIONS_BY_REL).flat().filter((a) => a.coaching_session_id === params.coaching_session_id),
    isLoading: false,
    isError: undefined,
    refresh: h.refresh,
  }),
}));

vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-sessions")>()),
  useCoachingSessionList: (relId: Id) => ({
    coachingSessions: SESSIONS_BY_REL[relId],
    isLoading: false,
    isError: undefined,
    refresh: h.refresh,
  }),
  useNearestEachCoachingSessions: () => ({ sessions: NEAREST, isLoading: false, isError: false }),
}));

vi.mock("@/lib/hooks/use-briefing-sessions", () => ({
  useBriefingSessions: () => ({ sessions: BRIEFING, isLoading: false, isError: false, refresh: h.refresh, now: NOW }),
}));

vi.mock("@/lib/api/relationship-actions", () => ({
  useBatchRelationshipActionsGrouped: () => ({
    actionsByRelationship: VIEWER_ACTIONS,
    isLoading: false,
    isError: false,
    refresh: h.refresh,
  }),
  useForgetActionsOnOrganizationChange: () => {},
}));

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: VIEWER, userSession: { roles: [] } }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => TZ }));

vi.mock("@/lib/api/actions", () => ({
  useActionMutation: () => ({
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    isLoading: false,
    error: null,
  }),
}));

vi.mock("swr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("swr")>();
  return { ...actual, useSWRConfig: () => ({ mutate: vi.fn() }) };
});

// This week's sessions, and each relationship's last session before now.
const BRIEFING = [TODAY, FRIDAY];
const NEAREST = [LAST_WEEK];

const sorted = (ids: Id[]) => [...ids].sort();

function panelDue(target: EnrichedCoachingSession): Id[] {
  const review = renderHook(() =>
    usePanelActions({
      userId: VIEWER,
      coachingSessionId: target.id,
      coachingRelationshipId: target.coaching_relationship_id,
      sessionDate: target.date,
      nameOf: noName,
    })
  ).result.current.reviewActions;
  return sorted(review.filter((a) => isViewers(a) && isOpenAction(a)).map((a) => a.id));
}

function yourTasksDue(target: EnrichedCoachingSession): Id[] {
  const { state } = renderHook(() => useYourTasks()).result.current;
  if (state.kind !== YourTasksStateKind.Loaded) throw new Error(`state is ${state.kind}`);
  const tasks: Task[] = Object.values(state.tasks).flat();
  return sorted(
    tasks.flatMap((t) => (t.kind === TaskKind.ActionDue && t.session.id === target.id ? [t.action.id] : []))
  );
}

describe("Your tasks due parity with the Due tab", () => {
  const originalNow = Settings.now;

  beforeEach(() => {
    Settings.now = () => NOW.toMillis();
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it.each([
    ["today's session", TODAY, ["both", "in-progress", "not-started"]],
    ["Friday's session", FRIDAY, ["rel-2-open"]],
  ])("matches the Due tab at %s", (_, target, expected) => {
    expect(yourTasksDue(target)).toEqual(panelDue(target));
    expect(yourTasksDue(target)).toEqual(expected);
  });
});
