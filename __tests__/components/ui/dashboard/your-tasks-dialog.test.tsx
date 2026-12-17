import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { YourTasksDialog } from "@/components/ui/dashboard/your-tasks-dialog";
import { TaskWindow } from "@/lib/briefing-window";
import type { YourTasksDialogModel } from "@/lib/hooks/use-your-tasks-dialog";
import { RailHeaderKind, type StepView } from "@/lib/your-tasks-dialog-model";
import { ChangeKind, type StepState, StepStateKind } from "@/lib/your-tasks-dialog-state";
import { changedLabel, goneLine } from "@/lib/your-tasks-copy";
import { flatRail } from "@/components/ui/step-dialog";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { type Option, None, Some } from "@/types/option";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";
import { CHICAGO, EHAB, OTHER, VIEWER, dueAction } from "../../../lib/your-tasks-fixtures";
import { actionView, dialogModel, viewport } from "./your-tasks-dialog-fixtures";

const h = vi.hoisted(() => ({
  model: { none: true, some: false } as unknown,
  bodyProps: {} as object,
  display: {} as TimezoneDisplayContextValue,
}));

vi.mock("@/lib/hooks/use-your-tasks-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks-dialog")>()),
  useYourTasksDialog: () => h.model,
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => CHICAGO }));
vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => h.display }));
vi.mock("@/components/ui/dashboard/your-tasks-prepare-step", () => ({
  YourTasksPrepareStep: (props: object) => {
    h.bodyProps = props;
    return <div data-testid="prepare-body" />;
  },
}));
vi.mock("@/components/ui/dashboard/your-tasks-action-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/dashboard/your-tasks-action-step")>()),
  YourTasksActionStep: (props: object) => {
    h.bodyProps = props;
    return <div data-testid="action-body" />;
  },
}));

const WINDOW: YourTasksRequest = { kind: "window", window: TaskWindow.Today, start: None };

const GONE_LEAD = { lead: { kind: "none" } } as const;

function gone(view: StepView): StepView {
  return { ...view, state: { kind: StepStateKind.Gone } };
}

function renderWith(model: Option<YourTasksDialogModel>) {
  h.model = model;
  return render(<YourTasksDialog request={WINDOW} onClose={vi.fn()} locale="us" />);
}

function expectGoneLineInBody(dialog: HTMLElement) {
  const line = within(dialog).getByText(goneLine);
  expect(line.tagName).toBe("P");
  expect(line).toHaveClass("text-muted-foreground");
  expect(within(dialog).getAllByText(goneLine)).toHaveLength(1);
  const footer = within(dialog).getByRole("button", { name: "Previous step" }).parentElement as HTMLElement;
  expect(footer).not.toContainElement(line);
  expect(within(dialog).queryByRole("button", { name: "Mark reviewed" })).not.toBeInTheDocument();
}

beforeEach(() => {
  h.display = mockTimezoneDisplay();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("YourTasksDialog", () => {
  it("renders nothing before the model is ready", () => {
    viewport(true);
    renderWith(None);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a session request at once with a quiet placeholder, then swaps in the step", () => {
    viewport(true);
    h.model = None;
    const onClose = vi.fn();
    const session: YourTasksRequest = { kind: "session", session: EHAB };
    const { rerender } = render(<YourTasksDialog request={session} onClose={onClose} locale="us" />);
    const dialog = screen.getByRole("dialog", { name: "Prepare" });
    expect(within(dialog).getByTestId("your-tasks-dialog-placeholder")).toHaveAttribute("aria-busy", "true");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/ of /)).not.toBeInTheDocument();
    h.model = Some(dialogModel({}, { title: "Prepare" }));
    rerender(<YourTasksDialog request={session} onClose={onClose} locale="us" />);
    expect(screen.getByRole("dialog", { name: "Prepare" })).toBe(dialog);
    expect(within(dialog).getByTestId("prepare-body")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("your-tasks-dialog-placeholder")).not.toBeInTheDocument();
  });

  it("closes the loading shell", () => {
    viewport(true);
    h.model = None;
    const onClose = vi.fn();
    render(<YourTasksDialog request={{ kind: "session", session: EHAB }} onClose={onClose} locale="us" />);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Prepare" })).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders the grouped rail, a polite remaining count, and the step heading", () => {
    viewport(true);
    renderWith(Some(dialogModel()));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByRole("list", { name: "Priya · 4:30 PM" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Send Priya the notes/ })).toBeInTheDocument();
    const remaining = within(dialog).getByText("Today · 3 remaining");
    expect(remaining).toHaveAttribute("aria-live", "polite");
    expect(within(dialog).getByRole("heading", { name: "Add topics for Priya" })).toBeInTheDocument();
    expect(within(dialog).getByText("Today 4:30 PM")).toBeInTheDocument();
    expect(screen.getByTestId("prepare-body")).toBeInTheDocument();
  });

  it("renders the action body on an action step", () => {
    viewport(true);
    renderWith(Some(dialogModel({ view: actionView(dueAction()) }, { focusKey: "action:a1" })));
    expect(screen.getByTestId("action-body")).toBeInTheDocument();
    expect(screen.queryByTestId("prepare-body")).not.toBeInTheDocument();
  });

  const SAVING_PREPARE: StepState = {
    kind: StepStateKind.Saving,
    change: { kind: ChangeKind.MarkViewed, text: None },
    base: None,
    acknowledged: false,
    queued: None,
  };

  it.each<[string, StepState, boolean]>([
    ["Open", { kind: StepStateKind.Open }, false],
    ["Saving", SAVING_PREPARE, true],
  ])("Add is disabled on a %s prepare step: %s", (_kind, state, disabled) => {
    viewport(true);
    const { view } = dialogModel();
    renderWith(Some(dialogModel({ view: { ...view, state } })));
    expect(h.bodyProps).toHaveProperty("addDisabled", disabled);
  });

  it.each([
    ["prepare", {}],
    ["action", { view: actionView(dueAction()) }],
  ])("leaves the dialog open when a %s body's new-tab link is followed", (_kind, overrides) => {
    viewport(true);
    renderWith(Some(dialogModel(overrides)));
    expect(h.bodyProps).not.toHaveProperty("onClose");
  });

  it("shows the gone line in place of the body on a prepare step that no longer needs you", () => {
    viewport(true);
    const model = dialogModel();
    renderWith(Some(dialogModel({ view: gone(model.view) }, GONE_LEAD)));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByRole("heading", { name: "Add topics for Priya" })).toBeInTheDocument();
    expectGoneLineInBody(dialog);
    expect(screen.queryByTestId("prepare-body")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: /Open session/ })).not.toBeInTheDocument();
  });

  it.each([true, false])("shows the Changed pill beside the subline on a changed action (desktop %s)", (desktop) => {
    viewport(desktop);
    renderWith(Some(dialogModel({ view: { ...actionView(dueAction()), changed: true } }, { focusKey: "action:a1" })));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    const subline = within(dialog).getByText("Today 4:30 PM");
    expect(within(subline.parentElement as HTMLElement).getByText(changedLabel)).toBeInTheDocument();
  });

  it("drops the Changed pill once the action is reviewed", () => {
    viewport(true);
    renderWith(Some(dialogModel({ view: { ...actionView(dueAction()), changed: false } }, { focusKey: "action:a1" })));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).queryByText(changedLabel)).not.toBeInTheDocument();
  });

  it("shows the gone line in place of the fields on an action step that no longer needs you", () => {
    viewport(true);
    renderWith(Some(dialogModel({ view: gone(actionView(dueAction())) }, { ...GONE_LEAD, focusKey: "action:a1" })));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expectGoneLineInBody(dialog);
    expect(screen.queryByTestId("action-body")).not.toBeInTheDocument();
    for (const row of ["Status", "Due", "Assigned to"]) {
      expect(within(dialog).queryByText(row)).not.toBeInTheDocument();
    }
  });

  it("titles a session-scope dialog Prepare, with the person in the rail header", () => {
    viewport(true);
    renderWith(
      Some(
        dialogModel(
          {
            railHeader: {
              kind: RailHeaderKind.Person,
              userId: OTHER,
              initials: "PR",
              fullName: "Priya Raman",
              detail: "Tue, Aug 18 · 4:30 PM",
            },
          },
          {
            title: "Prepare",
            rail: flatRail([]),
            position: { index: 1, total: 1 },
            onPrev: None,
            onNext: None,
          }
        )
      )
    );
    const dialog = screen.getByRole("dialog", { name: "Prepare" });
    expect(within(dialog).getByText("Priya Raman")).toBeInTheDocument();
    expect(within(dialog).getByText("Tue, Aug 18 · 4:30 PM")).toBeInTheDocument();
  });

  it("makes a session-scope dialog's rail rows buttons that navigate", () => {
    viewport(true);
    const onSelect = vi.fn();
    const steps = [
      { id: "prepare:s1", label: "", value: "Add topics", done: false, current: true },
      { id: "action:a1", label: "", value: "Send Priya the notes", done: true, current: false },
    ];
    renderWith(Some(dialogModel({}, { title: "Prepare", rail: flatRail(steps, onSelect) })));
    const dialog = screen.getByRole("dialog", { name: "Prepare" });
    expect(within(dialog).getByRole("button", { name: /Add topics/ })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Send Priya the notes/ }));
    expect(onSelect).toHaveBeenCalledWith("action:a1");
  });

  describe("on a phone", () => {
    it("marks the step title Not done, then Done once confirmed", () => {
      viewport(false);
      const { rerender } = renderWith(Some(dialogModel()));
      expect(screen.getByRole("heading", { name: "Add topics for Priya" })).toHaveAccessibleDescription("Not done");
      h.model = Some(dialogModel({}, { titleMark: { done: true, doneLabel: "Done", notDoneLabel: "Not done" }, lead: { kind: "none" } }));
      rerender(<YourTasksDialog request={WINDOW} onClose={vi.fn()} locale="us" />);
      expect(screen.getByRole("heading", { name: "Add topics for Priya" })).toHaveAccessibleDescription("Done");
    });

    it("puts the confirm between the step arrows", () => {
      viewport(false);
      renderWith(Some(dialogModel()));
      const footer = screen.getByRole("button", { name: "Previous step" }).parentElement as HTMLElement;
      const names = within(footer)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent);
      expect(names).toEqual(["Previous step", "Mark reviewed", "Next step"]);
    });

    it("reads Your tasks with the position in the top bar", () => {
      viewport(false);
      renderWith(Some(dialogModel()));
      const title = screen.getByRole("heading", { name: "Your tasks" });
      expect(title.parentElement).toHaveTextContent(/^Your tasks\s*·\s*2 of 5$/);
      expect(screen.getByText("Today · 3 remaining")).toHaveAttribute("aria-live", "polite");
    });
  });
});

describe("YourTasksDialog zone label", () => {
  const PERSON_HEADER = {
    railHeader: {
      kind: RailHeaderKind.Person,
      userId: OTHER,
      initials: "PR",
      fullName: "Priya Raman",
      detail: "Tue, Aug 18 · 4:30 PM",
    },
  } as const;

  it.each([
    ["text", {}, "Today · 3 remaining"],
    ["person", PERSON_HEADER, "Tue, Aug 18 · 4:30 PM"],
  ])("follows the %s rail header's line while the override is active", (_, overrides, line) => {
    viewport(true);
    h.display = mockTimezoneDisplay({ overrideActive: true, displayZone: "Europe/Lisbon" });
    renderWith(Some(dialogModel(overrides)));
    const dialog = screen.getByRole("dialog");
    const text = within(dialog).getByText(line);
    const label = within(dialog).getByText("Lisbon time");
    expect(text.closest("p")).toContainElement(label);
    expect(text.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the zone out of the text rail header's live region", () => {
    viewport(true);
    h.display = mockTimezoneDisplay({ overrideActive: true, displayZone: "Europe/Lisbon" });
    renderWith(Some(dialogModel()));
    const live = within(screen.getByRole("dialog")).getByText("Today · 3 remaining");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).not.toHaveTextContent("Lisbon time");
  });

  it.each([
    ["text", {}],
    ["person", PERSON_HEADER],
  ])("leaves the %s rail header alone without the override", (_, overrides) => {
    viewport(true);
    renderWith(Some(dialogModel(overrides)));
    expect(screen.queryByText("Lisbon time")).not.toBeInTheDocument();
  });
});
