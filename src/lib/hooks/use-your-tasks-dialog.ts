"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ResultAsync } from "neverthrow";
import type { DateTime } from "ts-luxon";
import type { StepDialogLead, StepRail } from "@/components/ui/step-dialog";
import { useActionMutation } from "@/lib/api/actions";
import { useCoachingSessionTopicWrites } from "@/lib/api/coaching-session-topics";
import { CoachingSessionViewApi } from "@/lib/api/coaching-session-views";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWeekAt } from "@/lib/hooks/use-week-at";
import { useWeekSessions } from "@/lib/hooks/use-week-sessions";
import { type YourTasksState, YourTasksStateKind, useYourTasks } from "@/lib/hooks/use-your-tasks";
import { participantName, otherParticipantInSession } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { toast } from "@/lib/toast";
import { prefersReducedMotion } from "@/lib/utils/motion";
import { CURRENT_WEEK, weekOffsetOf } from "@/lib/week-grid/week";
import { type TaskInput, TaskKind } from "@/lib/your-tasks";
import { personHeaderDetail, saveErrorMessage, topicSaveErrorMessage } from "@/lib/your-tasks-copy";
import {
  ConfirmKind,
  type DialogScope,
  DialogScopeKind,
  type DialogStep,
  type LeadView,
  LeadKind,
  type StepEvent,
  StepEventKind,
  type StepView,
  adjacentStep,
  dialogTitle,
  initialState,
  isStepDone,
  leadFor,
  liveFacts,
  nextStepAfterConfirm,
  paneSubline,
  paneTitle,
  positionOf,
  railFor,
  railHeaderText,
  remainingCount,
  sessionSnapshot,
  snapshotSteps,
  stepTransition,
  stepViews,
} from "@/lib/your-tasks-dialog-model";
import { ChangeKind, type PendingChange, PrepareStage, type StepState, StepStateKind } from "@/lib/your-tasks-dialog-state";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export const YOUR_TASKS_SAVE_TOAST = "your-tasks-save";
const ADVANCE_MS = 600;
const TRY_AGAIN = "Try again";

export enum RailHeaderKind {
  Text = "text",
  Person = "person",
}

export type RailHeader =
  | { kind: RailHeaderKind.Text; text: string }
  | { kind: RailHeaderKind.Person; userId: Id; initials: string; fullName: string; detail: string };

export enum CurrentBodyKind {
  Prepare = "prepare",
  Action = "action",
}

export interface Draft {
  value: string;
  onChange: (value: string) => void;
}

export type CurrentBody =
  | {
      kind: CurrentBodyKind.Prepare;
      view: StepView;
      draft: Draft;
      onCreate: (body: string) => ResultAsync<void, unknown>;
      onEdit: (id: Id, body: string) => void;
      onDelete: (id: Id) => void;
      onReorder: (orderedIds: Id[]) => void;
    }
  | {
      kind: CurrentBodyKind.Action;
      view: StepView;
      /** The briefing's clock, in the user's zone. */
      now: DateTime;
      onStatusChange: (status: ItemStatus) => void;
      onDueDateChange: (date: DateTime) => void;
    };

export interface YourTasksDialogModel {
  title: string;
  railHeader: RailHeader;
  rail: StepRail;
  stepTitle: string;
  stepSubline: string;
  /** True on action steps. */
  titleClamp: boolean;
  lead: StepDialogLead;
  position: { index: number; total: number };
  onPrev: Option<() => void>;
  onNext: Option<() => void>;
  /** The current step id. */
  focusKey: string;
  current: CurrentBody;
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

function scopeOf(request: YourTasksRequest): DialogScope {
  return request.kind === "window" ? { kind: DialogScopeKind.Window, window: request.window } : { kind: DialogScopeKind.Session };
}

function sessionOf(request: YourTasksRequest): Option<EnrichedCoachingSession> {
  return request.kind === "session" ? Some(request.session) : None;
}

function stateOf(states: ReadonlyMap<string, StepState>, stepId: string): StepState {
  const state = states.get(stepId);
  if (!state) throw new Error(`No state for step ${stepId}`);
  return state;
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
        withStates(snapshot.val, (step, state) =>
          stepTransition(step, state, { kind: StepEventKind.Live, facts: liveFacts(step, input) })
        )
      );
    }
    default: {
      const _exhaustive: never = action;
      throw new Error(`Unhandled steps action: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function startStep(request: YourTasksRequest, steps: DialogStep[], states: ReadonlyMap<string, StepState>): string {
  if (request.kind === "window" && request.start.some) {
    const start = request.start.val;
    if (steps.some((step) => step.id === start)) return start;
  }
  const undone = steps.find((step) => !isStepDone(stateOf(states, step.id)));
  return (undone ?? steps[0]).id;
}

function snapshotFor(request: YourTasksRequest, tasks: Option<LoadedTasks>, viewerId: Id): DialogStep[] {
  if (request.kind === "session") return sessionSnapshot(request.session, viewerId);
  return tasks.some ? snapshotSteps(tasks.val.tasks[request.window]) : [];
}

function takeSnapshot(request: YourTasksRequest, live: Option<LiveInput>, tasks: Option<LoadedTasks>): Option<Snapshot> {
  if (live.none) return None;
  const { input } = live.val;
  const steps = snapshotFor(request, tasks, input.viewerId);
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

/** The session's week as a task input; Prepare steps only need the session to exist. */
function useSessionScopeInput(session: Option<EnrichedCoachingSession>, now: DateTime): TaskInput {
  const viewerId = useAuthStore((s) => s.userId);
  const timezone = useUserTimezone();
  const offset = session.some ? weekOffsetOf(sessionStartIn(session.val.date, timezone), now, timezone) : CURRENT_WEEK;
  const week = useWeekSessions(useWeekAt(offset, now, timezone));
  const loaded = !week.isLoading && !week.isError;
  const sessions = useMemo(
    () => (loaded || session.none ? week.sessions : [session.val]),
    [loaded, session, week.sessions]
  );
  return useMemo(
    () => ({ sessions, actionsByRelationship: new Map<Id, Action[]>(), history: sessions, viewerId, now, timezone }),
    [sessions, viewerId, now, timezone]
  );
}

function useLiveInput(request: YourTasksRequest): { live: Option<LiveInput>; tasks: Option<LoadedTasks> } {
  const { state, now } = useYourTasks();
  const tasks = useLastLoaded(state);
  const session = useMemo(() => sessionOf(request), [request]);
  const sessionInput = useSessionScopeInput(session, now);
  const live = useMemo<Option<LiveInput>>(() => {
    if (request.kind === "session") return Some({ input: sessionInput, now });
    return tasks.some ? Some({ input: tasks.val.input, now }) : None;
  }, [request.kind, sessionInput, tasks, now]);
  return { live, tasks };
}

function useSteps(request: YourTasksRequest, live: Option<LiveInput>, tasks: Option<LoadedTasks>) {
  const [snapshot, dispatch] = useReducer(stepsReducer, undefined, () => takeSnapshot(request, live, tasks));
  if (snapshot.none) {
    const opened = takeSnapshot(request, live, tasks);
    if (opened.some) dispatch({ kind: StepsActionKind.Open, snapshot: opened.val });
  }
  useEffect(() => {
    if (live.some) dispatch({ kind: StepsActionKind.Live, input: live.val.input });
  }, [live]);
  return { snapshot, dispatch };
}

interface PendingAdvance {
  stepId: string;
  timer: ReturnType<typeof setTimeout>;
}

/** The 600ms advance after a footer confirm. */
function useAdvance() {
  const pendingRef = useRef<Option<PendingAdvance>>(None);
  const [pending, setPending] = useState(false);
  const clear = () => {
    if (pendingRef.current.some) clearTimeout(pendingRef.current.val.timer);
    pendingRef.current = None;
  };
  const cancel = () => {
    clear();
    setPending(false);
  };
  const cancelFor = (stepId: string) => {
    if (pendingRef.current.some && pendingRef.current.val.stepId === stepId) cancel();
  };
  const schedule = (stepId: string, move: () => void) => {
    cancel();
    if (prefersReducedMotion()) return move();
    setPending(true);
    const timer = setTimeout(() => {
      pendingRef.current = None;
      setPending(false);
      move();
    }, ADVANCE_MS);
    pendingRef.current = Some({ stepId, timer });
  };
  useEffect(() => clear, []);
  return { pending, schedule, cancel, cancelFor };
}

/** The current step's add-field text, owned by the step it was typed on. */
function useDraft(currentId: Option<string>) {
  const [draft, setDraft] = useState({ stepId: "", value: "" });
  const onStep = currentId.some && draft.stepId === currentId.val;
  return {
    value: onStep ? draft.value : "",
    onChange: (value: string) => {
      if (currentId.some) setDraft({ stepId: currentId.val, value });
    },
    reset: () => setDraft({ stepId: "", value: "" }),
    clearFor: (stepId: string) => setDraft((d) => (d.stepId === stepId ? { ...d, value: "" } : d)),
  };
}

interface Saver {
  run: (step: DialogStep, state: StepState) => void;
}

type ChangeRunner = (step: DialogStep, change: PendingChange) => ResultAsync<void, unknown>;

function fromPromise(promise: () => Promise<unknown>): ResultAsync<void, unknown> {
  return ResultAsync.fromPromise(promise(), (error) => error).map(() => undefined);
}

function showSaveError(message: string, retry: () => void): void {
  toast.error(message, { id: YOUR_TASKS_SAVE_TOAST, action: { label: TRY_AGAIN, onClick: retry } });
}

function dismissSaveError(): void {
  toast.dismiss(YOUR_TASKS_SAVE_TOAST);
}

/** Runs a Saving state's change, feeding the result back into the machine. */
function saverFor(
  runChange: ChangeRunner,
  latestStates: () => ReadonlyMap<string, StepState>,
  dispatch: (action: StepsAction) => void,
  onFailed: (stepId: string) => void
): Saver {
  const send = (step: DialogStep, event: StepEvent) => dispatch({ kind: StepsActionKind.Event, stepId: step.id, event });
  const retry = (step: DialogStep, self: Saver) => {
    const state = stateOf(latestStates(), step.id);
    const next = stepTransition(step, state, RETRY);
    if (next === state) return;
    send(step, RETRY);
    self.run(step, next);
  };
  const saver: Saver = {
    run: (step, state) => {
      if (state.kind !== StepStateKind.Saving || state.acknowledged) return;
      runChange(step, state.change).match(
        () => {
          dismissSaveError();
          send(step, SAVED);
          saver.run(step, stepTransition(step, state, SAVED));
        },
        () => {
          send(step, SAVE_FAILED);
          onFailed(step.id);
          showSaveError(saveErrorMessage(state.change), () => retry(step, saver));
        }
      );
    },
  };
  return saver;
}

function liveActionOf(views: StepView[], step: DialogStep): Action {
  const view = views.find((candidate) => candidate.step.id === step.id);
  if (!view || view.action.none) throw new Error(`Action step ${step.id} has no action`);
  return view.action.val;
}

interface ChangeEffects {
  topics: ReturnType<typeof useCoachingSessionTopicWrites>;
  updateAction: (id: Id, action: Action) => Promise<Action>;
  latestViews: () => StepView[];
  refresh: () => void;
  clearDraft: (stepId: string) => void;
}

function changeRunner({ topics, updateAction, latestViews, refresh, clearDraft }: ChangeEffects): ChangeRunner {
  const updateWith = (step: DialogStep, fields: Pick<Action, "status"> | Pick<Action, "due_by">) => {
    const action = liveActionOf(latestViews(), step);
    return fromPromise(() => updateAction(action.id, { ...action, ...fields }));
  };
  return (step, change) => {
    switch (change.kind) {
      case ChangeKind.MarkPrepared:
        switch (change.stage) {
          case PrepareStage.AddTopic: {
            const { text } = change;
            if (text.none) throw new Error(`Step ${step.id} adds a topic without text`);
            return fromPromise(() => topics.create(step.sessionId, text.val.trim())).map(() => clearDraft(step.id));
          }
          case PrepareStage.MarkViewed:
            return fromPromise(() => CoachingSessionViewApi.markViewed(step.sessionId)).map(() => refresh());
          default: {
            const _exhaustive: never = change.stage;
            throw new Error(`Unhandled prepare stage: ${_exhaustive}`);
          }
        }
      case ChangeKind.Complete:
        return updateWith(step, { status: ItemStatus.Completed });
      case ChangeKind.Status:
        return updateWith(step, { status: change.status });
      case ChangeKind.DueDate:
        return updateWith(step, { due_by: Some(change.dueBy) });
      default: {
        const _exhaustive: never = change;
        throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
      }
    }
  };
}

function topicEdits(topics: ChangeEffects["topics"], sessionId: Id, refresh: () => void) {
  const attempt = (call: () => Promise<unknown>) => {
    void fromPromise(call).match(
      () => {
        dismissSaveError();
        refresh();
      },
      () => showSaveError(topicSaveErrorMessage, () => attempt(call))
    );
  };
  const addError = saveErrorMessage({ kind: ChangeKind.MarkPrepared, stage: PrepareStage.AddTopic, text: None });
  return {
    onCreate: (body: string) =>
      fromPromise(() => topics.create(sessionId, body))
        .map(() => {
          dismissSaveError();
          refresh();
        })
        .mapErr((error) => {
          toast.error(addError, { id: YOUR_TASKS_SAVE_TOAST });
          return error;
        }),
    onEdit: (id: Id, body: string) => attempt(() => topics.update(sessionId, id, { body })),
    onDelete: (id: Id) => attempt(() => topics.delete(sessionId, id)),
    onReorder: (orderedIds: Id[]) => attempt(() => topics.reorder(sessionId, orderedIds)),
  };
}

function topicCountOf(session: EnrichedCoachingSession): number {
  return session.topics.some ? session.topics.val.length : 0;
}

function railHeaderOf(scope: DialogScope, views: StepView[], current: StepView, input: TaskInput): RailHeader {
  const text = railHeaderText(scope, remainingCount(views));
  if (text.some) return { kind: RailHeaderKind.Text, text: text.val };
  const detail = personHeaderDetail(sessionStartIn(current.session.date, input.timezone));
  const other = otherParticipantInSession(current.session, input.viewerId);
  if (other.none) return { kind: RailHeaderKind.Text, text: detail };
  const { id, first_name, last_name } = other.val;
  return { kind: RailHeaderKind.Person, userId: id, initials: initialsOf(first_name, last_name), fullName: participantName(other.val), detail };
}

function dialogLead(lead: LeadView, onConfirm: (confirm: ConfirmKind) => void): StepDialogLead {
  switch (lead.kind) {
    case LeadKind.Confirm:
      return { kind: "confirm", label: lead.label, disabled: lead.disabled, pending: false, onConfirm: () => onConfirm(lead.confirm) };
    case LeadKind.Hint:
      return { kind: "hint", text: lead.text };
    default: {
      const _exhaustive: never = lead;
      throw new Error(`Unhandled lead: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function useLatest<T>(value: T): () => T {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return () => ref.current;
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
  const currentView = views.find((view) => currentId.some && view.step.id === currentId.val);
  const latestViews = useLatest(views);
  const latestStates = useLatest(snapshot.some ? snapshot.val.states : new Map<string, StepState>());
  const topics = useCoachingSessionTopicWrites();
  const { update: updateAction } = useActionMutation();
  const refresh = useRefreshCoachingSessions();
  const runChange = changeRunner({ topics, updateAction, latestViews, refresh, clearDraft: draft.clearFor });
  const saver = saverFor(runChange, latestStates, dispatch, advance.cancelFor);

  if (live.none || !currentView) return None;
  const { input, now } = live.val;
  const current = currentView;
  const { step } = current;
  const scope = scopeOf(request);

  const moveTo = (id: string) => {
    setChosen(Some(id));
    draft.reset();
  };
  const navigate = (id: string) => {
    advance.cancel();
    moveTo(id);
  };
  const apply = (event: StepEvent): Option<StepState> => {
    const next = stepTransition(step, current.state, event);
    if (next === current.state) return None;
    dispatch({ kind: StepsActionKind.Event, stepId: step.id, event });
    return Some(next);
  };
  const confirmStep = (pendingText: Option<string>) => {
    const next = apply({ kind: StepEventKind.Confirm, pendingText });
    if (next.none) return;
    if (isStepDone(next.val)) {
      advance.schedule(step.id, () => {
        const target = nextStepAfterConfirm(latestViews(), step.id);
        if (target.some) moveTo(target.val);
      });
    }
    saver.run(step, next.val);
  };
  const onConfirm = (confirm: ConfirmKind) => {
    switch (confirm) {
      case ConfirmKind.MarkPrepared:
        return confirmStep(Some(draft.value));
      case ConfirmKind.MarkCompleted:
        return confirmStep(None);
      case ConfirmKind.Close:
        advance.cancel();
        return onClose();
      default: {
        const _exhaustive: never = confirm;
        throw new Error(`Unhandled confirm: ${_exhaustive}`);
      }
    }
  };
  const bodyChange = (change: PendingChange) => {
    const next = apply({ kind: StepEventKind.BodyChange, change });
    if (next.some) saver.run(step, next.val);
  };

  const allDone = views.every((view) => isStepDone(view.state)) && !advance.pending;
  const lead = leadFor(current, { allDone, topicCount: topicCountOf(current.session), draftHasText: draft.value.trim().length > 0 });
  const prev = adjacentStep(views, step.id, "prev");
  const next = adjacentStep(views, step.id, "next");

  return Some({
    title: dialogTitle(scope),
    railHeader: railHeaderOf(scope, views, current, input),
    rail: railFor(scope, views, step.id, input, navigate),
    stepTitle: paneTitle(current, input.viewerId),
    stepSubline: paneSubline(current, now, input.timezone, input.viewerId),
    titleClamp: step.kind === TaskKind.ActionDue,
    lead: dialogLead(lead, onConfirm),
    position: positionOf(views, step.id),
    onPrev: prev.some ? Some(() => navigate(prev.val)) : None,
    onNext: next.some ? Some(() => navigate(next.val)) : None,
    focusKey: step.id,
    current: currentBody(current, {
      now: now.setZone(input.timezone),
      draft: { value: draft.value, onChange: draft.onChange },
      edits: topicEdits(topics, step.sessionId, refresh),
      onStatusChange: (status) => bodyChange({ kind: ChangeKind.Status, status }),
      onDueDateChange: (dueBy) => bodyChange({ kind: ChangeKind.DueDate, dueBy }),
    }),
  });
}

interface BodyHandlers {
  now: DateTime;
  draft: Draft;
  edits: ReturnType<typeof topicEdits>;
  onStatusChange: (status: ItemStatus) => void;
  onDueDateChange: (date: DateTime) => void;
}

function currentBody(view: StepView, handlers: BodyHandlers): CurrentBody {
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return { kind: CurrentBodyKind.Prepare, view, draft: handlers.draft, ...handlers.edits };
    case TaskKind.ActionDue:
      return {
        kind: CurrentBodyKind.Action,
        view,
        now: handlers.now,
        onStatusChange: handlers.onStatusChange,
        onDueDateChange: handlers.onDueDateChange,
      };
    default: {
      const _exhaustive: never = view.step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}
