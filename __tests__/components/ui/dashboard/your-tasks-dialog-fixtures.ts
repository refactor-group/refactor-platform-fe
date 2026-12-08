import { vi } from "vitest";
import { okAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { StepRailKind } from "@/components/ui/step-dialog";
import {
  type CurrentBody,
  CurrentBodyKind,
  RailHeaderKind,
  type YourTasksDialogModel,
} from "@/lib/hooks/use-your-tasks-dialog";
import { PreparationKind } from "@/lib/session-readiness";
import { toSessionDate } from "@/lib/session-window";
import type { StepView } from "@/lib/your-tasks-dialog-model";
import { type StepState, StepStateKind } from "@/lib/your-tasks-dialog-state";
import { TaskKind } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { ItemStatus } from "@/types/general";
import { None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession, mockParticipants } from "../../../test-utils";

export const CHICAGO = "America/Chicago";
export const VIEWER = "coach-1";
export const OTHER = "coachee-1";
/** Tuesday, Aug 18. */
export const NOW = DateTime.fromISO("2026-08-18T14:00:00", { zone: CHICAGO });
export const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

export const SESSION: EnrichedCoachingSession = createMockEnrichedSession({
  id: "s1",
  date: toSessionDate(local("2026-08-18T16:30:00")),
  participants: Some(
    mockParticipants(VIEWER, OTHER, RelationshipKind.Coaching, {
      coach: { first_name: "Jim", last_name: "Hodapp" },
      coachee: { first_name: "Priya", last_name: "Raman" },
    })
  ),
});

export const OPEN: StepState = { kind: StepStateKind.Open };

export function prepareView(session = SESSION): StepView {
  return {
    step: {
      id: `prepare:${session.id}`,
      kind: TaskKind.Prepare,
      sessionId: session.id,
      actionId: None,
      readyAtOpen: false,
      opened: { session, action: None, preparation: Some({ kind: PreparationKind.Set }) },
    },
    state: OPEN,
    session,
    action: None,
  };
}

export function dueAction(overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id: "a1",
    coaching_session_id: "prev",
    body: "Send Priya the notes",
    status: ItemStatus.InProgress,
    status_changed_at: local("2026-08-12T09:00:00"),
    due_by: Some(local("2026-08-14T12:00:00")),
    assignee_ids: [VIEWER],
    ...overrides,
  });
}

export function actionView(action: Action, state: StepState = OPEN, session = SESSION): StepView {
  return {
    step: {
      id: `action:${action.id}`,
      kind: TaskKind.ActionDue,
      sessionId: session.id,
      actionId: Some(action.id),
      readyAtOpen: false,
      opened: { session, action: Some(action), preparation: None },
    },
    state,
    session,
    action: Some(action),
  };
}

export type PrepareBody = Extract<CurrentBody, { kind: CurrentBodyKind.Prepare }>;
export type ActionBody = Extract<CurrentBody, { kind: CurrentBodyKind.Action }>;

export function prepareBody(view = prepareView()): PrepareBody {
  return {
    kind: CurrentBodyKind.Prepare,
    view,
    draft: { value: "", onChange: vi.fn() },
    onCreate: vi.fn(() => okAsync(undefined)),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onReorder: vi.fn(),
  };
}

export function actionBody(view = actionView(dueAction())): ActionBody {
  return { kind: CurrentBodyKind.Action, view, now: NOW, onStatusChange: vi.fn(), onDueDateChange: vi.fn() };
}

export function dialogModel(overrides: Partial<YourTasksDialogModel> = {}): YourTasksDialogModel {
  return {
    title: "Your tasks",
    railHeader: { kind: RailHeaderKind.Text, text: "Today · 3 remaining" },
    rail: {
      kind: StepRailKind.Grouped,
      groups: [
        {
          id: "s1",
          person: { userId: OTHER, initials: "PR" },
          label: "Priya · 4:30 PM",
          steps: [
            { id: "prepare:s1", label: "Add topics", value: "Add topics", done: false, current: true },
            { id: "action:a1", label: "Send Priya the notes", value: "Send Priya the notes", done: false, current: false },
          ],
        },
      ],
      onSelect: vi.fn(),
    },
    stepTitle: "Add topics for Priya",
    stepSubline: "Today 4:30 PM",
    titleClamp: false,
    lead: { kind: "confirm", label: "Mark prepared", disabled: false, pending: false, onConfirm: vi.fn() },
    position: { index: 2, total: 5 },
    onPrev: Some(vi.fn()),
    onNext: Some(vi.fn()),
    focusKey: "prepare:s1",
    current: prepareBody(),
    ...overrides,
  };
}

export function viewport(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
}

/** Clicks a link without jsdom attempting the navigation. */
export function clickLink(link: HTMLElement) {
  link.addEventListener("click", (event) => event.preventDefault(), { once: true });
  link.click();
}
