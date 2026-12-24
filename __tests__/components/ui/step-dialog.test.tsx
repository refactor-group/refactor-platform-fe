import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  flatRail,
  MobileFooterLayout,
  StepDialog,
  StepDialogHeight,
  StepDialogVariant,
  StepRailKind,
  type StepDialogLead,
  type StepRailGroup,
  type StepRailItem,
} from "@/components/ui/step-dialog";
import type { SummaryPart } from "@/components/ui/step-summary";
import { None, Some } from "@/types/option";

function viewport(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const STEPS: StepRailItem[] = [
  { id: "who", label: "Who", value: "Ehab Badawi", done: true, current: false },
  { id: "when", label: "When", value: "Tuesday, August 18, 2:30 PM", done: true, current: true },
  { id: "repeat", label: "Repeats", value: "Doesn't repeat", done: false, current: false },
];

function renderDialog(overrides: Partial<Parameters<typeof StepDialog>[0]> = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    title: "New session",
    rail: flatRail(STEPS),
    stepTitle: "When",
    position: { index: 2, total: 3 },
    lead: { kind: "none" } as StepDialogLead,
    onPrev: Some(vi.fn()),
    onNext: Some(vi.fn()),
    height: StepDialogHeight.Tall,
    variant: StepDialogVariant.Steps,
    children: <p>Step body</p>,
    ...overrides,
  };
  const view = render(<StepDialog {...props} />);
  return Object.assign(props, { view });
}

function outsideElement(attributes: Record<string, string>): HTMLElement {
  const element = document.createElement("div");
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  return document.body.appendChild(element);
}

/** Radix registers its pointerdown-outside listener on the next tick after opening. */
const outsideListenerReady = () => new Promise((resolve) => setTimeout(resolve, 0));

const confirm = (overrides: Partial<Extract<StepDialogLead, { kind: "confirm" }>> = {}): StepDialogLead => ({
  kind: "confirm",
  label: "Schedule session",
  disabled: false,
  pending: false,
  onConfirm: vi.fn(),
  ...overrides,
});

describe("StepDialog on desktop", () => {
  it("is a dialog named by its title, with the step title, subline and body", () => {
    viewport(true);
    renderDialog({ stepSubline: "Choose a day and time." });
    expect(screen.getByRole("dialog", { name: "New session" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "When" })).toBeInTheDocument();
    expect(screen.getByText("Choose a day and time.")).toBeInTheDocument();
    expect(screen.getByText("Step body")).toBeInTheDocument();
  });

  it("lists the steps in the rail and marks the current one", () => {
    viewport(true);
    renderDialog();
    const rail = screen.getByRole("list", { name: "Steps" });
    const rows = within(rail).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Who");
    expect(rows[0]).toHaveTextContent("Ehab Badawi");
    expect(rows[1]).toHaveAttribute("aria-current", "step");
    expect(rows[0]).not.toHaveAttribute("aria-current");
  });

  it("marks done rows, including a current one, with a check", () => {
    viewport(true);
    renderDialog();
    const rows = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(rows[0].querySelector("svg")).not.toBeNull();
    expect(rows[1].querySelector("svg")).not.toBeNull();
    expect(rows[2].querySelector("svg")).toBeNull();
    expect(rows[0].querySelector('[data-step-mark="done"]')).not.toBeNull();
    expect(rows[1].querySelector('[data-step-mark="done"]')).not.toBeNull();
    const pending = rows[2].querySelector('[data-step-mark="pending"]');
    expect(pending).not.toBeNull();
    expect(pending).toHaveAttribute("aria-hidden");
    expect(rows[2].querySelector('[data-step-mark="done"]')).toBeNull();
  });

  it("wraps the step list in a scroll region", () => {
    viewport(true);
    renderDialog();
    const region = screen.getByRole("list", { name: "Steps" }).parentElement;
    expect(region).toHaveClass("overflow-y-auto", "min-h-0", "flex-1");
  });

  it("scrolls the current row into view when the step changes", () => {
    viewport(true);
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const props = renderDialog();
    const moved = STEPS.map((step) => ({ ...step, current: step.id === "repeat" }));
    props.view.rerender(<StepDialog {...props} rail={flatRail(moved)} />);
    const rows = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(intoView).toHaveBeenLastCalledWith({ block: "nearest" });
    expect(intoView.mock.contexts.at(-1)).toBe(rows[2]);
  });

  it("renders the rail header and footer slots", () => {
    viewport(true);
    renderDialog({ railHeader: <p>Currently Tue, Aug 18</p>, railFooter: <p>Scheduling will create</p> });
    expect(screen.getByText("Currently Tue, Aug 18")).toBeInTheDocument();
    expect(screen.getByText("Scheduling will create")).toBeInTheDocument();
  });

  it("shows the position and steps with prev and next", () => {
    viewport(true);
    const props = renderDialog();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(props.onPrev.some && props.onPrev.val).toHaveBeenCalled();
    expect(props.onNext.some && props.onNext.val).toHaveBeenCalled();
  });

  it("keeps prev and next, disabled, with no step that way", () => {
    viewport(true);
    renderDialog({ onPrev: None, onNext: None });
    expect(screen.getByRole("button", { name: "Previous step" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });

  it("shows no position, arrows or footer for a single view, even with arrows passed", () => {
    viewport(true);
    renderDialog({ variant: StepDialogVariant.Single, position: { index: 1, total: 1 }, lead: confirm() });
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
    expect(screen.queryByText("1 of 1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Previous step" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next step" })).not.toBeInTheDocument();
  });

  it("lists no steps and ignores Enter in a single view", () => {
    viewport(true);
    const lead = confirm();
    renderDialog({ variant: StepDialogVariant.Single, lead });
    expect(screen.queryByRole("list", { name: "Steps" })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByText("Step body"), { key: "Enter" });
    expect(lead.kind === "confirm" && lead.onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the position and arrows for a one-step flow", () => {
    viewport(true);
    renderDialog({ position: { index: 1, total: 1 }, onPrev: None, onNext: None });
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });

  it("shows no position or arrows for a single view on a phone either", () => {
    viewport(false);
    renderDialog({ variant: StepDialogVariant.Single, position: { index: 1, total: 1 } });
    expect(screen.queryByText(/1 of 1/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Previous step" })).not.toBeInTheDocument();
  });

  it("confirms from the footer", () => {
    viewport(true);
    const lead = confirm();
    renderDialog({ lead });
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    expect(lead.kind === "confirm" && lead.onConfirm).toHaveBeenCalled();
  });

  it("disables the confirm while disabled or pending", () => {
    viewport(true);
    renderDialog({ lead: confirm({ pending: true }) });
    expect(screen.getByRole("button", { name: "Schedule session" })).toBeDisabled();
  });

  it("shows a hint instead of a confirm", () => {
    viewport(true);
    renderDialog({ lead: { kind: "hint", text: "Choose a new time for Ehab, or keep both." } });
    expect(screen.getByText("Choose a new time for Ehab, or keep both.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
  });

  it("closes from the close button and Escape", () => {
    viewport(true);
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("confirms on Enter when the confirm is enabled", () => {
    viewport(true);
    const lead = confirm();
    renderDialog({ lead });
    fireEvent.keyDown(screen.getByText("Step body"), { key: "Enter" });
    expect(lead.kind === "confirm" && lead.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("doesn't confirm on Enter while disabled or typing", () => {
    viewport(true);
    const disabled = confirm({ disabled: true });
    renderDialog({ lead: disabled, children: <input aria-label="Start time" /> });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter" });
    expect(disabled.kind === "confirm" && disabled.onConfirm).not.toHaveBeenCalled();
  });

  it("doesn't confirm on Enter from a text input", () => {
    viewport(true);
    const lead = confirm();
    renderDialog({ lead, children: <input aria-label="Start time" /> });
    fireEvent.keyDown(screen.getByLabelText("Start time"), { key: "Enter" });
    expect(lead.kind === "confirm" && lead.onConfirm).not.toHaveBeenCalled();
  });

  it("stays open when a toast's button is clicked", async () => {
    viewport(true);
    const props = renderDialog();
    const toaster = outsideElement({ "data-sonner-toaster": "" });
    const action = toaster.appendChild(document.createElement("button"));
    await outsideListenerReady();
    fireEvent.pointerDown(action);
    fireEvent.click(action);
    expect(props.onClose).not.toHaveBeenCalled();
    toaster.remove();
  });

  it("closes on a pointerdown outside the dialog and the toaster", async () => {
    viewport(true);
    const props = renderDialog();
    const outside = outsideElement({});
    await outsideListenerReady();
    fireEvent.pointerDown(outside);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    outside.remove();
  });

  it("renders nothing when closed", () => {
    viewport(true);
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("StepDialog below 900px", () => {
  it("is a full-screen step view with the title and position in the top bar", () => {
    viewport(false);
    renderDialog();
    expect(screen.getByRole("dialog", { name: "New session" })).toBeInTheDocument();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "When" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Steps" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-step-mark]")).toBeNull();
  });

  it("goes back with the circle and forward with a Next pill", () => {
    viewport(false);
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(props.onPrev.some && props.onPrev.val).toHaveBeenCalled();
    expect(props.onNext.some && props.onNext.val).toHaveBeenCalled();
  });

  it("keeps the back circle, disabled, on the first step", () => {
    viewport(false);
    renderDialog({ onPrev: None });
    expect(screen.getByRole("button", { name: "Previous step" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("puts the confirm in the footer on the last step", () => {
    viewport(false);
    const lead = confirm();
    renderDialog({ lead, onNext: None });
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    expect(lead.kind === "confirm" && lead.onConfirm).toHaveBeenCalled();
  });

  it("keeps the rail header and footer content in the body", () => {
    viewport(false);
    renderDialog({ railHeader: <p>Currently Tue, Aug 18</p>, railFooter: <p>Scheduling will create</p> });
    expect(screen.getByText("Currently Tue, Aug 18")).toBeInTheDocument();
    expect(screen.getByText("Scheduling will create")).toBeInTheDocument();
  });

  it("closes from the top bar", () => {
    viewport(false);
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(props.onClose).toHaveBeenCalled();
  });
});

const GROUPS: StepRailGroup[] = [
  { id: "s1", person: { userId: "u-ehab", initials: "EB" }, label: "Ehab · 2:30 PM", steps: [
    { id: "prepare:s1", label: "", value: "Review 2 topics", done: true, current: false },
    { id: "action:a1", label: "", value: "Send Ehab the notes from Aug 11", done: false, current: true },
  ]},
  { id: "s2", person: { userId: "u-priya", initials: "PR" }, label: "Priya · 4:30 PM", steps: [
    { id: "prepare:s2", label: "", value: "Add topics", done: false, current: false },
  ]},
];

function renderGrouped(groups: StepRailGroup[] = GROUPS) {
  const onSelect = vi.fn();
  const props = renderDialog({ rail: { kind: StepRailKind.Grouped, groups, onSelect }, position: { index: 2, total: 3 } });
  return Object.assign(props, { onSelect });
}

const rowFor = (value: string) => screen.getByText(value).closest("li");

describe("StepDialog grouped rail", () => {
  it("is a group named Steps, with no flat Steps list", () => {
    viewport(true);
    renderGrouped();
    expect(screen.getByRole("group", { name: "Steps" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Steps" })).not.toBeInTheDocument();
  });

  it("lists each group's steps under its header", () => {
    viewport(true);
    renderGrouped();
    expect(within(screen.getByRole("list", { name: "Ehab · 2:30 PM" })).getAllByRole("listitem")).toHaveLength(2);
    expect(within(screen.getByRole("list", { name: "Priya · 4:30 PM" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("makes only the rows buttons, not the headers", () => {
    viewport(true);
    renderGrouped();
    const buttons = within(screen.getByRole("group", { name: "Steps" })).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Review 2 topics, done",
      "Send Ehab the notes from Aug 11",
      "Add topics",
    ]);
  });

  it("selects a row's step on click", () => {
    viewport(true);
    const props = renderGrouped();
    fireEvent.click(screen.getByRole("button", { name: "Add topics" }));
    expect(props.onSelect).toHaveBeenCalledTimes(1);
    expect(props.onSelect).toHaveBeenCalledWith("prepare:s2");
  });

  it("marks only the current row as the current step", () => {
    viewport(true);
    renderGrouped();
    expect(screen.getByRole("button", { name: "Send Ehab the notes from Aug 11" })).toHaveAttribute("aria-current", "step");
    const group = screen.getByRole("group", { name: "Steps" });
    expect(group.querySelectorAll('button[aria-current="step"]')).toHaveLength(1);
    expect(group.querySelectorAll("li[aria-current]")).toHaveLength(0);
  });

  it("marks done and pending rows", () => {
    viewport(true);
    renderGrouped();
    expect(rowFor("Review 2 topics")?.querySelector('[data-step-mark="done"]')).not.toBeNull();
    expect(rowFor("Send Ehab the notes from Aug 11")?.querySelector('[data-step-mark="pending"]')).not.toBeNull();
    expect(rowFor("Add topics")?.querySelector('[data-step-mark="pending"]')).not.toBeNull();
  });

  it("shows only each row's value", () => {
    viewport(true);
    renderGrouped();
    const rows = within(screen.getByRole("group", { name: "Steps" })).getAllByRole("listitem");
    const visible = rows.map((row) => row.querySelector("button > span:not([data-step-mark]):not(.sr-only)")?.textContent);
    expect(visible).toEqual(GROUPS.flatMap((group) => group.steps.map((step) => step.value)));
    expect(rowFor("Review 2 topics")?.querySelector(".sr-only")).toHaveTextContent(", done");
  });

  it("shows the position the caller supplies", () => {
    viewport(true);
    renderGrouped();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
  });

  it("scrolls the current row into view across groups", () => {
    viewport(true);
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const props = renderGrouped();
    const moved = GROUPS.map((group) => ({
      ...group,
      steps: group.steps.map((step) => ({ ...step, current: step.id === "prepare:s2" })),
    }));
    props.view.rerender(<StepDialog {...props} rail={{ kind: StepRailKind.Grouped, groups: moved, onSelect: props.onSelect }} />);
    expect(intoView).toHaveBeenLastCalledWith({ block: "nearest" });
    expect(intoView.mock.contexts.at(-1)).toBe(rowFor("Add topics"));
  });

  it("shows no rail on a phone", () => {
    viewport(false);
    renderGrouped();
    expect(screen.queryByRole("group", { name: "Steps" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Ehab · 2:30 PM" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-step-mark]")).toBeNull();
  });
});

describe("StepDialog flat rail", () => {
  it("lists the steps with no selectable rows", () => {
    viewport(true);
    renderDialog({ rail: flatRail(STEPS) });
    const list = screen.getByRole("list", { name: "Steps" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders unindented selectable rows when given onSelect", () => {
    viewport(true);
    const onSelect = vi.fn();
    renderDialog({ rail: flatRail(STEPS, onSelect) });
    const list = screen.getByRole("list", { name: "Steps" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Ehab Badawi, done",
      "Tuesday, August 18, 2:30 PM, done",
      "Doesn't repeat",
    ]);
    expect(buttons[1]).toHaveAttribute("aria-current", "step");
    expect(list.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    within(list)
      .getAllByRole("listitem")
      .forEach((row) => expect(row).not.toHaveClass("ml-7"));
    fireEvent.click(screen.getByRole("button", { name: "Doesn't repeat" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("repeat");
  });
});

describe("StepDialog rail notice", () => {
  const noticeIn = (row: Element | null) => row?.querySelector("[data-step-notice]");
  const noticeText = (row: Element | null) =>
    Array.from(row?.querySelectorAll(".sr-only") ?? []).map((node) => node.textContent);

  it("marks a grouped row with a hidden dot and a read notice, leaving others bare", () => {
    viewport(true);
    const [first, second] = GROUPS;
    renderGrouped([
      { ...first, steps: [first.steps[0], { ...first.steps[1], notice: "changed" }] },
      second,
    ]);
    const marked = rowFor("Send Ehab the notes from Aug 11");
    expect(noticeIn(marked)).toHaveAttribute("aria-hidden");
    expect(noticeText(marked)).toContain(", changed");
    expect(screen.getByText("Send Ehab the notes from Aug 11")).toHaveClass("truncate", "min-w-0", "flex-1");
    expect(noticeIn(rowFor("Add topics"))).toBeNull();
    expect(noticeText(rowFor("Add topics"))).not.toContain(", changed");
  });

  it("marks a flat row the same way", () => {
    viewport(true);
    renderDialog({ rail: flatRail([{ ...STEPS[0], notice: "changed" }, STEPS[1]]) });
    const marked = rowFor("Ehab Badawi");
    expect(noticeIn(marked)).toHaveAttribute("aria-hidden");
    expect(noticeText(marked)).toContain(", changed");
    expect(screen.getByText("Ehab Badawi").parentElement).toHaveClass("min-w-0", "flex-1");
    expect(noticeIn(rowFor("Tuesday, August 18, 2:30 PM"))).toBeNull();
    expect(noticeText(rowFor("Tuesday, August 18, 2:30 PM"))).not.toContain(", changed");
  });
});

describe("StepDialog rail type sizes", () => {
  it("sets grouped headers larger than their rows, leaving flat rows as they were", () => {
    viewport(true);
    const props = renderGrouped();
    expect(screen.getByText("Ehab · 2:30 PM").parentElement).toHaveClass("text-item", "font-semibold");
    expect(screen.getByText("Add topics")).toHaveClass("text-label");
    props.view.rerender(<StepDialog {...props} rail={flatRail(STEPS)} />);
    expect(screen.getByText("Ehab Badawi")).toHaveClass("text-item");
  });
});

describe("StepDialog phone stepper footer", () => {
  const footerOf = () => {
    const footer = screen.getByRole("button", { name: "Previous step" }).parentElement as HTMLElement;
    expect(within(footer).getByRole("button", { name: "Next step" })).toBeInTheDocument();
    return footer;
  };

  it("puts the confirm between the back and next arrows, with no Next pill", () => {
    viewport(false);
    renderDialog({ mobileFooter: MobileFooterLayout.Stepper, lead: confirm({ label: "Mark reviewed" }) });
    const names = within(footerOf()).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(names).toEqual(["Previous step", "Mark reviewed", "Next step"]);
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
  });

  it("steps forward and confirms from the footer", () => {
    viewport(false);
    const lead = confirm({ label: "Mark reviewed" });
    const props = renderDialog({ mobileFooter: MobileFooterLayout.Stepper, lead });
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
    expect(props.onNext.some && props.onNext.val).toHaveBeenCalledTimes(1);
    expect(lead.kind === "confirm" && lead.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("disables next on the last step and shows a hint between the arrows", () => {
    viewport(false);
    renderDialog({ mobileFooter: MobileFooterLayout.Stepper, onNext: None, lead: { kind: "hint", text: "Nothing to do here." } });
    const footer = footerOf();
    expect(within(footer).getByRole("button", { name: "Next step" })).toBeDisabled();
    const children = Array.from(footer.children);
    const hint = within(footer).getByText("Nothing to do here.");
    expect(children.indexOf(hint)).toBe(1);
    expect(children).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
  });
});

describe("StepDialog Close order", () => {
  it("puts Close last in the tab order with closeLast", () => {
    viewport(true);
    renderDialog({ closeLast: true });
    const buttons = within(screen.getByRole("dialog")).getAllByRole("button");
    expect(buttons.at(-1)).toHaveAccessibleName("Close");
    const close = buttons.length - 1;
    expect(buttons.findIndex((b) => b.getAttribute("aria-label") === "Previous step")).toBeLessThan(close);
    expect(buttons.findIndex((b) => b.getAttribute("aria-label") === "Next step")).toBeLessThan(close);
  });

  it("puts Close before the step heading by default", () => {
    viewport(true);
    renderDialog();
    const close = screen.getByRole("button", { name: "Close" });
    const heading = screen.getByRole("heading", { name: "When" });
    expect(close.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe.each([true, false])("StepDialog focus key (desktop: %s)", (desktop) => {
  const base = { mobileFooter: MobileFooterLayout.Stepper };

  it("doesn't focus the heading on open", () => {
    viewport(desktop);
    renderDialog({ ...base, focusKey: "a", stepTitle: "Step A" });
    expect(document.activeElement).not.toBe(screen.getByRole("heading", { name: "Step A" }));
  });

  it("focuses the heading when the key changes", () => {
    viewport(desktop);
    const props = renderDialog({ ...base, focusKey: "a", stepTitle: "Step A" });
    props.view.rerender(<StepDialog {...props} focusKey="b" stepTitle="Step B" />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Step B" }));
  });

  it("keeps focus when only the title changes", () => {
    viewport(desktop);
    const props = renderDialog({ ...base, focusKey: "b", stepTitle: "Step B" });
    const next = screen.getByRole("button", { name: "Next step" });
    next.focus();
    props.view.rerender(<StepDialog {...props} focusKey="b" stepTitle="Step B (3 topics)" />);
    expect(document.activeElement).toBe(next);
  });

  it("leaves the heading unfocusable with no key", () => {
    viewport(desktop);
    const props = renderDialog({ ...base, stepTitle: "Step A" });
    props.view.rerender(<StepDialog {...props} stepTitle="Step B" />);
    const heading = screen.getByRole("heading", { name: "Step B" });
    expect(heading).not.toHaveAttribute("tabindex");
    expect(document.activeElement).not.toBe(heading);
  });
});

describe("StepDialog title clamp", () => {
  it("clamps the heading to three lines only when asked", () => {
    viewport(true);
    const props = renderDialog({ titleClamp: true });
    expect(screen.getByRole("heading", { name: "When" })).toHaveClass("line-clamp-3");
    props.view.rerender(<StepDialog {...props} titleClamp={false} />);
    expect(screen.getByRole("heading", { name: "When" })).not.toHaveClass("line-clamp-3");
  });
});

describe.each([true, false])("StepDialog subline adornment (desktop: %s)", (desktop) => {
  it("sits in the subline's row", () => {
    viewport(desktop);
    renderDialog({ stepSubline: "Due Friday.", sublineAdornment: <span>Changed</span> });
    const row = screen.getByText("Due Friday.").parentElement;
    expect(row).toContainElement(screen.getByText("Changed"));
    expect(row).toHaveClass("flex", "items-center");
  });

  it("adds nothing when omitted", () => {
    viewport(desktop);
    renderDialog({ stepSubline: "Due Friday." });
    const subline = screen.getByText("Due Friday.");
    expect(subline).toHaveClass("mt-2");
    expect(subline.parentElement?.children).toHaveLength(2);
  });

  it("shows the adornment below the heading without a subline", () => {
    viewport(desktop);
    renderDialog({ sublineAdornment: <span>Changed</span> });
    const row = screen.getByText("Changed").parentElement;
    expect(row).toHaveClass("mt-2", "flex", "items-center");
    expect(row?.children).toHaveLength(1);
    expect(row?.previousElementSibling).toBe(screen.getByRole("heading", { name: "When" }));
  });
});

describe("StepDialog grouped rail fixes", () => {
  it("gives the rows a focus ring", () => {
    viewport(true);
    renderGrouped();
    expect(screen.getByRole("button", { name: "Send Ehab the notes from Aug 11" })).toHaveClass(
      "focus-visible:ring-2",
      "focus-visible:ring-ring"
    );
  });

  it("hides each header's avatar from screen readers", () => {
    viewport(true);
    renderGrouped();
    for (const label of ["Ehab · 2:30 PM", "Priya · 4:30 PM"]) {
      const list = screen.getByRole("list", { name: label });
      const header = list.previousElementSibling as HTMLElement;
      expect(within(header).getByText(label)).toBeInTheDocument();
      const avatar = header.firstElementChild?.firstElementChild as HTMLElement;
      expect(avatar).not.toBeNull();
      const hidden = avatar.closest("[aria-hidden]");
      expect(hidden).not.toBeNull();
      expect(header.contains(hidden)).toBe(true);
      expect(hidden).not.toBe(header);
    }
  });
});

describe("StepDialog review fixes", () => {
  it("doesn't confirm on Enter from the focused step heading", () => {
    viewport(true);
    const lead = confirm();
    const props = renderDialog({ lead, focusKey: "a", stepTitle: "Step A" });
    props.view.rerender(<StepDialog {...props} focusKey="b" stepTitle="Step B" />);
    const heading = screen.getByRole("heading", { name: "Step B" });
    expect(document.activeElement).toBe(heading);
    fireEvent.keyDown(heading, { key: "Enter" });
    expect(lead.kind === "confirm" && lead.onConfirm).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter" });
    expect(lead.kind === "confirm" && lead.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("leaves focus on a field the new step focused", () => {
    viewport(true);
    const props = renderDialog({ focusKey: "a", stepTitle: "Step A" });
    props.view.rerender(
      <StepDialog {...props} focusKey="b" stepTitle="Step B">
        <input autoFocus aria-label="Search" />
      </StepDialog>
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Search" }));
  });

  it("shows the header of a group with no steps", () => {
    viewport(true);
    renderGrouped([{ id: "s1", person: { userId: "u-ehab", initials: "EB" }, label: "Ehab · 2:30 PM", steps: [] }]);
    expect(screen.getByText("Ehab · 2:30 PM")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Ehab · 2:30 PM" })).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("scrolls to the first current row when several are current", () => {
    viewport(true);
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const props = renderGrouped();
    const moved = GROUPS.map((group) => ({
      ...group,
      steps: group.steps.map((step) => ({ ...step, current: step.id !== "action:a1" })),
    }));
    props.view.rerender(<StepDialog {...props} rail={{ kind: StepRailKind.Grouped, groups: moved, onSelect: props.onSelect }} />);
    expect(intoView.mock.contexts.at(-1)).toBe(rowFor("Review 2 topics"));
  });
});

describe("StepDialog second review fixes", () => {
  it("brings a group's header into view with its first row", () => {
    viewport(true);
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const props = renderGrouped();
    const moved = GROUPS.map((group) => ({
      ...group,
      steps: group.steps.map((step) => ({ ...step, current: step.id === "prepare:s2" })),
    }));
    props.view.rerender(<StepDialog {...props} rail={{ kind: StepRailKind.Grouped, groups: moved, onSelect: props.onSelect }} />);
    const row = rowFor("Add topics");
    expect(intoView.mock.contexts.at(-1)).toBe(row);
    expect(row).toHaveClass("first:scroll-mt-9");
    expect(row?.parentElement?.firstElementChild).toBe(row);
  });

  it("leaves focus in a portaled layer when the key changes", () => {
    viewport(true);
    const props = renderDialog({ focusKey: "a", stepTitle: "Step A" });
    const portaled = document.createElement("button");
    // A nested Radix layer pauses the dialog's focus trap; keeping focusin from the document stands in for that.
    portaled.addEventListener("focusin", (event) => event.stopPropagation());
    document.body.appendChild(portaled);
    portaled.focus();
    expect(document.activeElement).toBe(portaled);
    props.view.rerender(<StepDialog {...props} focusKey="b" stepTitle="Step B" />);
    expect(document.activeElement).toBe(portaled);
    portaled.remove();
  });
});

function FocusHost({ unmountOnClose }: { unmountOnClose: boolean }) {
  const [open, setOpen] = useState(false);
  const dialog = (
    <StepDialog
      open={open}
      onClose={() => setOpen(false)}
      title="New session"
      rail={flatRail(STEPS)}
      stepTitle="When"
      position={{ index: 2, total: 3 }}
      lead={{ kind: "none" }}
      onPrev={None}
      onNext={None}
      height={StepDialogHeight.Tall}
      variant={StepDialogVariant.Steps}
    >
      <p>Step body</p>
    </StepDialog>
  );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {unmountOnClose ? open && dialog : dialog}
    </>
  );
}

async function openThenEscape(unmountOnClose: boolean): Promise<HTMLElement> {
  render(<FocusHost unmountOnClose={unmountOnClose} />);
  const opener = screen.getByRole("button", { name: "Open" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog");
  expect(document.activeElement).toBe(dialog);
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  return opener;
}

describe("StepDialog return focus", () => {
  it("returns focus to the opener on close", async () => {
    viewport(true);
    const opener = await openThenEscape(false);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("returns focus to the opener when the host unmounts the dialog on close", async () => {
    viewport(true);
    const opener = await openThenEscape(true);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("leaves focus alone when the opener is gone", async () => {
    viewport(true);
    const opener = outsideElement({ tabindex: "0" });
    opener.focus();
    const props = renderDialog();
    opener.remove();
    props.view.rerender(<StepDialog {...props} open={false} />);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).not.toBe(opener);
  });
});

describe("StepDialog empty lead", () => {
  it("shows only the position and arrows in the desktop footer", () => {
    viewport(true);
    renderDialog({ lead: { kind: "none" } });
    const footer = screen.getByText("2 of 3").parentElement as HTMLElement;
    const names = within(footer).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Previous step", "Next step"]);
    expect(footer.children).toHaveLength(4);
    expect(footer.firstElementChild).toHaveClass("flex-1");
    expect(footer.firstElementChild).toBeEmptyDOMElement();
  });

  it("leaves only the arrows in the phone stepper footer", () => {
    viewport(false);
    renderDialog({ mobileFooter: MobileFooterLayout.Stepper, lead: { kind: "none" } });
    const footer = screen.getByRole("button", { name: "Previous step" }).parentElement as HTMLElement;
    const names = within(footer).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Previous step", "Next step"]);
    expect(footer.children[1]).toBeEmptyDOMElement();
  });
});

describe("StepDialog title mark", () => {
  const titleMark = (done: boolean) => ({ done, doneLabel: "Done", notDoneLabel: "Not done" });

  const titleRow = () => screen.getByRole("heading", { name: "When" }).parentElement as HTMLElement;

  it("puts an empty circle before the phone title, labeled not done", () => {
    viewport(false);
    renderDialog({ titleMark: titleMark(false) });
    const row = titleRow();
    const mark = row.firstElementChild as HTMLElement;
    expect(mark).toHaveAttribute("data-step-mark", "pending");
    expect(mark).toHaveClass("h-5", "w-5");
    expect(row.lastElementChild).toBe(screen.getByRole("heading", { name: "When" }));
    expect(screen.getByRole("heading", { name: "When" })).toHaveAccessibleDescription("Not done");
  });

  it("puts the check disc before the phone title once done, labeled done", () => {
    viewport(false);
    renderDialog({ titleMark: titleMark(true) });
    const row = titleRow();
    const mark = row.firstElementChild as HTMLElement;
    expect(mark).toHaveAttribute("data-step-mark", "done");
    expect(mark.firstElementChild).toHaveClass("h-5", "w-5", "bg-positive-solid");
    expect(row.lastElementChild).toBe(screen.getByRole("heading", { name: "When" }));
    expect(screen.getByRole("heading", { name: "When" })).toHaveAccessibleDescription("Done");
  });

  it("is absent on desktop, where the rail shows the mark", () => {
    viewport(true);
    renderDialog({ titleMark: titleMark(true) });
    const heading = screen.getByRole("heading", { name: "When" });
    expect(heading.previousElementSibling).toBeNull();
    expect(heading).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
  });

  it.each([true, false])("leaves the title alone without the opt-in (desktop %s)", (desktop) => {
    viewport(desktop);
    renderDialog();
    const heading = screen.getByRole("heading", { name: "When" });
    expect(heading.previousElementSibling).toBeNull();
    expect(heading).not.toHaveAttribute("aria-describedby");
    expect(heading).not.toHaveClass("min-w-0");
  });
});

describe("StepDialog with no steps yet", () => {
  it.each([true, false])("shows no position while total is 0 (desktop: %s)", (desktop) => {
    viewport(desktop);
    renderDialog({ position: { index: 0, total: 0 } });
    expect(screen.queryByText(/\bof 0\b/)).not.toBeInTheDocument();
  });
});

describe("StepDialog as a phone sheet", () => {
  const part = (id: string, text: string): SummaryPart => ({
    id,
    label: id,
    text,
    chosen: true,
    current: false,
    onEdit: Some(vi.fn()),
  });
  const sheetSummary = [[part("Who", "Sara Lin")]];

  /** A phone whose height can cross 600px. */
  function phone(roomy: boolean) {
    const listeners = new Set<() => void>();
    const state = { roomy };
    vi.stubGlobal("matchMedia", (query: string) => ({
      get matches() {
        return query === "(min-height: 600px)" && state.roomy;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    return (next: boolean) => {
      state.roomy = next;
      act(() => listeners.forEach((listener) => listener()));
    };
  }

  it("keeps focus on the summary when a rotation changes what scrolls", () => {
    const rotate = phone(true);
    renderDialog({ sheetSummary });
    const who = screen.getByRole("button", { name: "Who: Sara Lin" });
    who.focus();
    for (const roomy of [false, true]) {
      rotate(roomy);
      expect(who).toHaveFocus();
    }
  });

  it("opens the next step at its top, not where the last one was scrolled", () => {
    phone(true);
    const { view, ...props } = renderDialog({ sheetSummary, children: <p>First step</p> });
    const body = screen.getByText("First step").parentElement!.parentElement!;
    body.scrollTop = 120;
    fireEvent.scroll(body);
    view.rerender(<StepDialog {...props} stepTitle="Another step" />);
    expect(body.scrollTop).toBe(0);
  });

  it("says what confirming will do on the last step only", () => {
    phone(true);
    const railFooter = <p>Scheduling will create</p>;
    const { view, ...props } = renderDialog({ sheetSummary, railFooter });
    expect(screen.queryByText("Scheduling will create")).not.toBeInTheDocument();
    view.rerender(<StepDialog {...props} onNext={None} />);
    expect(screen.getByText("Scheduling will create")).toBeInTheDocument();
  });
});
