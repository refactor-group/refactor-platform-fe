import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { YourTasksDialog } from "@/components/ui/dashboard/your-tasks-dialog";
import { TaskWindow } from "@/lib/briefing-window";
import type { YourTasksDialogModel } from "@/lib/hooks/use-your-tasks-dialog";
import { RailHeaderKind, type StepView } from "@/lib/your-tasks-dialog-model";
import { StepStateKind } from "@/lib/your-tasks-dialog-state";
import { changedLabel, goneHint } from "@/lib/your-tasks-copy";
import { StepRailKind } from "@/components/ui/step-dialog";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { type Option, None, Some } from "@/types/option";
import { CHICAGO, OTHER, VIEWER, dueAction } from "../../../lib/your-tasks-fixtures";
import { actionView, dialogModel, viewport } from "./your-tasks-dialog-fixtures";

const h = vi.hoisted(() => ({ model: { none: true, some: false } as unknown }));

vi.mock("@/lib/hooks/use-your-tasks-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks-dialog")>()),
  useYourTasksDialog: () => h.model,
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => CHICAGO }));
vi.mock("@/components/ui/dashboard/your-tasks-prepare-step", () => ({
  YourTasksPrepareStep: () => <div data-testid="prepare-body" />,
}));
vi.mock("@/components/ui/dashboard/your-tasks-action-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/dashboard/your-tasks-action-step")>()),
  YourTasksActionStep: () => <div data-testid="action-body" />,
}));

const WINDOW: YourTasksRequest = { kind: "window", window: TaskWindow.Today, start: None };

const GONE_LEAD = { lead: { kind: "hint", text: goneHint } } as const;

function gone(view: StepView): StepView {
  return { ...view, state: { kind: StepStateKind.Gone } };
}

function renderWith(model: Option<YourTasksDialogModel>) {
  h.model = model;
  return render(<YourTasksDialog request={WINDOW} onClose={vi.fn()} locale="us" />);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("YourTasksDialog", () => {
  it("renders nothing before the model is ready", () => {
    viewport(true);
    renderWith(None);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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

  it("shows no body on a prepare step that no longer needs you", () => {
    viewport(true);
    const model = dialogModel();
    renderWith(Some(dialogModel({ view: gone(model.view) }, GONE_LEAD)));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByRole("heading", { name: "Add topics for Priya" })).toBeInTheDocument();
    expect(within(dialog).getByText(goneHint)).toBeInTheDocument();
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

  it("shows no fields on an action step that no longer needs you", () => {
    viewport(true);
    renderWith(Some(dialogModel({ view: gone(actionView(dueAction())) }, { ...GONE_LEAD, focusKey: "action:a1" })));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByText(goneHint)).toBeInTheDocument();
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
            rail: { kind: StepRailKind.Flat, steps: [] },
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

  describe("on a phone", () => {
    it("puts the confirm between the step arrows", () => {
      viewport(false);
      renderWith(Some(dialogModel()));
      const footer = screen.getByRole("button", { name: "Previous step" }).parentElement as HTMLElement;
      const names = within(footer)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent);
      expect(names).toEqual(["Previous step", "Mark prepared", "Next step"]);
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
