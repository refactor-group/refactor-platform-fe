import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { type StepRail, type StepRailItem, StepRailKind } from "@/components/ui/step-dialog";
import { TaskWindow } from "@/lib/briefing-window";
import { YourTasksStateKind, type YourTasksState } from "@/lib/hooks/use-your-tasks";
import {
  CurrentBodyKind,
  RailHeaderKind,
  YOUR_TASKS_SAVE_TOAST,
  type YourTasksDialogModel,
  useYourTasksDialog,
} from "@/lib/hooks/use-your-tasks-dialog";
import { toSessionDate } from "@/lib/session-window";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import type { Week } from "@/lib/week-grid/week";
import { type TaskInput, actionTaskId, prepareTaskId, tasksByWindow } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession, mockParticipants } from "../../test-utils";

const CHICAGO = "America/Chicago";
const VIEWER = "coach-1";
const OTHER = "coachee-1";
const NOW = DateTime.fromISO("2026-08-18T14:00:00", { zone: CHICAGO });
const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

const h = vi.hoisted(() => ({
  tasks: {} as unknown,
  week: { sessions: [] as unknown[], isLoading: false, isError: false, refresh: () => {} },
  weeks: [] as unknown[],
  topicHookArgs: [] as unknown[][],
  create: vi.fn(),
  updateTopic: vi.fn(),
  deleteTopic: vi.fn(),
  reorder: vi.fn(),
  markViewed: vi.fn(),
  updateAction: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastDismiss: vi.fn(),
  reducedMotion: vi.fn(() => false),
}));

vi.mock("@/lib/hooks/use-your-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks")>()),
  useYourTasks: () => h.tasks,
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: (week: unknown) => {
    h.weeks.push(week);
    return h.week;
  },
}));
vi.mock("@/lib/api/coaching-session-topics", () => ({
  useCoachingSessionTopicWrites: (...args: unknown[]) => {
    h.topicHookArgs.push(args);
    return { create: h.create, update: h.updateTopic, delete: h.deleteTopic, reorder: h.reorder };
  },
  useCoachingSessionTopicMutation: (...args: unknown[]) => {
    h.topicHookArgs.push(args);
    throw new Error("The dialog binds topic writes per call");
  },
}));
vi.mock("@/lib/api/coaching-session-views", () => ({ CoachingSessionViewApi: { markViewed: h.markViewed } }));
vi.mock("@/lib/api/actions", () => ({ useActionMutation: () => ({ update: h.updateAction }) }));
vi.mock("@/lib/hooks/use-sse-cache-invalidation", () => ({ useRefreshCoachingSessions: () => h.refresh }));
vi.mock("@/lib/toast", () => ({ toast: { error: h.toastError, dismiss: h.toastDismiss } }));
vi.mock("@/lib/utils/motion", () => ({ prefersReducedMotion: h.reducedMotion }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => CHICAGO }));

const newTopic = (id: string) => ({
  ...defaultCoachingSessionTopic(),
  id,
  user_id: OTHER,
  created_at: local("2026-08-17T09:00:00"),
});

function personSession(id: string, first: string, start: string, overrides: Partial<EnrichedCoachingSession> = {}) {
  return createMockEnrichedSession({
    id,
    coaching_relationship_id: `rel-${id}`,
    date: toSessionDate(local(start)),
    topics: None,
    participants: Some(mockParticipants(VIEWER, OTHER, RelationshipKind.Coaching, { coachee: { first_name: first, last_name: "Doe" } })),
    ...overrides,
  });
}

const EHAB = personSession("ehab", "Ehab", "2026-08-18T14:30:00", { topics: Some([newTopic("t1"), newTopic("t2")]) });
const PRIYA = personSession("priya", "Priya", "2026-08-18T16:30:00");

function dueAction(id: string, rel: string, body: string, created: string, overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id,
    body,
    coaching_session_id: "old",
    due_by: Some(local("2026-08-18T09:00:00")),
    created_at: local(created),
    updated_at: local(created),
    status_changed_at: local(created),
    assignee_ids: [VIEWER],
    status: ItemStatus.InProgress,
    ...overrides,
  });
}

const A1 = dueAction("a1", "ehab", "Draft the hiring plan", "2026-08-01T09:00:00");
const A2 = dueAction("a2", "ehab", "Share the Q3 roadmap", "2026-08-02T09:00:00");
const A3 = dueAction("a3", "priya", "Send the offsite agenda", "2026-08-03T09:00:00");

const EHAB_PREPARE = prepareTaskId("ehab");
const PRIYA_PREPARE = prepareTaskId("priya");
const STEP_A1 = actionTaskId("a1");
const STEP_A2 = actionTaskId("a2");
const STEP_A3 = actionTaskId("a3");

function loaded(
  sessions: EnrichedCoachingSession[] = [EHAB, PRIYA],
  byRel: Record<string, Action[]> = { "rel-ehab": [A1, A2], "rel-priya": [A3] }
): YourTasksState {
  const input: TaskInput = {
    sessions,
    actionsByRelationship: new Map(Object.entries(byRel)),
    history: sessions,
    viewerId: VIEWER,
    now: NOW,
    timezone: CHICAGO,
  };
  return { kind: YourTasksStateKind.Loaded, input, tasks: tasksByWindow(input) };
}

function setTasks(state: YourTasksState) {
  h.tasks = { state, refresh: () => {}, now: NOW };
}

const windowRequest = (start: Option<string> = None): YourTasksRequest => ({ kind: "window", window: TaskWindow.Today, start });

function open(request: YourTasksRequest = windowRequest(), onClose = vi.fn()) {
  const hook = renderHook(({ req }) => useYourTasksDialog(req, onClose), { initialProps: { req: request } });
  const model = (): YourTasksDialogModel => {
    const result = hook.result.current;
    if (result.none) throw new Error("Dialog has no model");
    return result.val;
  };
  return { ...hook, model, onClose };
}

function railSteps(rail: StepRail): StepRailItem[] {
  return rail.kind === StepRailKind.Grouped ? rail.groups.flatMap((group) => group.steps) : rail.steps;
}

function row(model: YourTasksDialogModel, id: string): StepRailItem {
  const found = railSteps(model.rail).find((item) => item.id === id);
  if (!found) throw new Error(`No row ${id}`);
  return found;
}

function confirm(model: YourTasksDialogModel) {
  const { lead } = model;
  if (lead.kind !== "confirm") throw new Error(`Lead is ${lead.kind}`);
  act(() => lead.onConfirm());
}

function leadText(model: YourTasksDialogModel): string {
  const { lead } = model;
  switch (lead.kind) {
    case "confirm":
      return `confirm:${lead.label}`;
    case "hint":
      return `hint:${lead.text}`;
    case "none":
      return "none";
  }
}

function typeDraft(model: YourTasksDialogModel, value: string) {
  const { current } = model;
  if (current.kind !== CurrentBodyKind.Prepare) throw new Error("Not a Prepare step");
  act(() => current.draft.onChange(value));
}

function draftOf(model: YourTasksDialogModel): string {
  const { current } = model;
  if (current.kind !== CurrentBodyKind.Prepare) throw new Error("Not a Prepare step");
  return current.draft.value;
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function lastToastAction(): () => void {
  const options = h.toastError.mock.calls.at(-1)?.[1] as { action: { label: string; onClick: () => void } };
  expect(options.action.label).toBe("Try again");
  return options.action.onClick;
}

const originalNow = Settings.now;

beforeEach(() => {
  vi.useFakeTimers();
  Settings.now = () => NOW.toMillis();
  setTasks(loaded());
  h.week = { sessions: [], isLoading: false, isError: false, refresh: () => {} };
  h.weeks = [];
  h.topicHookArgs = [];
  [h.create, h.updateTopic, h.deleteTopic, h.reorder, h.markViewed, h.updateAction].forEach((fn) =>
    fn.mockReset().mockResolvedValue({})
  );
  [h.refresh, h.toastError, h.toastDismiss].forEach((fn) => fn.mockReset());
  h.reducedMotion.mockReset().mockReturnValue(false);
});

afterEach(() => {
  vi.useRealTimers();
  Settings.now = originalNow;
});

describe("useYourTasksDialog", () => {
  it("freezes the snapshot at open", () => {
    const { model, rerender } = open();
    expect(railSteps(model().rail)).toHaveLength(5);
    const a4 = dueAction("a4", "priya", "Book the venue", "2026-08-04T09:00:00");
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [A1, A2], "rel-priya": [A3, a4] }));
    rerender({ req: windowRequest() });
    expect(railSteps(model().rail)).toHaveLength(5);
  });

  it("opens on the requested step, else the first undone one", () => {
    expect(open(windowRequest(Some(PRIYA_PREPARE))).model().focusKey).toBe(PRIYA_PREPARE);
    expect(open(windowRequest(Some("prepare:elsewhere"))).model().focusKey).toBe(EHAB_PREPARE);
    expect(open().model().focusKey).toBe(EHAB_PREPARE);
  });

  it("adds the draft, marks the session viewed, then advances", async () => {
    const { model } = open();
    typeDraft(model(), "Hiring plan");
    confirm(model());
    await flush();
    expect(h.create).toHaveBeenCalledWith("ehab", "Hiring plan");
    expect(h.markViewed).toHaveBeenCalledWith("ehab");
    expect(h.create.mock.invocationCallOrder[0]).toBeLessThan(h.markViewed.mock.invocationCallOrder[0]);
    expect(h.refresh).toHaveBeenCalled();
    expect(h.markViewed.mock.invocationCallOrder[0]).toBeLessThan(h.refresh.mock.invocationCallOrder[0]);
    expect(draftOf(model())).toBe("");
    expect(row(model(), EHAB_PREPARE).done).toBe(true);
    expect(model().focusKey).toBe(EHAB_PREPARE);
    advance(600);
    expect(model().focusKey).toBe(STEP_A1);
  });

  it("marks prepared without adding a topic when the draft is empty", async () => {
    const { model } = open();
    confirm(model());
    await flush();
    expect(h.create).not.toHaveBeenCalled();
    expect(h.markViewed).toHaveBeenCalledWith("ehab");
  });

  it("retries Mark prepared from the stage that failed", async () => {
    h.markViewed.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    typeDraft(model(), "Hiring plan");
    confirm(model());
    await flush();
    expect(h.toastError).toHaveBeenCalledWith(
      "Couldn't mark this prepared",
      expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST, action: expect.objectContaining({ label: "Try again" }) })
    );
    expect(leadText(model())).toBe("confirm:Mark prepared");
    expect(row(model(), EHAB_PREPARE).done).toBe(false);
    const retry = lastToastAction();
    act(() => retry());
    await flush();
    expect(h.markViewed).toHaveBeenCalledTimes(2);
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(row(model(), EHAB_PREPARE).done).toBe(true);
  });

  it("marks an action completed and holds it done while live data catches up", async () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    expect(h.updateAction).toHaveBeenCalledWith("a1", { ...A1, status: ItemStatus.Completed });
    expect(leadText(model())).toBe("hint:Completed. Change the status to reopen it.");
    await flush();
    setTasks(loaded());
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(row(model(), STEP_A1).done).toBe(true);
    const completed = { ...A1, status: ItemStatus.Completed };
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [completed, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(row(model(), STEP_A1).done).toBe(true);
    expect(leadText(model())).toBe("hint:Completed. Change the status to reopen it.");
  });

  it("rolls back a failed Mark completed and retries the update", async () => {
    h.updateAction.mockRejectedValueOnce(new Error("boom"));
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(h.toastError).toHaveBeenCalledWith("Couldn't update the action", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
    expect(leadText(model())).toBe("confirm:Mark completed");
    act(() => lastToastAction()());
    await flush();
    expect(h.updateAction).toHaveBeenCalledTimes(2);
    expect(h.updateAction).toHaveBeenLastCalledWith("a1", { ...A1, status: ItemStatus.Completed });
  });

  it("saves a body status change without advancing", async () => {
    const { model } = open(windowRequest(Some(STEP_A1)));
    const { current } = model();
    if (current.kind !== CurrentBodyKind.Action) throw new Error("Not an action step");
    act(() => current.onStatusChange(ItemStatus.OnHold));
    await flush();
    expect(h.updateAction).toHaveBeenCalledWith("a1", { ...A1, status: ItemStatus.OnHold });
    expect(leadText(model())).toBe("hint:On hold. Change the status to reopen it.");
    advance(600);
    expect(model().focusKey).toBe(STEP_A1);
  });

  it("cancels the advance when the person moves first", async () => {
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    const onPrev = model().onPrev;
    if (onPrev.none) throw new Error("No previous step");
    act(() => onPrev.val());
    expect(model().focusKey).toBe(EHAB_PREPARE);
    advance(600);
    expect(model().focusKey).toBe(EHAB_PREPARE);
  });

  it("advances at once with reduced motion", async () => {
    h.reducedMotion.mockReturnValue(true);
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(model().focusKey).toBe(STEP_A2);
  });

  it("shows Close only after the advance delay", async () => {
    h.week = { ...h.week, sessions: [EHAB] };
    const { model, onClose } = open({ kind: "session", session: EHAB });
    confirm(model());
    await flush();
    expect(leadText(model())).toBe("hint:Prepared.");
    advance(599);
    expect(leadText(model())).toBe("hint:Prepared.");
    advance(1);
    expect(leadText(model())).toBe("confirm:Close");
    confirm(model());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("drops the draft when the step changes", () => {
    const { model } = open();
    typeDraft(model(), "Half a thought");
    expect(draftOf(model())).toBe("Half a thought");
    const onNext = model().onNext;
    if (onNext.none) throw new Error("No next step");
    act(() => onNext.val());
    expect(model().focusKey).toBe(STEP_A1);
    const onPrev = model().onPrev;
    if (onPrev.none) throw new Error("No previous step");
    act(() => onPrev.val());
    expect(draftOf(model())).toBe("");
  });

  it("toasts a failed topic edit and repeats it on Try again", async () => {
    h.updateTopic.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    const { current } = model();
    if (current.kind !== CurrentBodyKind.Prepare) throw new Error("Not a Prepare step");
    act(() => current.onEdit("t1", "Reworded"));
    await flush();
    expect(h.toastError).toHaveBeenCalledWith("Couldn't update the topic", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
    act(() => lastToastAction()());
    await flush();
    expect(h.updateTopic).toHaveBeenCalledTimes(2);
    expect(h.updateTopic).toHaveBeenLastCalledWith("ehab", "t1", { body: "Reworded" });
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });

  it("binds topic writes per call, never to an empty session id", () => {
    open();
    expect(h.topicHookArgs.length).toBeGreaterThan(0);
    expect(h.topicHookArgs.flat()).not.toContain("");
    expect(h.topicHookArgs.every((args) => args.length === 0)).toBe(true);
  });

  it("toasts a failed topic add with the add copy", async () => {
    h.create.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    const { current } = model();
    if (current.kind !== CurrentBodyKind.Prepare) throw new Error("Not a Prepare step");
    let result: Awaited<ReturnType<typeof current.onCreate>> | undefined;
    await act(async () => {
      result = await current.onCreate("Budget");
    });
    expect(result?.isErr()).toBe(true);
    expect(h.toastError).toHaveBeenCalledWith("Couldn't add the topic", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
  });

  it("dismisses the error toast after a successful save", async () => {
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(h.toastDismiss).toHaveBeenCalledWith(YOUR_TASKS_SAVE_TOAST);
  });

  it("opens one Prepare step for a session in any week", () => {
    const later = personSession("later", "Lena", "2026-08-25T10:00:00");
    h.week = { ...h.week, sessions: [later] };
    const { model } = open({ kind: "session", session: later });
    const m = model();
    expect(m.title).toBe("Prepare");
    expect(m.rail.kind).toBe(StepRailKind.Flat);
    expect(railSteps(m.rail)).toHaveLength(1);
    expect(m.position).toEqual({ index: 1, total: 1 });
    expect(m.onPrev).toEqual(None);
    expect(m.onNext).toEqual(None);
    expect(m.railHeader).toEqual({
      kind: RailHeaderKind.Person,
      userId: OTHER,
      initials: "LD",
      fullName: "Lena Doe",
      detail: "Tue, Aug 25 · 10:00 AM",
    });
    const weeks = h.weeks as Week[];
    expect(weeks.at(-1)?.start.toISODate()).toBe("2026-08-24");
  });

  it("reads a step whose session is gone as no longer needed", () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A3)));
    setTasks(loaded([EHAB], { "rel-ehab": [A1, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A3)) });
    expect(leadText(model())).toBe("hint:This no longer needs you.");
    expect(row(model(), STEP_A3).done).toBe(true);
  });
});
