import { expect, vi } from "vitest";
import { okAsync } from "neverthrow";
import { StepRailKind } from "@/components/ui/step-dialog";
import type { StepDialogFields, TopicEdits, YourTasksDialogModel } from "@/lib/hooks/use-your-tasks-dialog";
import { PreparationKind } from "@/lib/session-readiness";
import { RailHeaderKind, type StepView, snapshotSteps } from "@/lib/your-tasks-dialog-model";
import { type StepState, StepStateKind } from "@/lib/your-tasks-dialog-state";
import { TaskKind, actionTaskId, prepareTaskId } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import { None, Some } from "@/types/option";
import { NOW, OTHER, personSession } from "../../../lib/your-tasks-fixtures";

export const SESSION = personSession("s1", "Priya", "Raman", "2026-08-18T16:30:00");

const OPEN: StepState = { kind: StepStateKind.Open };

function prepareView(): StepView {
  const [step] = snapshotSteps([
    { kind: TaskKind.Prepare, id: prepareTaskId(SESSION.id), session: SESSION, preparation: { kind: PreparationKind.Set } },
  ]);
  return { step, state: OPEN, session: SESSION, action: None };
}

export function actionView(action: Action): StepView {
  const [step] = snapshotSteps([{ kind: TaskKind.ActionDue, id: actionTaskId(action.id), session: SESSION, action }]);
  return { step, state: OPEN, session: SESSION, action: Some(action) };
}

export function topicEdits(): TopicEdits {
  return { onCreate: vi.fn(() => okAsync(undefined)), onEdit: vi.fn(), onDelete: vi.fn(), onReorder: vi.fn() };
}

export function dialogModel(
  overrides: Partial<YourTasksDialogModel> = {},
  dialog: Partial<StepDialogFields> = {}
): YourTasksDialogModel {
  return {
    dialog: {
      title: "Your tasks",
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
      titleMark: { done: false, doneLabel: "Done", notDoneLabel: "Not done" },
      lead: { kind: "confirm", label: "Mark reviewed", disabled: false, pending: false, onConfirm: vi.fn() },
      position: { index: 2, total: 5 },
      onPrev: Some(vi.fn()),
      onNext: Some(vi.fn()),
      focusKey: "prepare:s1",
      ...dialog,
    },
    railHeader: { kind: RailHeaderKind.Text, text: "Today · 3 remaining" },
    view: prepareView(),
    now: NOW,
    draft: { value: "", onChange: vi.fn() },
    topicEdits: topicEdits(),
    onStatusChange: vi.fn(),
    onDueDateChange: vi.fn(),
    onAssigneesChange: vi.fn(),
    ...overrides,
  };
}

export function viewport(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
}

export function expectOpensInNewTab(link: HTMLElement) {
  expect(link).toHaveAttribute("target", "_blank");
  expect(link.getAttribute("rel")).toContain("noopener");
  expect(link.querySelector("svg.lucide-external-link")).toHaveAttribute("aria-hidden", "true");
  expect(link.querySelector(".sr-only")).toHaveTextContent("(opens in a new tab)");
}
