import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { TaskWindow } from "@/lib/briefing-window";
import { actionsDueAt } from "@/lib/actions-due";
import { PreparationKind } from "@/lib/session-readiness";
import { toSessionDate } from "@/lib/session-window";
import {
  type Task,
  type TaskInput,
  TaskKind,
  TopicsSummaryKind,
  isActionDueAt,
  sessionRows,
  tasksByWindow,
  unreviewedTaskCount,
  windowSessions,
} from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession, microsWireOf } from "../test-utils";

const CHICAGO = "America/Chicago";
const TOKYO = "Asia/Tokyo";
const VIEWER = "coach-1";
const OTHER = "coachee-1";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: CHICAGO });

const local = (iso: string, zone = CHICAGO) => DateTime.fromISO(iso, { zone });

function topic(user_id: string) {
  return { ...defaultCoachingSessionTopic(), user_id, created_at: local("2026-11-01T09:00:00") };
}

const READY = Some([topic(VIEWER)]);

function session(
  id: string,
  start: string,
  overrides: Partial<EnrichedCoachingSession> = {},
  zone = CHICAGO
): EnrichedCoachingSession {
  return createMockEnrichedSession({ id, date: toSessionDate(local(start, zone)), topics: READY, ...overrides });
}

function action(id: string, due: string, overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id,
    coaching_session_id: "prev",
    due_by: Some(local(due)),
    created_at: local("2026-11-01T09:00:00"),
    assignee_ids: [VIEWER],
    status: ItemStatus.NotStarted,
    ...overrides,
  });
}

const PREV = session("prev", "2026-11-12T14:00:00");

const UPDATED = local("2026-11-10T09:00:00");
const REVIEWED = { updated_at: UPDATED, viewer_last_reviewed_at: Some(microsWireOf(UPDATED)) };

function input(
  sessions: EnrichedCoachingSession[],
  actions: Action[] = [],
  overrides: Partial<TaskInput> = {}
): TaskInput {
  return {
    sessions,
    actionsByRelationship: new Map([["rel-1", actions]]),
    history: [PREV, ...sessions],
    viewerId: VIEWER,
    now: NOW,
    timezone: CHICAGO,
    dueZone: CHICAGO,
    ...overrides,
  };
}

const ids = (sessions: EnrichedCoachingSession[]) => sessions.map((s) => s.id);
const taskIds = (tasks: Task[]) => tasks.map((t) => t.id);

describe("window sessions", () => {
  it("Today includes a later session and excludes one that has started", () => {
    const sessions = [session("started", "2026-11-19T09:00:00"), session("later", "2026-11-19T14:00:00")];
    expect(ids(windowSessions(TaskWindow.Today, input(sessions)))).toEqual(["later"]);
  });

  it("ThisWeek runs through Sunday and stops before next Monday", () => {
    const sessions = [
      session("fri", "2026-11-20T10:00:00"),
      session("sun", "2026-11-22T16:00:00"),
      session("mon", "2026-11-23T10:00:00"),
    ];
    expect(ids(windowSessions(TaskWindow.ThisWeek, input(sessions)))).toEqual(["fri", "sun"]);
  });

  it("ThisWeek on Sunday holds next Monday only", () => {
    const sessions = [session("mon", "2026-11-23T10:00:00"), session("tue", "2026-11-24T10:00:00")];
    const sunday = input(sessions, [], { now: local("2026-11-22T08:00:00") });
    expect(ids(windowSessions(TaskWindow.ThisWeek, sunday))).toEqual(["mon"]);
  });
});

describe("prepare", () => {
  const today = (overrides: Partial<EnrichedCoachingSession>) =>
    tasksByWindow(input([session("t", "2026-11-19T14:00:00", overrides)]))[TaskWindow.Today];

  it("asks to set topics when there are none", () => {
    expect(today({ topics: None })).toEqual([
      expect.objectContaining({ kind: TaskKind.Prepare, id: "prepare:t", preparation: { kind: PreparationKind.Set } }),
    ]);
  });

  it("asks to review the other person's unseen topics", () => {
    expect(today({ topics: Some([topic(OTHER), topic(OTHER)]), viewer_last_viewed_at: None })).toEqual([
      expect.objectContaining({ id: "prepare:t", preparation: { kind: PreparationKind.Review, newCount: 2 } }),
    ]);
  });

  it("has no task when the only topics are the viewer's own", () => {
    expect(today({ topics: Some([topic(VIEWER)]) })).toEqual([]);
  });
});

describe("Due set", () => {
  const t = session("t", "2026-11-19T14:00:00");
  const clock = { now: NOW, timezone: CHICAGO, dueZone: CHICAGO };
  const today = (actions: Action[]) => tasksByWindow(input([t], actions))[TaskWindow.Today];

  it("makes every action a task, whoever it's assigned to and whatever its status", () => {
    const actions = [
      action("completed", "2026-11-17T12:00:00", { status: ItemStatus.Completed }),
      action("mine", "2026-11-17T12:00:00"),
      action("theirs", "2026-11-17T12:00:00", { assignee_ids: [OTHER] }),
    ];
    const data = input([t], actions);
    expect(taskIds(tasksByWindow(data)[TaskWindow.Today]).sort()).toEqual([
      "action:completed",
      "action:mine",
      "action:theirs",
    ]);
    expect(actions.every((a) => isActionDueAt(a, t, data))).toBe(true);
  });

  it("counts the unreviewed actions, and only an open one turns the row amber", () => {
    const tasks = today([
      action("reviewed-done", "2026-11-17T12:00:00", { status: ItemStatus.Completed, ...REVIEWED }),
      action("unreviewed-done", "2026-11-17T12:00:00", { status: ItemStatus.Completed }),
      action("unreviewed-open", "2026-11-17T12:00:00"),
    ]);
    expect(unreviewedTaskCount(tasks)).toBe(2);
    const [row] = sessionRows(tasks, clock);
    expect(row.actions).toEqual({ count: 2, urgent: true });
  });

  it("never turns the row amber for a completed action awaiting review", () => {
    const tasks = today([action("unreviewed-done", "2026-11-17T12:00:00", { status: ItemStatus.Completed })]);
    expect(unreviewedTaskCount(tasks)).toBe(1);
    const [row] = sessionRows(tasks, clock);
    expect(row.actions).toEqual({ count: 1, urgent: false });
  });

  it("gives a Ready session whose actions are all reviewed no row", () => {
    const tasks = today([
      action("done", "2026-11-17T12:00:00", { status: ItemStatus.Completed, ...REVIEWED }),
      action("open", "2026-11-17T12:00:00", REVIEWED),
    ]);
    expect(tasks).toHaveLength(2);
    expect(unreviewedTaskCount(tasks)).toBe(0);
    expect(sessionRows(tasks, clock)).toEqual([]);
  });
});

describe("parity with the Due tab", () => {
  it("matches the Due tab's set", () => {
    const actions = [
      action("in-window", "2026-11-14T12:00:00"),
      action("on-prev-day", "2026-11-12T08:00:00", { status: ItemStatus.InProgress }),
      action("before-prev", "2026-11-11T12:00:00"),
      action("after", "2026-11-20T12:00:00"),
      action("done", "2026-11-15T12:00:00", { status: ItemStatus.Completed }),
      action("theirs", "2026-11-15T12:00:00", { assignee_ids: [OTHER] }),
      action("created-here", "2026-11-15T12:00:00", { coaching_session_id: "t" }),
      action("undated", "2026-11-15T12:00:00", { due_by: None }),
    ];
    const data = input([session("t", "2026-11-19T14:00:00")], actions);
    const expected = actionsDueAt(actions, data.history, "t", CHICAGO).map((a) => `action:${a.id}`);
    expect(taskIds(tasksByWindow(data)[TaskWindow.Today]).sort()).toEqual(expected.sort());
    expect(expected).toHaveLength(4);
  });
});

describe("fell due before the previous session", () => {
  it("is not a task", () => {
    const data = input([session("t", "2026-11-19T14:00:00")], [action("old", "2026-11-10T12:00:00")]);
    expect(tasksByWindow(data)[TaskWindow.Today]).toEqual([]);
  });
});

describe("cross-window claim", () => {
  it("gives an action both sessions claim to the earlier one only", () => {
    const sessions = [session("t", "2026-11-19T14:00:00"), session("f", "2026-11-20T10:00:00")];
    const data = input(sessions, [action("a", "2026-11-19T09:00:00")]);
    expect(actionsDueAt(data.actionsByRelationship.get("rel-1") ?? [], data.history, "f", CHICAGO)).toHaveLength(1);
    const tasks = tasksByWindow(data);
    expect(taskIds(tasks[TaskWindow.Today])).toEqual(["action:a"]);
    expect(taskIds(tasks[TaskWindow.ThisWeek])).toEqual([]);
  });
});

describe("no window session", () => {
  it("leaves out actions in a relationship with no session in either window", () => {
    const elsewhere = session("rel-2-prev", "2026-11-10T14:00:00", { coaching_relationship_id: "rel-2" });
    const data: TaskInput = {
      ...input([session("t", "2026-11-19T14:00:00")]),
      actionsByRelationship: new Map([["rel-2", [action("x", "2026-11-18T12:00:00")]]]),
    };
    data.history.push(elsewhere);
    const tasks = tasksByWindow(data);
    expect([...tasks[TaskWindow.Today], ...tasks[TaskWindow.ThisWeek]]).toEqual([]);
  });
});

describe("order", () => {
  it("puts sessions in start order whatever the input order", () => {
    const sessions = [
      session("late", "2026-11-20T15:00:00", { topics: None, coaching_relationship_id: "rel-2" }),
      session("early", "2026-11-20T10:00:00", { topics: None }),
    ];
    expect(taskIds(tasksByWindow(input(sessions))[TaskWindow.ThisWeek])).toEqual(["prepare:early", "prepare:late"]);
  });

  it("puts Prepare first, then actions by due date", () => {
    const data = input(
      [session("t", "2026-11-19T14:00:00", { topics: None })],
      [action("later", "2026-11-18T12:00:00"), action("sooner", "2026-11-16T12:00:00")]
    );
    expect(taskIds(tasksByWindow(data)[TaskWindow.Today])).toEqual(["prepare:t", "action:sooner", "action:later"]);
  });

  it("breaks a due date tie by creation", () => {
    const data = input(
      [session("t", "2026-11-19T14:00:00")],
      [
        action("newer", "2026-11-16T12:00:00", { created_at: local("2026-11-03T09:00:00") }),
        action("older", "2026-11-16T12:00:00", { created_at: local("2026-11-02T09:00:00") }),
      ]
    );
    expect(taskIds(tasksByWindow(data)[TaskWindow.Today])).toEqual(["action:older", "action:newer"]);
  });
});

describe("rows", () => {
  const clock = { now: NOW, timezone: CHICAGO, dueZone: CHICAGO };
  const t = session("t", "2026-11-19T14:00:00");
  const prepare = (preparation: { kind: PreparationKind.Set } | { kind: PreparationKind.Review; newCount: number }): Task => ({
    kind: TaskKind.Prepare,
    id: `prepare:${t.id}`,
    session: t,
    preparation,
  });
  const due = (a: Action): Task => ({ kind: TaskKind.ActionDue, id: `action:${a.id}`, session: t, action: a });

  it("has a row only for sessions with tasks, led by the first task", () => {
    const sessions = [
      session("ready", "2026-11-19T12:00:00"),
      session("unprepared", "2026-11-19T14:00:00", { topics: None }),
    ];
    const rows = sessionRows(tasksByWindow(input(sessions))[TaskWindow.Today], clock);
    expect(rows.map((r) => [r.session.id, r.firstTaskId])).toEqual([["unprepared", "prepare:unprepared"]]);
  });

  it("summarizes the topics", () => {
    const [noTopics] = sessionRows([prepare({ kind: PreparationKind.Set })], clock);
    const [review] = sessionRows([prepare({ kind: PreparationKind.Review, newCount: 3 })], clock);
    const [ready] = sessionRows([due(action("a", "2026-11-20T12:00:00"))], clock);
    expect(noTopics.topics).toEqual({ kind: TopicsSummaryKind.NoTopics });
    expect(review.topics).toEqual({ kind: TopicsSummaryKind.New, count: 3 });
    expect(ready.topics).toEqual({ kind: TopicsSummaryKind.Ready });
  });

  it("counts the action tasks", () => {
    const [none] = sessionRows([prepare({ kind: PreparationKind.Set })], clock);
    const [two] = sessionRows(
      [prepare({ kind: PreparationKind.Set }), due(action("a", "2026-11-20T12:00:00")), due(action("b", "2026-11-21T12:00:00"))],
      clock
    );
    expect(none.actions.count).toBe(0);
    expect(two.actions.count).toBe(2);
    expect(two.firstTaskId).toBe("prepare:t");
  });

  it.each([
    ["overdue", "2026-11-17T12:00:00", true],
    ["due today", "2026-11-19T18:00:00", true],
    ["due tomorrow", "2026-11-20T12:00:00", false],
  ])("is urgent for an action %s: %s", (_, dueAt, urgent) => {
    const [row] = sessionRows([due(action("a", dueAt))], clock);
    expect(row.actions.urgent).toBe(urgent);
  });
});

describe("day boundary in a non-browser zone", () => {
  let hostZone: typeof Settings.defaultZone;
  beforeEach(() => {
    hostZone = Settings.defaultZone;
    Settings.defaultZone = "utc";
  });
  afterEach(() => {
    Settings.defaultZone = hostZone;
  });

  it("puts a session just after the zone's midnight in ThisWeek, not Today", () => {
    const now = local("2026-11-19T10:00:00", TOKYO).toUTC();
    const s = session("tokyo", "2026-11-20T00:30:00", {}, TOKYO);
    const data = input([s], [], { now, timezone: TOKYO });
    expect(ids(windowSessions(TaskWindow.Today, data))).toEqual([]);
    expect(ids(windowSessions(TaskWindow.ThisWeek, data))).toEqual(["tokyo"]);
  });
});
