import { type ReactNode, createElement } from "react";
import { act, renderHook } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "ts-luxon";
import { ResultAsync, errAsync, okAsync } from "neverthrow";
import { type StepRail, type StepRailItem, StepRailKind } from "@/components/ui/step-dialog";
import { UserActionsApi } from "@/lib/api/user-actions";
import { TaskWindow } from "@/lib/briefing-window";
import { YourTasksStateKind, type YourTasksState } from "@/lib/hooks/use-your-tasks";
import { YOUR_TASKS_SAVE_TOAST, type YourTasksDialogModel, useYourTasksDialog } from "@/lib/hooks/use-your-tasks-dialog";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { RailHeaderKind } from "@/lib/your-tasks-dialog-model";
import { StepStateKind, shownAction } from "@/lib/your-tasks-dialog-state";
import type { Week } from "@/lib/week-grid/week";
import { type TaskInput, actionTaskId, prepareTaskId, tasksByWindow } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { CHICAGO, EHAB, NOW, OTHER, PRIYA, VIEWER, dueAction, local, personSession, topic } from "../your-tasks-fixtures";
import { microsWireOf } from "../../test-utils";

const h = vi.hoisted(() => ({
  tasks: {} as unknown,
  week: { sessions: [] as unknown[], isLoading: false, isError: false, refresh: () => {} },
  weeks: [] as unknown[],
  weekEnabled: [] as boolean[],
  relationship: { coachingSessions: [] as unknown[], isLoading: false, isError: false, refresh: () => {} },
  create: vi.fn(),
  updateTopic: vi.fn(),
  deleteTopic: vi.fn(),
  reorder: vi.fn(),
  markViewed: vi.fn(),
  updateAction: vi.fn(),
  markReviewed: vi.fn(),
  refresh: vi.fn(),
  refreshActions: vi.fn(),
  toastError: vi.fn(),
  toastDismiss: vi.fn(),
  reducedMotion: vi.fn(() => false),
}));

vi.mock("@/lib/hooks/use-your-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks")>()),
  useYourTasks: () => h.tasks,
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: (week: unknown, enabled = true) => {
    h.weeks.push(week);
    h.weekEnabled.push(enabled);
    return h.week;
  },
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-sessions")>()),
  useCoachingSessionList: () => h.relationship,
}));
vi.mock("@/lib/api/coaching-session-topics", () => ({
  useCoachingSessionTopicWrites: () => ({ create: h.create, update: h.updateTopic, delete: h.deleteTopic, reorder: h.reorder }),
}));
vi.mock("@/lib/api/coaching-session-views", () => ({ CoachingSessionViewApi: { markViewed: h.markViewed } }));
vi.mock("@/lib/api/actions", () => ({
  useActionMutation: () => ({ update: h.updateAction }),
  useRefetchActionLists: () => h.refreshActions,
}));
vi.mock("@/lib/api/action-reviews", () => ({ ActionReviewApi: { markReviewed: h.markReviewed } }));
vi.mock("@/lib/hooks/use-sse-cache-invalidation", () => ({ useRefreshCoachingSessions: () => h.refresh }));
vi.mock("@/lib/toast", () => ({ toast: { error: h.toastError, dismiss: h.toastDismiss } }));
vi.mock("@/lib/utils/motion", () => ({ prefersReducedMotion: h.reducedMotion }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => CHICAGO,
  useProfileTimezone: () => CHICAGO,
}));

function dueBy18(id: string, body: string, created: string): Action {
  return dueAction({
    id,
    body,
    coaching_session_id: "old",
    due_by: Some(local("2026-08-18T09:00:00")),
    created_at: local(created),
    updated_at: local(created),
    status_changed_at: local(created),
  });
}

const A1 = dueBy18("a1", "Draft the hiring plan", "2026-08-01T09:00:00");
const A2 = dueBy18("a2", "Share the Q3 roadmap", "2026-08-02T09:00:00");
const A3 = dueBy18("a3", "Send the offsite agenda", "2026-08-03T09:00:00");

/** `action` as the list reads it once the viewer's review lands. */
function reviewed(action: Action): Action {
  return { ...action, viewer_last_reviewed_at: Some(action.updated_at_wire) };
}

/** `action` as the list reads it after the other person changes it, following the viewer's review. */
function changedSinceReview(action: Action): Action {
  const updated = action.updated_at.plus({ hours: 1 });
  return { ...action, viewer_last_reviewed_at: Some(action.updated_at_wire), updated_at: updated, updated_at_wire: microsWireOf(updated) };
}

/** `action` with `fields` as the list reads it once a write lands, at a newer version. */
function written(action: Action, fields: Partial<Action>): Action {
  const updated = action.updated_at.plus({ minutes: 1 });
  return { ...action, ...fields, updated_at: updated, updated_at_wire: microsWireOf(updated) };
}

const NO_LEAD = "none";
const MARK_REVIEWED = "confirm:Mark reviewed";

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
    dueZone: CHICAGO,
  };
  return { kind: YourTasksStateKind.Loaded, input, tasks: tasksByWindow(input) };
}

function setTasks(state: YourTasksState) {
  h.tasks = { state, refresh: () => {}, now: NOW };
}

const windowRequest = (start: Option<string> = None): YourTasksRequest => ({ kind: "window", window: TaskWindow.Today, start });

const freshCache = ({ children }: { children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 0 } }, children);

function open(request: YourTasksRequest = windowRequest(), onClose = vi.fn()) {
  const hook = renderHook(({ req }) => useYourTasksDialog(req, onClose), { initialProps: { req: request }, wrapper: freshCache });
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
  const found = railSteps(model.dialog.rail).find((item) => item.id === id);
  if (!found) throw new Error(`No row ${id}`);
  return found;
}

function confirm(model: YourTasksDialogModel) {
  const { lead } = model.dialog;
  if (lead.kind !== "confirm") throw new Error(`Lead is ${lead.kind}`);
  act(() => lead.onConfirm());
}

function leadText(model: YourTasksDialogModel): string {
  const { lead } = model.dialog;
  switch (lead.kind) {
    case "confirm":
      return `confirm:${lead.label}`;
    case "hint":
      return `hint:${lead.text}`;
    case "none":
      return "none";
    default: {
      const _exhaustive: never = lead;
      throw new Error(`Unhandled lead: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function select(model: YourTasksDialogModel, id: string) {
  act(() => model.dialog.rail.onSelect(id));
}

function typeDraft(model: YourTasksDialogModel, value: string) {
  act(() => model.draft.onChange(value));
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function lastToastAction(): () => void {
  const options = h.toastError.mock.calls.at(-1)?.[1] as {
    action: { label: string; onClick: () => void; keepOpen?: boolean };
  };
  expect(options.action.label).toBe("Try again");
  expect(options.action.keepOpen).toBe(true);
  return options.action.onClick;
}

const originalNow = Settings.now;

beforeEach(() => {
  vi.useFakeTimers();
  Settings.now = () => NOW.toMillis();
  setTasks(loaded());
  h.week = { sessions: [], isLoading: false, isError: false, refresh: () => {} };
  h.weeks = [];
  h.weekEnabled = [];
  h.relationship = { coachingSessions: [], isLoading: false, isError: false, refresh: () => {} };
  [h.create, h.updateTopic, h.deleteTopic, h.reorder, h.markViewed, h.updateAction].forEach((fn) =>
    fn.mockReset().mockResolvedValue({})
  );
  h.markReviewed.mockReset().mockReturnValue(okAsync({}));
  [h.refresh, h.toastError, h.toastDismiss].forEach((fn) => fn.mockReset());
  h.refreshActions.mockReset().mockResolvedValue(undefined);
  h.reducedMotion.mockReset().mockReturnValue(false);
  vi.spyOn(UserActionsApi, "list").mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Settings.now = originalNow;
});

describe("useYourTasksDialog", () => {
  it("freezes the snapshot at open", () => {
    const { model, rerender } = open();
    expect(railSteps(model().dialog.rail)).toHaveLength(5);
    const a4 = dueBy18("a4", "Book the venue", "2026-08-04T09:00:00");
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [A1, A2], "rel-priya": [A3, a4] }));
    rerender({ req: windowRequest() });
    expect(railSteps(model().dialog.rail)).toHaveLength(5);
  });

  it("opens on the requested step, else the first undone one", () => {
    expect(open(windowRequest(Some(PRIYA_PREPARE))).model().dialog.focusKey).toBe(PRIYA_PREPARE);
    expect(open(windowRequest(Some("prepare:elsewhere"))).model().dialog.focusKey).toBe(EHAB_PREPARE);
    expect(open().model().dialog.focusKey).toBe(EHAB_PREPARE);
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
    expect(model().draft.value).toBe("");
    expect(row(model(), EHAB_PREPARE).done).toBe(true);
    expect(model().dialog.focusKey).toBe(EHAB_PREPARE);
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A1);
  });

  it("marks the session viewed without adding a topic when the draft is empty", async () => {
    const { model } = open();
    confirm(model());
    await flush();
    expect(h.create).not.toHaveBeenCalled();
    expect(h.markViewed).toHaveBeenCalledWith("ehab");
  });

  it("moves on once the session is viewed, without waiting for the refetch", async () => {
    h.refresh.mockReturnValueOnce(new Promise(() => {}));
    const { model } = open();
    confirm(model());
    await flush();
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A1);
  });

  it("retries a topics step's Mark reviewed from the stage that failed", async () => {
    h.markViewed.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    typeDraft(model(), "Hiring plan");
    confirm(model());
    await flush();
    expect(h.toastError).toHaveBeenCalledWith(
      "Couldn't mark this reviewed",
      expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST, action: expect.objectContaining({ label: "Try again" }) })
    );
    expect(leadText(model())).toBe(MARK_REVIEWED);
    expect(row(model(), EHAB_PREPARE).done).toBe(false);
    const retry = lastToastAction();
    act(() => retry());
    await flush();
    expect(h.markViewed).toHaveBeenCalledTimes(2);
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(row(model(), EHAB_PREPARE).done).toBe(true);
  });

  it("marks an action reviewed and holds it done until the refetch lands", async () => {
    let finishRefetch = () => {};
    h.refreshActions.mockReturnValueOnce(new Promise<void>((resolve) => (finishRefetch = resolve)));
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    expect(leadText(model())).toBe(MARK_REVIEWED);
    confirm(model());
    expect(h.markReviewed).toHaveBeenCalledWith("a1", A1.updated_at_wire);
    expect(h.updateAction).not.toHaveBeenCalled();
    expect(leadText(model())).toBe(NO_LEAD);
    await flush();
    expect(h.refreshActions).toHaveBeenCalled();
    setTasks(loaded());
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(row(model(), STEP_A1).done).toBe(true);
    expect(model().view.state.kind).toBe(StepStateKind.Saving);
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [reviewed(A1), A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    act(() => finishRefetch());
    await flush();
    expect(model().view.state).toEqual({ kind: StepStateKind.Done });
    expect(leadText(model())).toBe(NO_LEAD);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("reopens a Mark reviewed the refetch shows unrecorded, and offers Try again", async () => {
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(model().view.state.kind).toBe(StepStateKind.Open);
    expect(row(model(), STEP_A1).done).toBe(false);
    expect(leadText(model())).toBe(MARK_REVIEWED);
    expect(h.toastError).toHaveBeenCalledWith("Couldn't mark this reviewed", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A1);
    act(() => lastToastAction()());
    await flush();
    expect(h.markReviewed).toHaveBeenCalledTimes(2);
  });

  it("a concurrent change reopens with Changed and no toast", async () => {
    let finishRefetch = () => {};
    h.refreshActions.mockReturnValueOnce(new Promise<void>((resolve) => (finishRefetch = resolve)));
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    expect(h.markReviewed).toHaveBeenCalledWith("a1", A1.updated_at_wire);
    await flush();
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [changedSinceReview(A1), A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    act(() => finishRefetch());
    await flush();
    expect(model().view.state.kind).toBe(StepStateKind.Open);
    expect(model().view.changed).toBe(true);
    expect(leadText(model())).toBe(MARK_REVIEWED);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("rolls back a failed Mark reviewed and retries it", async () => {
    h.markReviewed.mockReturnValueOnce(errAsync(new Error("boom")));
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(h.toastError).toHaveBeenCalledWith("Couldn't mark this reviewed", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
    expect(leadText(model())).toBe(MARK_REVIEWED);
    expect(row(model(), STEP_A1).done).toBe(false);
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [reviewed(A1), A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    act(() => lastToastAction()());
    await flush();
    expect(h.markReviewed).toHaveBeenCalledTimes(2);
    expect(model().view.state).toEqual({ kind: StepStateKind.Done });
  });

  it("reviews through a body status change without advancing", async () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    act(() => model().onStatusChange(ItemStatus.OnHold));
    await flush();
    expect(h.updateAction).toHaveBeenCalledWith("a1", { ...A1, status: ItemStatus.OnHold });
    expect(h.markReviewed).not.toHaveBeenCalled();
    expect(leadText(model())).toBe(NO_LEAD);
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A1);
    const onHold = reviewed(written(A1, { status: ItemStatus.OnHold }));
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [onHold, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(model().view.state).toEqual({ kind: StepStateKind.Done });
    expect(leadText(model())).toBe(NO_LEAD);
  });

  it("reopens a status change whose refetch shows no review", async () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    act(() => model().onStatusChange(ItemStatus.OnHold));
    await flush();
    expect(model().view.state.kind).toBe(StepStateKind.Saving);
    const later = A1.updated_at.plus({ minutes: 1 });
    const onHold = { ...A1, status: ItemStatus.OnHold, updated_at: later, updated_at_wire: microsWireOf(later) };
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [onHold, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(model().view.state.kind).toBe(StepStateKind.Open);
    expect(row(model(), STEP_A1).done).toBe(false);
    expect(leadText(model())).toBe(MARK_REVIEWED);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("reopens a reviewed action the other person changed, and flags it changed", () => {
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [reviewed(A1), A2], "rel-priya": [A3] }));
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    expect(model().view.state).toEqual({ kind: StepStateKind.Done });
    expect(model().view.changed).toBe(false);
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [changedSinceReview(A1), A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(model().view.state.kind).toBe(StepStateKind.Open);
    expect(model().view.changed).toBe(true);
    expect(leadText(model())).toBe(MARK_REVIEWED);
  });

  describe("reassigning", () => {
    it("removes the viewer, keeps the action in the set, empties the lead and stays on the step", async () => {
      const { model, rerender } = open(windowRequest(Some(STEP_A1)));
      act(() => model().onAssigneesChange([OTHER]));
      expect(h.updateAction).toHaveBeenCalledWith("a1", { ...A1, assignee_ids: [OTHER] });
      expect(model().view.state.kind).toBe(StepStateKind.Saving);
      expect(leadText(model())).toBe(NO_LEAD);
      await flush();
      const theirs = reviewed(written(A1, { assignee_ids: [OTHER] }));
      setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [theirs, A2], "rel-priya": [A3] }));
      rerender({ req: windowRequest(Some(STEP_A1)) });
      expect(model().view.state).toEqual({ kind: StepStateKind.Done });
      expect(leadText(model())).toBe(NO_LEAD);
      expect(row(model(), STEP_A1).done).toBe(true);
      expect(model().view.action).toEqual(Some(theirs));
      advance(600);
      expect(model().dialog.focusKey).toBe(STEP_A1);
    });

    it("rolls back a failed reassign and retries it", async () => {
      h.updateAction.mockRejectedValueOnce(new Error("boom"));
      const { model } = open(windowRequest(Some(STEP_A1)));
      act(() => model().onAssigneesChange([OTHER]));
      await flush();
      expect(h.toastError).toHaveBeenCalledWith("Couldn't change who is assigned", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
      expect(leadText(model())).toBe(MARK_REVIEWED);
      expect(model().view.action).toEqual(Some(A1));
      act(() => lastToastAction()());
      await flush();
      expect(h.updateAction).toHaveBeenLastCalledWith("a1", { ...A1, assignee_ids: [OTHER] });
    });
  });

  it("reads an action the list no longer holds as no longer needed", () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(leadText(model())).toBe(NO_LEAD);
  });

  it("cancels the advance when the person moves first", async () => {
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    const onPrev = model().dialog.onPrev;
    if (onPrev.none) throw new Error("No previous step");
    act(() => onPrev.val());
    expect(model().dialog.focusKey).toBe(EHAB_PREPARE);
    advance(600);
    expect(model().dialog.focusKey).toBe(EHAB_PREPARE);
  });

  it("advances at once with reduced motion", async () => {
    h.reducedMotion.mockReturnValue(true);
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    expect(model().dialog.focusKey).toBe(STEP_A2);
  });

  it("shows Close only after the advance delay", async () => {
    setTasks(loaded([EHAB], {}));
    h.week = { ...h.week, sessions: [EHAB] };
    const { model, onClose } = open({ kind: "session", session: EHAB });
    await flush();
    confirm(model());
    await flush();
    expect(leadText(model())).toBe(NO_LEAD);
    advance(599);
    expect(leadText(model())).toBe(NO_LEAD);
    advance(1);
    expect(leadText(model())).toBe("confirm:Close");
    confirm(model());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("drops the draft when the step changes", () => {
    const { model } = open();
    typeDraft(model(), "Half a thought");
    expect(model().draft.value).toBe("Half a thought");
    const onNext = model().dialog.onNext;
    if (onNext.none) throw new Error("No next step");
    act(() => onNext.val());
    expect(model().dialog.focusKey).toBe(STEP_A1);
    const onPrev = model().dialog.onPrev;
    if (onPrev.none) throw new Error("No previous step");
    act(() => onPrev.val());
    expect(model().draft.value).toBe("");
  });

  it("toasts a failed topic edit and repeats it on Try again", async () => {
    h.updateTopic.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    act(() => model().topicEdits.onEdit("t1", "Reworded"));
    await flush();
    expect(h.toastError).toHaveBeenCalledWith("Couldn't update the topic", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
    act(() => lastToastAction()());
    await flush();
    expect(h.updateTopic).toHaveBeenCalledTimes(2);
    expect(h.updateTopic).toHaveBeenLastCalledWith("ehab", "t1", { body: "Reworded" });
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });

  it("toasts a failed topic add with the add copy", async () => {
    h.create.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    const { onCreate } = model().topicEdits;
    let result: Awaited<ReturnType<typeof onCreate>> | undefined;
    await act(async () => {
      result = await onCreate("Budget");
    });
    expect(result?.isErr()).toBe(true);
    expect(h.toastError).toHaveBeenCalledWith("Couldn't add the topic", expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST }));
  });

  it("retries a failed topic add and clears the draft it added", async () => {
    h.create.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    typeDraft(model(), "Budget");
    await act(async () => {
      await model().topicEdits.onCreate("Budget");
    });
    expect(h.toastError).toHaveBeenCalledWith(
      "Couldn't add the topic",
      expect.objectContaining({
        id: YOUR_TASKS_SAVE_TOAST,
        action: expect.objectContaining({ label: "Try again", keepOpen: true }),
      })
    );
    expect(model().draft.value).toBe("Budget");
    act(() => lastToastAction()());
    await flush();
    expect(h.create).toHaveBeenCalledTimes(2);
    expect(h.create).toHaveBeenLastCalledWith("ehab", "Budget");
    expect(h.toastDismiss).toHaveBeenCalledWith(YOUR_TASKS_SAVE_TOAST);
    expect(model().draft.value).toBe("");
  });

  it("keeps a draft edited since the failed add", async () => {
    h.create.mockRejectedValueOnce(new Error("boom"));
    const { model } = open();
    typeDraft(model(), "Budget");
    await act(async () => {
      await model().topicEdits.onCreate("Budget");
    });
    typeDraft(model(), "Budget for Q3");
    act(() => lastToastAction()());
    await flush();
    expect(h.create).toHaveBeenCalledTimes(2);
    expect(model().draft.value).toBe("Budget for Q3");
  });

  it("re-shows the toast when a retry fails again", async () => {
    h.markReviewed.mockReturnValueOnce(errAsync(new Error("boom"))).mockReturnValueOnce(errAsync(new Error("again")));
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    act(() => lastToastAction()());
    await flush();
    expect(h.toastError).toHaveBeenCalledTimes(2);
    expect(h.toastError.mock.calls[1][1]).toEqual(
      expect.objectContaining({ id: YOUR_TASKS_SAVE_TOAST, action: expect.objectContaining({ label: "Try again" }) })
    );
    expect(h.toastDismiss).not.toHaveBeenCalled();
    act(() => lastToastAction()());
    await flush();
    expect(h.markReviewed).toHaveBeenCalledTimes(3);
    expect(h.toastDismiss).toHaveBeenCalledWith(YOUR_TASKS_SAVE_TOAST);
  });

  it("a success dismisses only its own step's error toast", async () => {
    h.markReviewed.mockReturnValueOnce(errAsync(new Error("boom")));
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    const retryA1 = lastToastAction();
    select(model(), STEP_A2);
    act(() => model().onStatusChange(ItemStatus.OnHold));
    await flush();
    expect(h.updateAction).toHaveBeenCalledWith("a2", { ...A2, status: ItemStatus.OnHold });
    expect(h.toastDismiss).not.toHaveBeenCalled();
    act(() => retryA1());
    await flush();
    expect(h.toastDismiss).toHaveBeenCalledWith(YOUR_TASKS_SAVE_TOAST);
  });

  it("dismisses a Try again with nothing left to retry", async () => {
    h.markReviewed.mockReturnValueOnce(errAsync(new Error("boom")));
    h.updateAction.mockReturnValueOnce(new Promise(() => {}));
    const { model } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    act(() => model().onStatusChange(ItemStatus.OnHold));
    act(() => lastToastAction()());
    await flush();
    expect(h.markReviewed).toHaveBeenCalledTimes(1);
    expect(h.toastDismiss).toHaveBeenCalledWith(YOUR_TASKS_SAVE_TOAST);
  });

  it("queues a body change made while saving and sends it once the first settles", async () => {
    let finishFirst = (_: unknown) => {};
    h.updateAction.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
    const due = local("2026-08-21T09:00:00");
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    act(() => model().onStatusChange(ItemStatus.OnHold));
    act(() => model().onDueDateChange(due));
    expect(h.updateAction).toHaveBeenCalledTimes(1);
    const shown = () => {
      const { action, state } = model().view;
      if (action.none) throw new Error("No action");
      return shownAction(action.val, state);
    };
    expect(shown()).toMatchObject({ status: ItemStatus.OnHold, due_by: Some(due) });
    await act(async () => finishFirst({}));
    await flush();
    expect(h.updateAction).toHaveBeenCalledTimes(1);
    setTasks(loaded());
    rerender({ req: windowRequest(Some(STEP_A1)) });
    await flush();
    expect(h.updateAction).toHaveBeenCalledTimes(1);
    expect(model().view.state.kind).toBe(StepStateKind.Saving);
    const onHold = written(A1, { status: ItemStatus.OnHold });
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [onHold, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    await flush();
    expect(h.updateAction.mock.calls).toEqual([
      ["a1", { ...A1, status: ItemStatus.OnHold }],
      ["a1", { ...onHold, due_by: Some(due) }],
    ]);
    expect(shown()).toMatchObject({ status: ItemStatus.OnHold, due_by: Some(due) });
  });

  it("holds Mark reviewed's advance until its request succeeds", async () => {
    let finish = () => {};
    h.markReviewed.mockReturnValueOnce(ResultAsync.fromSafePromise(new Promise<void>((resolve) => (finish = resolve))));
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A1);
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [reviewed(A1), A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    act(() => finish());
    await flush();
    expect(model().dialog.focusKey).toBe(STEP_A1);
    advance(600);
    expect(model().dialog.focusKey).toBe(STEP_A2);
  });

  it("never advances on a failed Mark reviewed, and keeps the draft", async () => {
    let fail = (_: unknown) => {};
    h.create.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const { model } = open();
    typeDraft(model(), "Hiring plan");
    confirm(model());
    advance(600);
    expect(model().dialog.focusKey).toBe(EHAB_PREPARE);
    await act(async () => fail(new Error("boom")));
    await flush();
    advance(600);
    expect(model().dialog.focusKey).toBe(EHAB_PREPARE);
    expect(model().draft.value).toBe("Hiring plan");
    expect(h.markViewed).not.toHaveBeenCalled();
  });

  it("keeps the last step's lead off Close while it saves", async () => {
    let finish = (_: unknown) => {};
    h.markViewed.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    setTasks(loaded([EHAB], {}));
    h.week = { ...h.week, sessions: [EHAB] };
    const { model } = open({ kind: "session", session: EHAB });
    await flush();
    confirm(model());
    advance(600);
    expect(model().view.state.kind).toBe(StepStateKind.Saving);
    expect(leadText(model())).toBe(NO_LEAD);
    await act(async () => finish({}));
    await flush();
    advance(600);
    expect(leadText(model())).toBe("confirm:Close");
  });

  it("drops Try again once the dialog closes", async () => {
    h.markReviewed.mockReturnValueOnce(errAsync(new Error("boom")));
    let fail = (_: unknown) => {};
    h.updateAction.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const { model, unmount } = open(windowRequest(Some(STEP_A1)));
    confirm(model());
    await flush();
    lastToastAction();
    select(model(), STEP_A2);
    act(() => model().onStatusChange(ItemStatus.OnHold));
    unmount();
    expect(h.toastError).toHaveBeenLastCalledWith("Couldn't mark this reviewed", { id: YOUR_TASKS_SAVE_TOAST });
    await act(async () => fail(new Error("boom")));
    await flush();
    expect(h.toastError).toHaveBeenLastCalledWith("Couldn't update the action", { id: YOUR_TASKS_SAVE_TOAST });
  });

  it("settles an acknowledged save when newer live data disagrees", async () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A1)));
    act(() => model().onStatusChange(ItemStatus.OnHold));
    await flush();
    expect(model().view.state.kind).toBe(StepStateKind.Saving);
    const later = A1.updated_at.plus({ minutes: 1 });
    const theirs = { ...A1, status: ItemStatus.Completed, updated_at: later, updated_at_wire: microsWireOf(later) };
    setTasks(loaded([EHAB, PRIYA], { "rel-ehab": [theirs, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A1)) });
    expect(model().view.state.kind).toBe(StepStateKind.Open);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("clears only the draft a topic add was for, and only if unchanged", async () => {
    const finishes: Array<(value: unknown) => void> = [];
    h.create.mockImplementation(() => new Promise((resolve) => finishes.push(resolve)));
    const { model } = open();
    typeDraft(model(), "Budget");
    act(() => void model().topicEdits.onCreate("Budget"));
    typeDraft(model(), "Budget for Q3");
    await act(async () => finishes[0]({}));
    await flush();
    expect(model().draft.value).toBe("Budget for Q3");
    act(() => void model().topicEdits.onCreate("Budget for Q3"));
    select(model(), PRIYA_PREPARE);
    typeDraft(model(), "Budget for Q3");
    await act(async () => finishes[1]({}));
    await flush();
    expect(model().draft.value).toBe("Budget for Q3");
    act(() => void model().topicEdits.onCreate("Budget for Q3"));
    await act(async () => finishes[2]({}));
    await flush();
    expect(model().draft.value).toBe("");
  });

  it("holds Mark reviewed while a topic add is in flight", async () => {
    let finish = (_: unknown) => {};
    h.create.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { model } = open();
    typeDraft(model(), "Budget");
    act(() => void model().topicEdits.onCreate("Budget"));
    const { lead } = model().dialog;
    expect(lead).toMatchObject({ kind: "confirm", disabled: true });
    if (lead.kind === "confirm") act(() => lead.onConfirm());
    expect(h.create).toHaveBeenCalledTimes(1);
    await act(async () => finish({}));
    await flush();
    expect(model().dialog.lead).toMatchObject({ kind: "confirm", disabled: false });
    confirm(model());
    await flush();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.markViewed).toHaveBeenCalledWith("ehab");
  });

  it("skips the week fetch for a window request", () => {
    open();
    expect(h.weekEnabled.length).toBeGreaterThan(0);
    expect(h.weekEnabled.every((enabled) => !enabled)).toBe(true);
  });

  it("opens one Prepare step for a session in any week", async () => {
    const later = personSession("later", "Lena", "Doe", "2026-08-25T10:00:00");
    h.week = { ...h.week, sessions: [later] };
    const { model } = open({ kind: "session", session: later });
    await flush();
    const { dialog, railHeader } = model();
    expect(dialog.title).toBe("Prepare");
    expect(dialog.rail.kind).toBe(StepRailKind.Flat);
    expect(railSteps(dialog.rail)).toHaveLength(1);
    expect(dialog.position).toEqual({ index: 1, total: 1 });
    expect(dialog.onPrev).toEqual(None);
    expect(dialog.onNext).toEqual(None);
    expect(railHeader).toEqual({
      kind: RailHeaderKind.Person,
      userId: OTHER,
      initials: "LD",
      fullName: "Lena Doe",
      detail: "Tue, Aug 25 · 10:00 AM",
    });
    const weeks = h.weeks as Week[];
    expect(weeks.at(-1)?.start.toISODate()).toBe("2026-08-24");
  });

  it("opens a Ready session on its done Prepare step, ahead of its actions due", () => {
    const ready = { ...EHAB, topics: Some([topic("t0", { user_id: VIEWER })]) };
    h.week = { ...h.week, sessions: [ready] };
    const { model } = open({ kind: "session", session: ready });
    const { dialog } = model();
    expect(railSteps(dialog.rail).map(({ id, done }) => [id, done])).toEqual([
      [EHAB_PREPARE, true],
      [STEP_A1, false],
      [STEP_A2, false],
    ]);
    expect(dialog.focusKey).toBe(EHAB_PREPARE);
    expect(dialog.position).toEqual({ index: 1, total: 3 });
    expect(leadText(model())).not.toBe("confirm:Close");
  });

  it("advances past a reviewed action step in session scope", async () => {
    h.reducedMotion.mockReturnValue(true);
    h.week = { ...h.week, sessions: [EHAB] };
    const { model } = open({ kind: "session", session: EHAB });
    const onNext = model().dialog.onNext;
    if (onNext.none) throw new Error("No next step");
    act(() => onNext.val());
    expect(model().dialog.focusKey).toBe(STEP_A1);
    confirm(model());
    await flush();
    expect(model().dialog.focusKey).toBe(STEP_A2);
  });

  it("navigates from a session-scope rail row", () => {
    h.week = { ...h.week, sessions: [EHAB] };
    const { model } = open({ kind: "session", session: EHAB });
    const { rail } = model().dialog;
    if (rail.kind !== StepRailKind.Flat || rail.onSelect.none) throw new Error("expected a selectable flat rail");
    const select = rail.onSelect.val;
    act(() => select(STEP_A2));
    expect(model().dialog.focusKey).toBe(STEP_A2);
  });

  it("flips the title mark from not done to done on confirm", async () => {
    const { model } = open();
    expect(model().dialog.titleMark).toEqual({ done: false, doneLabel: "Done", notDoneLabel: "Not done" });
    confirm(model());
    await flush();
    expect(model().view.state.kind).toBe(StepStateKind.Done);
    expect(model().dialog.titleMark.done).toBe(true);
  });

  it("waits for the relationship's sessions before opening a session", () => {
    h.relationship = { ...h.relationship, isLoading: true };
    h.week = { ...h.week, sessions: [EHAB] };
    expect(open({ kind: "session", session: EHAB }).result.current).toEqual(None);
  });

  it("loads the actions of a session whose relationship the cards left out", async () => {
    const later = personSession("later", "Lena", "Doe", "2026-09-01T10:00:00");
    const due = dueAction({ id: "a9", body: "Plan the retro", due_by: Some(local("2026-08-25T09:00:00")) });
    const list = vi.mocked(UserActionsApi.list).mockResolvedValue([due]);
    h.week = { ...h.week, sessions: [later] };
    const { result, model } = open({ kind: "session", session: later });
    expect(result.current).toEqual(None);
    await flush();
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(VIEWER, expect.objectContaining({ coaching_relationship_id: "rel-later" }));
    expect(railSteps(model().dialog.rail).map(({ id }) => id)).toEqual([prepareTaskId("later"), actionTaskId("a9")]);
  });

  it("reuses the cards' actions for a session whose relationship they loaded", async () => {
    h.week = { ...h.week, sessions: [EHAB] };
    const { model } = open({ kind: "session", session: EHAB });
    await flush();
    expect(UserActionsApi.list).not.toHaveBeenCalled();
    expect(railSteps(model().dialog.rail)).toHaveLength(3);
  });

  it("reads a step whose session is gone as no longer needed", () => {
    const { model, rerender } = open(windowRequest(Some(STEP_A3)));
    setTasks(loaded([EHAB], { "rel-ehab": [A1, A2], "rel-priya": [A3] }));
    rerender({ req: windowRequest(Some(STEP_A3)) });
    expect(leadText(model())).toBe(NO_LEAD);
    expect(row(model(), STEP_A3).done).toBe(true);
  });
});
