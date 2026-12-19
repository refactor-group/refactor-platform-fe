import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import type { NearestEachQuery } from "@/lib/api/coaching-sessions";
import { TaskWindow } from "@/lib/briefing-window";
import { useYourTasks, YourTasksStateKind, type YourTasksState } from "@/lib/hooks/use-your-tasks";
import { toSessionDate } from "@/lib/session-window";
import { type Task, TaskKind } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { ItemStatus } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import { createMockAction, createMockEnrichedSession } from "../../test-utils";

const CHICAGO = "America/Chicago";
const VIEWER = "coach-1";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: CHICAGO });
const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

function session(id: string, start: string, rel = "rel-1"): EnrichedCoachingSession {
  return createMockEnrichedSession({
    id,
    coaching_relationship_id: rel,
    date: toSessionDate(local(start)),
    topics: Some([]),
  });
}

function action(id: string, due: string): Action {
  return createMockAction({
    id,
    coaching_session_id: "prev",
    due_by: Some(local(due)),
    created_at: local("2026-11-01T09:00:00"),
    assignee_ids: [VIEWER],
    status: ItemStatus.NotStarted,
  });
}

const h = vi.hoisted(() => ({
  userId: "coach-1",
  orgId: "org-1" as string | null,
  briefing: {} as Record<string, unknown>,
  actions: {} as Record<string, unknown>,
  nearest: {} as Record<string, unknown>,
  actionArgs: [] as [Option<Id>, Id[]][],
  queries: [] as Option<NearestEachQuery>[],
}));

vi.mock("@/lib/hooks/use-briefing-sessions", () => ({ useBriefingSessions: () => h.briefing }));
vi.mock("@/lib/api/user-actions", () => ({
  useUserActionsByRelationship: (userId: Option<Id>, relationshipIds: Id[]) => {
    h.actionArgs.push([userId, relationshipIds]);
    return h.actions;
  },
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-sessions")>()),
  useNearestEachCoachingSessions: (query: Option<NearestEachQuery>) => {
    h.queries.push(query);
    return h.nearest;
  },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: h.userId }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: h.orgId }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => CHICAGO,
  useProfileTimezone: () => CHICAGO,
}));

const TODAY = session("t", "2026-11-19T14:00:00");
const FRIDAY = session("f", "2026-11-20T10:00:00", "rel-2");
const PREV = session("prev", "2026-11-12T14:00:00");

function setData({
  sessions = [TODAY],
  actionsByRelationship = new Map<Id, Action[]>(),
  nearestSessions = [] as EnrichedCoachingSession[],
  briefing = {},
  actions = {},
  nearest = {},
} = {}) {
  h.briefing = { sessions, isLoading: false, isError: false, refresh: vi.fn(), now: NOW, ...briefing };
  h.actions = { actionsByRelationship, isLoading: false, isError: false, refresh: vi.fn(), ...actions };
  h.nearest = { sessions: nearestSessions, isLoading: false, isError: false, refresh: vi.fn(), ...nearest };
}

const lastQuery = () => h.queries[h.queries.length - 1];
const render = () => renderHook(() => useYourTasks());
const loaded = (state: YourTasksState) => {
  if (state.kind !== YourTasksStateKind.Loaded) throw new Error(`state is ${state.kind}`);
  return state;
};
const actionIds = (tasks: Task[]) =>
  tasks.flatMap((t) => (t.kind === TaskKind.ActionDue ? [t.action.id] : []));

describe("useYourTasks", () => {
  const originalNow = Settings.now;

  beforeEach(() => {
    Settings.now = () => NOW.toMillis();
    h.userId = VIEWER;
    h.orgId = "org-1";
    h.actionArgs = [];
    h.queries = [];
    setData();
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it("waits for the viewer and the organization", () => {
    h.orgId = null;
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Loading);
    expect(h.actionArgs.at(-1)![0]).toEqual(None);

    h.orgId = "org-1";
    h.userId = "";
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Loading);
    expect(h.actionArgs.at(-1)![0]).toEqual(None);
  });

  it("asks for the Due-tab actions of both windows' relationships only", () => {
    setData({ sessions: [session("past", "2026-11-17T14:00:00", "rel-past"), TODAY, FRIDAY] });
    render();
    const [userId, ids] = h.actionArgs.at(-1)!;
    expect([userId, [...ids].sort()]).toEqual([Some(VIEWER), ["rel-1", "rel-2"]]);
  });

  it.each([
    ["briefing", { briefing: { isLoading: true } }],
    ["actions", { actions: { isLoading: true } }],
    ["nearest", { nearest: { isLoading: true } }],
  ])("is Loading while the %s request loads", (_, data) => {
    setData(data);
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Loading);
  });

  it.each([
    ["briefing", { briefing: { isError: true } }],
    ["actions", { actions: { isError: true } }],
    ["nearest", { nearest: { isError: new Error("boom") } }],
  ])("is Error when the %s request fails, even while all load", (_, failing) => {
    const loading = { isLoading: true };
    setData({
      briefing: { ...loading, ...("briefing" in failing ? failing.briefing : {}) },
      actions: { ...loading, ...("actions" in failing ? failing.actions : {}) },
      nearest: { ...loading, ...("nearest" in failing ? failing.nearest : {}) },
    });
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Error);
  });

  it("keeps the loaded cards when a revalidation fails", () => {
    const { result, rerender } = render();
    const before = loaded(result.current.state);

    setData({ actions: { isError: true } });
    rerender();
    expect(result.current.state).toBe(before);
  });

  it("asks /nearest about the window's relationships in sorted order", () => {
    setData({ sessions: [session("early", "2026-11-19T11:00:00", "rel-b"), session("late", "2026-11-19T16:00:00", "rel-a")] });
    render();
    const query = lastQuery();
    expect(query.some && query.val.relationshipIds).toEqual(["rel-a", "rel-b"]);
  });

  it("never shows the previous organization's tasks after an org switch", () => {
    const actionsByRelationship = new Map([["rel-1", [action("recent", "2026-11-17T12:00:00")]]]);
    setData({ actionsByRelationship, nearestSessions: [PREV] });
    const { result, rerender } = render();
    expect(loaded(result.current.state).tasks[TaskWindow.Today]).not.toHaveLength(0);

    h.orgId = "org-2";
    setData({
      sessions: [session("other", "2026-11-19T15:00:00", "rel-9")],
      actionsByRelationship,
      nearestSessions: [PREV],
      actions: { isLoading: true },
      nearest: { isLoading: true },
    });
    rerender();
    expect(result.current.state.kind).toBe(YourTasksStateKind.Loading);
  });

  it("skips /nearest with no window sessions and still loads", () => {
    setData({ sessions: [session("past", "2026-11-17T14:00:00")] });
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Loaded);
    expect(lastQuery()).toEqual(None);
  });

  it("asks /nearest about the relationships of both windows' sessions only", () => {
    const past = session("past", "2026-11-17T14:00:00", "rel-past");
    const nextWeek = session("later", "2026-11-25T14:00:00", "rel-later");
    const secondToday = session("t2", "2026-11-19T16:00:00");
    setData({ sessions: [past, TODAY, secondToday, FRIDAY, nextWeek] });
    render();
    const query = lastQuery();
    expect(query.some && [...query.val.relationshipIds].sort()).toEqual(["rel-1", "rel-2"]);
  });

  it("finds the previous session in what /nearest returns", () => {
    const old = action("old", "2026-11-10T12:00:00");
    const recent = action("recent", "2026-11-17T12:00:00");
    const actionsByRelationship = new Map([["rel-1", [old, recent]]]);

    setData({ actionsByRelationship, nearestSessions: [PREV] });
    expect(actionIds(loaded(render().result.current.state).tasks[TaskWindow.Today])).toEqual(["recent"]);

    setData({ actionsByRelationship });
    expect(actionIds(loaded(render().result.current.state).tasks[TaskWindow.Today])).toEqual(["old", "recent"]);
  });

  it("is Loading while /nearest first loads", () => {
    setData({ nearest: { isLoading: true } });
    expect(render().result.current.state.kind).toBe(YourTasksStateKind.Loading);
  });

  it("stays Loaded on the kept sessions while /nearest refetches", () => {
    const actionsByRelationship = new Map([
      ["rel-1", [action("old", "2026-11-10T12:00:00"), action("recent", "2026-11-17T12:00:00")]],
    ]);
    setData({ actionsByRelationship, nearestSessions: [PREV] });
    const { result, rerender } = render();
    expect(result.current.state.kind).toBe(YourTasksStateKind.Loaded);

    setData({ actionsByRelationship, nearestSessions: [PREV], nearest: { isLoading: true } });
    rerender();
    expect(actionIds(loaded(result.current.state).tasks[TaskWindow.Today])).toEqual(["recent"]);
  });

  describe("when a new relationship joins the windows", () => {
    const PREV_2 = session("prev-2", "2026-11-13T10:00:00", "rel-2");
    const actionsByRelationship = new Map([
      ["rel-1", [action("recent", "2026-11-17T12:00:00")]],
      ["rel-2", [action("old-2", "2026-11-11T12:00:00"), action("recent-2", "2026-11-16T12:00:00")]],
    ]);

    function grow() {
      setData({ actionsByRelationship, nearestSessions: [PREV] });
      const hook = render();
      const before = hook.result.current.state;
      setData({
        sessions: [TODAY, FRIDAY],
        actionsByRelationship,
        nearestSessions: [PREV],
        nearest: { isLoading: true },
      });
      hook.rerender();
      return { ...hook, before };
    }

    it("holds the last Loaded state while its previous session loads", () => {
      const { result, before } = grow();
      expect(before.kind).toBe(YourTasksStateKind.Loaded);
      expect(result.current.state).toBe(before);
    });

    it("counts its tasks from its previous session once /nearest lands", () => {
      const { result, rerender, before } = grow();
      setData({ sessions: [TODAY, FRIDAY], actionsByRelationship, nearestSessions: [PREV, PREV_2] });
      rerender();
      expect(result.current.state).not.toBe(before);
      expect(actionIds(loaded(result.current.state).tasks[TaskWindow.ThisWeek])).toEqual(["recent-2"]);
    });
  });

  it("refreshes the sessions, the actions, and the previous sessions", () => {
    const { result } = render();
    result.current.refresh();
    expect(h.briefing.refresh).toHaveBeenCalledTimes(1);
    expect(h.actions.refresh).toHaveBeenCalledTimes(1);
    expect(h.nearest.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the same state and refresh across unrelated renders", () => {
    const { result, rerender } = render();
    const { state, refresh } = result.current;
    rerender();
    expect(result.current.state).toBe(state);
    expect(result.current.refresh).toBe(refresh);
  });
});
