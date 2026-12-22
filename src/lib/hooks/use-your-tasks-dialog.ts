"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ResultAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import type { Draft } from "@/components/ui/coaching-sessions/topic-section-content";
import type { StepDialogLead, StepRail, StepTitleMark } from "@/components/ui/step-dialog";
import { SESSION_LIST_LOOKAHEAD, SESSION_LIST_LOOKBACK } from "@/lib/actions-due";
import { ActionReviewApi } from "@/lib/api/action-reviews";
import { useActionMutation, useRefetchActionLists } from "@/lib/api/actions";
import { useCoachingSessionList } from "@/lib/api/coaching-sessions";
import { useCoachingSessionTopicWrites } from "@/lib/api/coaching-session-topics";
import { CoachingSessionViewApi } from "@/lib/api/coaching-session-views";
import { useUserActionsByRelationship } from "@/lib/api/user-actions";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { useProfileTimezone, useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWeekAt } from "@/lib/hooks/use-week-at";
import { useWeekSessions } from "@/lib/hooks/use-week-sessions";
import { type YourTasksState, YourTasksStateKind, mergeHistory, useYourTasks } from "@/lib/hooks/use-your-tasks";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { toast } from "@/lib/toast";
import { prefersReducedMotion } from "@/lib/utils/motion";
import { CURRENT_WEEK, weekOffsetOf } from "@/lib/week-grid/week";
import { type TaskInput, TaskKind, startOf } from "@/lib/your-tasks";
import { markReviewedErrorMessage, saveErrorMessage, topicAddErrorMessage, topicSaveErrorMessage, tryAgainLabel } from "@/lib/your-tasks-copy";
import {
  type RailHeader,
  type StepView,
  adjacentStep,
  dialogTitle,
  leadFor,
  nextStepAfterConfirm,
  paneSubline,
  paneTitle,
  positionOf,
  railFor,
  railHeaderOf,
  sessionSnapshot,
  snapshotSteps,
  stepViews,
  titleMarkFor,
  topicCountOf,
} from "@/lib/your-tasks-dialog-model";
import {
  ChangeKind,
  type DialogStep,
  type PendingChange,
  type StepEvent,
  StepEventKind,
  type StepState,
  StepStateKind,
  initialState,
  isStepDone,
  isStepSettled,
  liveFacts,
  queueDrained,
  reviewNotRecorded,
  stateOf,
  stepTransition,
} from "@/lib/your-tasks-dialog-state";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export const YOUR_TASKS_SAVE_TOAST = "your-tasks-save";
const ADVANCE_MS = 600;

export interface TopicEdits {
  onCreate: (body: string) => ResultAsync<void, unknown>;
  onEdit: (id: Id, body: string) => void;
  onDelete: (id: Id) => void;
  onReorder: (orderedIds: Id[]) => void;
}

/** StepDialog's props for the current step. */
export interface StepDialogFields {
  title: string;
  rail: StepRail;
  stepTitle: string;
  stepSubline: string;
  titleClamp: boolean;
  titleMark: StepTitleMark;
  lead: StepDialogLead;
  position: { index: number; total: number };
  onPrev: Option<() => void>;
  onNext: Option<() => void>;
  /** The current step id. */
  focusKey: string;
}

export interface YourTasksDialogModel {
  dialog: StepDialogFields;
  railHeader: RailHeader;
  view: StepView;
  /** The briefing's clock in the profile zone, for due days. */
  dueNow: DateTime;
  draft: Draft;
  topicEdits: TopicEdits;
  onStatusChange: (status: ItemStatus) => void;
  onDueDateChange: (date: DateTime) => void;
  onAssigneesChange: (assigneeIds: Id[]) => void;
}

type LoadedTasks = Extract<YourTasksState, { kind: YourTasksStateKind.Loaded }>;

interface LiveInput {
  input: TaskInput;
  now: DateTime;
}

interface Snapshot {
  steps: DialogStep[];
  states: ReadonlyMap<string, StepState>;
  startId: string;
}

enum StepsActionKind {
  Open = "open",
  Event = "event",
  Live = "live",
}

type StepsAction =
  | { kind: StepsActionKind.Open; snapshot: Snapshot }
  | { kind: StepsActionKind.Event; stepId: string; event: StepEvent }
  | { kind: StepsActionKind.Live; input: TaskInput };

const SAVED: StepEvent = { kind: StepEventKind.Saved };
const SAVE_FAILED: StepEvent = { kind: StepEventKind.SaveFailed };
const RETRY: StepEvent = { kind: StepEventKind.Retry };
const review = (action: Action): StepEvent => ({ kind: StepEventKind.Review, version: action.updated_at_wire });

function sessionOf(request: YourTasksRequest): Option<EnrichedCoachingSession> {
  return request.kind === "session" ? Some(request.session) : None;
}

function withStates(snapshot: Snapshot, next: (step: DialogStep, state: StepState) => StepState): Snapshot {
  let changed = false;
  const states = new Map(
    snapshot.steps.map((step) => {
      const before = stateOf(snapshot.states, step.id);
      const after = next(step, before);
      if (after !== before) changed = true;
      return [step.id, after];
    })
  );
  return changed ? { ...snapshot, states } : snapshot;
}

function stepsReducer(snapshot: Option<Snapshot>, action: StepsAction): Option<Snapshot> {
  switch (action.kind) {
    case StepsActionKind.Open:
      return snapshot.some ? snapshot : Some(action.snapshot);
    case StepsActionKind.Event: {
      if (snapshot.none) return snapshot;
      const { stepId, event } = action;
      return Some(withStates(snapshot.val, (step, state) => (step.id === stepId ? stepTransition(step, state, event) : state)));
    }
    case StepsActionKind.Live: {
      if (snapshot.none) return snapshot;
      const { input } = action;
      return Some(
        withStates(snapshot.val, (step, state) => stepTransition(step, state, { kind: StepEventKind.Live, facts: liveFacts(step, input) }))
      );
    }
    default: {
      const _exhaustive: never = action;
      throw new Error(`Unhandled steps action: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function startStep(request: YourTasksRequest, steps: DialogStep[], states: ReadonlyMap<string, StepState>): string {
  if (request.kind === "session") return steps[0].id;
  if (request.start.some) {
    const start = request.start.val;
    if (steps.some((step) => step.id === start)) return start;
  }
  const undone = steps.find((step) => !isStepDone(stateOf(states, step.id)));
  return (undone ?? steps[0]).id;
}

function snapshotFor(request: YourTasksRequest, tasks: Option<LoadedTasks>, input: TaskInput): DialogStep[] {
  if (request.kind === "session") return sessionSnapshot(request.session, input);
  return tasks.some ? snapshotSteps(tasks.val.tasks[request.window]) : [];
}

function takeSnapshot(request: YourTasksRequest, live: Option<LiveInput>, tasks: Option<LoadedTasks>): Option<Snapshot> {
  if (live.none) return None;
  const { input } = live.val;
  const steps = snapshotFor(request, tasks, input);
  if (steps.length === 0) return None;
  const states = new Map(steps.map((step) => [step.id, initialState(step, liveFacts(step, input))]));
  return Some({ steps, states, startId: startStep(request, steps, states) });
}

/** The last Loaded state; the dialog only opens from a loaded card. */
function useLastLoaded(state: YourTasksState): Option<LoadedTasks> {
  const [last, setLast] = useState<Option<LoadedTasks>>(state.kind === YourTasksStateKind.Loaded ? Some(state) : None);
  if (state.kind === YourTasksStateKind.Loaded && (last.none || last.val !== state)) setLast(Some(state));
  return last;
}

const NO_ACTIONS: ReadonlyMap<Id, Action[]> = new Map();

/** The viewer's actions once the cards load them; none if they fail. */
function useLoadedActions(state: YourTasksState, tasks: Option<LoadedTasks>): Option<ReadonlyMap<Id, Action[]>> {
  const failed = state.kind === YourTasksStateKind.Error;
  return useMemo(
    () => (tasks.some ? Some(tasks.val.input.actionsByRelationship) : failed ? Some(NO_ACTIONS) : None),
    [tasks, failed]
  );
}

/** The loaded actions, plus the session's relationship's when the cards' window left it out. */
function useSessionActions(
  session: Option<EnrichedCoachingSession>,
  actions: Option<ReadonlyMap<Id, Action[]>>
): Option<ReadonlyMap<Id, Action[]>> {
  const viewerId = useAuthStore((s) => s.userId);
  const relationshipId = session.some ? session.val.coaching_relationship_id : "";
  const missing = session.some && actions.some && !actions.val.has(relationshipId);
  const ids = useMemo(() => (missing ? [relationshipId] : []), [missing, relationshipId]);
  const extra = useUserActionsByRelationship(missing ? Some(viewerId) : None, ids);
  const { actionsByRelationship, isError } = extra;
  return useMemo(() => {
    if (actions.none || !missing) return actions;
    if (!actionsByRelationship.has(relationshipId) && !isError) return None;
    return Some(new Map([...actions.val, ...actionsByRelationship]));
  }, [actions, missing, relationshipId, actionsByRelationship, isError]);
}

/** The session's week and its relationship's sessions as a task input, once the viewer's actions load. */
function useSessionScopeInput(
  session: Option<EnrichedCoachingSession>,
  now: DateTime,
  actions: Option<ReadonlyMap<Id, Action[]>>
): Option<TaskInput> {
  const viewerId = useAuthStore((s) => s.userId);
  const timezone = useUserTimezone();
  const dueZone = useProfileTimezone();
  const offset = session.some ? weekOffsetOf(startOf(session.val, timezone), now, timezone) : CURRENT_WEEK;
  const week = useWeekSessions(useWeekAt(offset, now, timezone), session.some);
  const loaded = !week.isLoading && !week.isError;
  const sessions = useMemo(
    () => (loaded || session.none ? week.sessions : [session.val]),
    [loaded, session, week.sessions]
  );
  // The Actions panel's window, so they share a cache entry.
  const fromDate = useMemo(() => DateTime.now().minus(SESSION_LIST_LOOKBACK), []);
  const toDate = useMemo(() => DateTime.now().plus(SESSION_LIST_LOOKAHEAD), []);
  const relationship = useCoachingSessionList(
    session.some ? session.val.coaching_relationship_id : null,
    fromDate,
    toDate,
    "date",
    "asc"
  );
  const { coachingSessions, isLoading } = relationship;
  return useMemo(() => {
    if (actions.none || isLoading) return None;
    const history = mergeHistory(coachingSessions, sessions);
    return Some({ sessions, actionsByRelationship: actions.val, history, viewerId, now, timezone, dueZone });
  }, [actions, isLoading, coachingSessions, sessions, viewerId, now, timezone, dueZone]);
}

function useLiveInput(request: YourTasksRequest): { live: Option<LiveInput>; tasks: Option<LoadedTasks> } {
  const { state, now } = useYourTasks();
  const tasks = useLastLoaded(state);
  const session = useMemo(() => sessionOf(request), [request]);
  const actions = useSessionActions(session, useLoadedActions(state, tasks));
  const sessionInput = useSessionScopeInput(session, now, actions);
  const live = useMemo<Option<LiveInput>>(() => {
    if (request.kind === "session") return sessionInput.some ? Some({ input: sessionInput.val, now }) : None;
    return tasks.some ? Some({ input: tasks.val.input, now }) : None;
  }, [request.kind, sessionInput, tasks, now]);
  return { live, tasks };
}

function acknowledgedIds({ steps, states }: Snapshot): string {
  return steps
    .filter((step) => {
      const state = stateOf(states, step.id);
      return state.kind === StepStateKind.Saving && state.acknowledged;
    })
    .map((step) => step.id)
    .join(" ");
}

function useSteps(request: YourTasksRequest, live: Option<LiveInput>, tasks: Option<LoadedTasks>) {
  const [snapshot, dispatch] = useReducer(stepsReducer, undefined, () => takeSnapshot(request, live, tasks));
  if (snapshot.none) {
    const opened = takeSnapshot(request, live, tasks);
    if (opened.some) dispatch({ kind: StepsActionKind.Open, snapshot: opened.val });
  }
  // An ack re-reads live data too: a refetch that changed nothing never changes `live`.
  const acknowledged = snapshot.some ? acknowledgedIds(snapshot.val) : "";
  useEffect(() => {
    if (live.some) dispatch({ kind: StepsActionKind.Live, input: live.val.input });
  }, [live, acknowledged]);
  return { snapshot, dispatch };
}

/** A confirm arms the advance; its save's success starts the timer. */
interface PendingAdvance {
  stepId: string;
  move: () => void;
  timer: Option<ReturnType<typeof setTimeout>>;
}

function useAdvance() {
  const pendingRef = useRef<Option<PendingAdvance>>(None);
  const [pending, setPending] = useState(false);
  const clear = () => {
    if (pendingRef.current.some && pendingRef.current.val.timer.some) clearTimeout(pendingRef.current.val.timer.val);
    pendingRef.current = None;
  };
  const cancel = () => {
    clear();
    setPending(false);
  };
  const pendingFor = (stepId: string): Option<PendingAdvance> =>
    pendingRef.current.some && pendingRef.current.val.stepId === stepId ? pendingRef.current : None;
  const start = (armed: PendingAdvance) => {
    if (prefersReducedMotion()) {
      pendingRef.current = None;
      return armed.move();
    }
    setPending(true);
    const timer = setTimeout(() => {
      pendingRef.current = None;
      setPending(false);
      armed.move();
    }, ADVANCE_MS);
    pendingRef.current = Some({ ...armed, timer: Some(timer) });
  };
  useEffect(() => clear, []);
  return {
    pending,
    cancel,
    arm: (stepId: string, move: () => void) => {
      cancel();
      pendingRef.current = Some({ stepId, move, timer: None });
    },
    succeeded: (stepId: string) => {
      const armed = pendingFor(stepId);
      if (armed.some && armed.val.timer.none) start(armed.val);
    },
    // A failed save stops only its own step's advance.
    cancelFor: (stepId: string) => {
      if (pendingFor(stepId).some) cancel();
    },
  };
}

/** The add field's text, tagged with its step so a late topic save clears only that step's draft. */
interface DraftState {
  stepId: Option<string>;
  value: string;
}

const NO_DRAFT: DraftState = { stepId: None, value: "" };

function isFor(draft: DraftState, stepId: string): boolean {
  return draft.stepId.some && draft.stepId.val === stepId;
}

function useDraft(currentId: Option<string>) {
  const [draft, setDraft] = useState<DraftState>(NO_DRAFT);
  return {
    value: currentId.some && isFor(draft, currentId.val) ? draft.value : "",
    onChange: (value: string) => {
      if (currentId.some) setDraft({ stepId: Some(currentId.val), value });
    },
    reset: () => setDraft(NO_DRAFT),
    clearFor: (stepId: string) => setDraft((d) => (isFor(d, stepId) ? { ...d, value: "" } : d)),
    clearIfStill: (stepId: string, text: string) =>
      setDraft((d) => (isFor(d, stepId) && d.value.trim() === text.trim() ? { ...d, value: "" } : d)),
  };
}

function fromPromise(promise: () => Promise<unknown>): ResultAsync<void, unknown> {
  return ResultAsync.fromPromise(promise(), (error) => error).map(() => undefined);
}

interface SaveToast {
  /** After unmount, shows `message` without Try again. */
  show: (stepId: string, message: string, retry: () => void) => void;
  /** Dismisses the toast only while `stepId` owns it. */
  dismiss: (stepId: string) => void;
}

interface ShownToast {
  stepId: string;
  message: string;
}

function useSaveToast(): SaveToast {
  const owner = useRef<Option<ShownToast>>(None);
  const detached = useRef(false);
  useEffect(() => {
    detached.current = false;
    return () => {
      detached.current = true;
      if (owner.current.some) toast.error(owner.current.val.message, { id: YOUR_TASKS_SAVE_TOAST });
      owner.current = None;
    };
  }, []);
  return {
    show: (stepId, message, retry) => {
      if (detached.current) {
        toast.error(message, { id: YOUR_TASKS_SAVE_TOAST });
        return;
      }
      owner.current = Some({ stepId, message });
      toast.error(message, { id: YOUR_TASKS_SAVE_TOAST, action: { label: tryAgainLabel, onClick: retry, keepOpen: true } });
    },
    dismiss: (stepId) => {
      if (owner.current.none || owner.current.val.stepId !== stepId) return;
      owner.current = None;
      toast.dismiss(YOUR_TASKS_SAVE_TOAST);
    },
  };
}

function liveActionOf(views: StepView[], step: DialogStep): Action {
  const view = views.find((candidate) => candidate.step.id === step.id);
  if (!view || view.action.none) throw new Error(`Action step ${step.id} has no action`);
  return view.action.val;
}

function useLatest<T>(value: T): () => T {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return () => ref.current;
}

type Topics = ReturnType<typeof useCoachingSessionTopicWrites>;

interface SaverDeps {
  topics: Topics;
  refresh: () => void;
  latestViews: () => StepView[];
  latestStates: () => ReadonlyMap<string, StepState>;
  dispatch: (action: StepsAction) => void;
  clearDraft: (stepId: string) => void;
  /** The step's last pending write succeeded. */
  onSucceeded: (stepId: string) => void;
  onFailed: (stepId: string) => void;
  saveToast: SaveToast;
}

/** Runs a Saving state's change, feeding the result back into the machine. */
function useSaver({ topics, refresh, latestViews, latestStates, dispatch, clearDraft, onSucceeded, onFailed, saveToast }: SaverDeps) {
  const { update: updateAction } = useActionMutation();
  const refetchActionLists = useRefetchActionLists();
  const send = (step: DialogStep, event: StepEvent) => dispatch({ kind: StepsActionKind.Event, stepId: step.id, event });

  const updateWith = (step: DialogStep, fields: Pick<Action, "status"> | Pick<Action, "due_by"> | Pick<Action, "assignee_ids">) => {
    const action: Action = { ...liveActionOf(latestViews(), step), ...fields };
    return fromPromise(() => updateAction(action.id, action));
  };

  const runChange = (step: DialogStep, change: PendingChange): ResultAsync<void, unknown> => {
    switch (change.kind) {
      case ChangeKind.MarkViewed: {
        const { text } = change;
        const sessionId = step.session.id;
        return text.some
          ? fromPromise(() => topics.create(sessionId, text.val)).map(() => clearDraft(step.id))
          : fromPromise(() => CoachingSessionViewApi.markViewed(sessionId)).map(() => void refresh());
      }
      case ChangeKind.MarkReviewed: {
        const { id } = liveActionOf(latestViews(), step);
        const { version } = change;
        return ActionReviewApi.markReviewed(id, version).andThen(() => fromPromise(refetchActionLists));
      }
      case ChangeKind.Status:
        return updateWith(step, { status: change.status });
      case ChangeKind.DueDate:
        return updateWith(step, { due_by: Some(change.dueBy) });
      case ChangeKind.Assignees:
        return updateWith(step, { assignee_ids: change.assigneeIds });
      default: {
        const _exhaustive: never = change;
        throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
      }
    }
  };

  function run(step: DialogStep, state: StepState): void {
    if (state.kind !== StepStateKind.Saving || state.acknowledged) return;
    runChange(step, state.change).match(
      () => {
        saveToast.dismiss(step.id);
        send(step, SAVED);
        const next = stepTransition(step, state, SAVED);
        if (next.kind === StepStateKind.Saving && !next.acknowledged) run(step, next);
        else onSucceeded(step.id);
      },
      () => {
        send(step, SAVE_FAILED);
        onFailed(step.id);
        saveToast.show(step.id, saveErrorMessage(state.change), () => retry(step));
      }
    );
  }

  function resend(step: DialogStep, event: StepEvent): void {
    const state = stateOf(latestStates(), step.id);
    const next = stepTransition(step, state, event);
    if (next === state) return saveToast.dismiss(step.id);
    send(step, event);
    run(step, next);
  }

  const retry = (step: DialogStep) => resend(step, RETRY);

  const reviewLost = (step: DialogStep) => {
    onFailed(step.id);
    saveToast.show(step.id, markReviewedErrorMessage, () => resend(step, review(liveActionOf(latestViews(), step))));
  };

  return { run, reviewLost };
}

interface TransitionHandlers {
  /** A Mark reviewed saved but didn't record. */
  onLost: (step: DialogStep) => void;
  onDrained: (step: DialogStep, state: StepState) => void;
}

function useTransitions(snapshot: Option<Snapshot>, views: StepView[], { onLost, onDrained }: TransitionHandlers): void {
  const previous = useRef<ReadonlyMap<string, StepState>>(new Map());
  useEffect(() => {
    if (snapshot.none) return;
    const { steps, states } = snapshot.val;
    const before = previous.current;
    previous.current = states;
    steps.forEach((step) => {
      const was = before.get(step.id);
      if (was === undefined) return;
      const now = stateOf(states, step.id);
      const live = views.find((view) => view.step.id === step.id)?.action ?? None;
      if (reviewNotRecorded(was, now, live)) onLost(step);
      if (queueDrained(was, now)) onDrained(step, now);
    });
  });
}

interface TopicTarget {
  sessionId: Id;
  stepId: string;
}

interface TopicEditDeps {
  topics: Topics;
  refresh: () => void;
  clearDraftIfStill: (stepId: string, text: string) => void;
  saveToast: SaveToast;
  creating: ReturnType<typeof useCreating>;
}

/** Steps with a topic add in flight. */
function useCreating() {
  const [pending, setPending] = useState<ReadonlyMap<string, number>>(new Map());
  const bump = (stepId: string, by: 1 | -1) =>
    setPending((map) => new Map(map).set(stepId, (map.get(stepId) ?? 0) + by));
  return {
    has: (stepId: string) => (pending.get(stepId) ?? 0) > 0,
    track: <T, E>(stepId: string, result: () => ResultAsync<T, E>): ResultAsync<T, E> => {
      bump(stepId, 1);
      const settled = result();
      void settled.match(
        () => bump(stepId, -1),
        () => bump(stepId, -1)
      );
      return settled;
    },
  };
}

function topicEditsFor(
  { sessionId, stepId }: TopicTarget,
  { topics, refresh, clearDraftIfStill, saveToast, creating }: TopicEditDeps
): TopicEdits {
  const saved = () => {
    saveToast.dismiss(stepId);
    refresh();
  };
  const attempt = (call: () => Promise<unknown>) => {
    void fromPromise(call).match(saved, () => saveToast.show(stepId, topicSaveErrorMessage, () => attempt(call)));
  };
  const create = (body: string) =>
    creating
      .track(stepId, () => fromPromise(() => topics.create(sessionId, body)).map(saved))
      .map(() => clearDraftIfStill(stepId, body));
  const retryCreate = (body: string) => {
    void create(body).mapErr(() => saveToast.show(stepId, topicAddErrorMessage, () => retryCreate(body)));
  };
  return {
    onCreate: (body) =>
      create(body).mapErr((error) => {
        saveToast.show(stepId, topicAddErrorMessage, () => retryCreate(body));
        return error;
      }),
    onEdit: (id, body) => attempt(() => topics.update(sessionId, id, { body })),
    onDelete: (id) => attempt(() => topics.delete(sessionId, id)),
    onReorder: (orderedIds) => attempt(() => topics.reorder(sessionId, orderedIds)),
  };
}

interface HandlerDeps {
  current: StepView;
  dispatch: (action: StepsAction) => void;
  save: (step: DialogStep, state: StepState) => void;
  advance: ReturnType<typeof useAdvance>;
  latestViews: () => StepView[];
  moveTo: (id: string) => void;
  draftText: string;
  creating: boolean;
  onClose: () => void;
}

function handlersFor({ current, dispatch, save, advance, latestViews, moveTo, draftText, creating, onClose }: HandlerDeps) {
  const { step } = current;
  const apply = (event: StepEvent): Option<StepState> => {
    const next = stepTransition(step, current.state, event);
    if (next === current.state) return None;
    dispatch({ kind: StepsActionKind.Event, stepId: step.id, event });
    return Some(next);
  };
  return {
    confirmStep: () => {
      if (creating) return;
      const next = apply(current.action.some ? review(current.action.val) : { kind: StepEventKind.Confirm, pendingText: draftText });
      if (next.none) return;
      if (isStepDone(next.val)) {
        advance.arm(step.id, () => {
          const target = nextStepAfterConfirm(latestViews(), step.id);
          if (target.some) moveTo(target.val);
        });
      }
      save(step, next.val);
    },
    bodyChange: (change: PendingChange) => {
      if (current.action.none) return;
      const next = apply({ kind: StepEventKind.BodyChange, change, version: current.action.val.updated_at_wire });
      if (next.some && current.state.kind !== StepStateKind.Saving) save(step, next.val);
    },
    navigate: (id: string) => {
      advance.cancel();
      moveTo(id);
    },
    close: () => {
      advance.cancel();
      onClose();
    },
  };
}

interface ModelInput {
  request: YourTasksRequest;
  views: StepView[];
  current: StepView;
  live: LiveInput;
  draft: Draft;
  advancing: boolean;
  creating: boolean;
  handlers: ReturnType<typeof handlersFor>;
  topicEdits: TopicEdits;
}

function dialogModelOf({ request, views, current, live, draft, advancing, creating, handlers, topicEdits }: ModelInput): YourTasksDialogModel {
  const { input, now } = live;
  const { step } = current;
  const allDone = views.every((view) => isStepSettled(view.state)) && !advancing;
  const ctx = { allDone, topicCount: topicCountOf(current.session), draftHasText: draft.value.trim().length > 0, creating };
  const prev = adjacentStep(views, step.id, -1);
  const next = adjacentStep(views, step.id, 1);
  return {
    dialog: {
      title: dialogTitle(request),
      rail: railFor(request, views, step.id, input, handlers.navigate),
      stepTitle: paneTitle(current, input.viewerId),
      stepSubline: paneSubline(current, now, input.timezone, input.viewerId),
      titleClamp: step.kind === TaskKind.ActionDue,
      titleMark: titleMarkFor(current),
      lead: leadFor(current, ctx, { confirm: handlers.confirmStep, close: handlers.close }),
      position: positionOf(views, step.id),
      onPrev: prev.some ? Some(() => handlers.navigate(prev.val)) : None,
      onNext: next.some ? Some(() => handlers.navigate(next.val)) : None,
      focusKey: step.id,
    },
    railHeader: railHeaderOf(request, views, current, input),
    view: current,
    dueNow: now.setZone(input.dueZone),
    draft,
    topicEdits,
    onStatusChange: (status) => handlers.bodyChange({ kind: ChangeKind.Status, status }),
    onDueDateChange: (dueBy) => handlers.bodyChange({ kind: ChangeKind.DueDate, dueBy }),
    onAssigneesChange: (assigneeIds) => handlers.bodyChange({ kind: ChangeKind.Assignees, assigneeIds }),
  };
}

/** The Your tasks dialog's state and side effects; None until its first usable input. */
export function useYourTasksDialog(request: YourTasksRequest, onClose: () => void): Option<YourTasksDialogModel> {
  const { live, tasks } = useLiveInput(request);
  const { snapshot, dispatch } = useSteps(request, live, tasks);
  const [chosen, setChosen] = useState<Option<string>>(None);
  const currentId = chosen.some ? chosen : snapshot.some ? Some(snapshot.val.startId) : None;
  const draft = useDraft(currentId);
  const advance = useAdvance();

  const views = snapshot.some && live.some ? stepViews(snapshot.val.steps, snapshot.val.states, live.val.input) : [];
  const latestViews = useLatest(views);
  const latestStates = useLatest(snapshot.some ? snapshot.val.states : new Map<string, StepState>());
  const topics = useCoachingSessionTopicWrites();
  const refresh = useRefreshCoachingSessions();
  const saveToast = useSaveToast();
  const creating = useCreating();
  const { run: save, reviewLost } = useSaver({
    topics,
    refresh,
    latestViews,
    latestStates,
    dispatch,
    clearDraft: draft.clearFor,
    onSucceeded: advance.succeeded,
    onFailed: advance.cancelFor,
    saveToast,
  });
  useTransitions(snapshot, views, { onLost: reviewLost, onDrained: save });

  const current = views.find((view) => currentId.some && view.step.id === currentId.val);
  if (live.none || !current) return None;
  const moveTo = (id: string) => {
    setChosen(Some(id));
    draft.reset();
  };
  const topicTarget = { sessionId: current.session.id, stepId: current.step.id };
  const isCreating = creating.has(current.step.id);
  const handlers = handlersFor({ current, dispatch, save, advance, latestViews, moveTo, draftText: draft.value, creating: isCreating, onClose });
  return Some(
    dialogModelOf({
      request,
      views,
      current,
      live: live.val,
      draft: { value: draft.value, onChange: draft.onChange },
      advancing: advance.pending,
      creating: isCreating,
      handlers,
      topicEdits: topicEditsFor(topicTarget, { topics, refresh, clearDraftIfStill: draft.clearIfStill, saveToast, creating }),
    })
  );
}
