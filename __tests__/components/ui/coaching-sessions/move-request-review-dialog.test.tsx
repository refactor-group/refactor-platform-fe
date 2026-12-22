import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MoveRequestReviewDialog } from "@/components/ui/coaching-sessions/move-request-review-dialog";
import { MoveRequestAction } from "@/lib/move-request";
import { None, Some } from "@/types/option";
import { at, busy, NOW } from "../../../lib/scheduling/fixtures";

type Props = ComponentProps<typeof MoveRequestReviewDialog>;

const PRIYA = busy("s-priya", "Priya Raman", "2026-08-20T15:30", "2026-08-20T16:20");

function renderDialog(overrides: Partial<Props> = {}) {
  const props = {
    open: true,
    requesterFirstName: "James",
    sessionTitle: Some("Finding a rhythm"),
    sessionId: "s-moving",
    current: at("2026-08-19T14:00").toUTC(),
    requested: at("2026-08-20T15:00").toUTC(),
    minutes: 60,
    now: NOW,
    zone: "America/Chicago",
    busy: [],
    availability: { kind: "loaded" },
    note: None,
    sending: None,
    onMove: vi.fn(),
    onPickAnother: vi.fn(),
    onDecline: vi.fn(),
    onClose: vi.fn(),
    onCloseAutoFocus: vi.fn(),
    ...overrides,
  } satisfies Props;
  const { rerender } = render(<MoveRequestReviewDialog {...props} />);
  const update = (changed: Partial<Props>) => rerender(<MoveRequestReviewDialog {...props} {...changed} />);
  return { ...props, update };
}

const card = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement;
const button = (name: string) => screen.getByRole("button", { name });
const line = () => screen.getByRole("status").textContent;

describe("MoveRequestReviewDialog", () => {
  it("shows who asked, the session's title and both times at the session's length", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "James asked for a new time" })).toHaveAccessibleDescription(
      "Moves this session only and sends the new invite."
    );
    expect(screen.getByText("Finding a rhythm")).toBeInTheDocument();
    expect(card("Current")).toHaveTextContent("CurrentWed, Aug 192:00 to 3:00 PM");
    expect(card("Requested")).toHaveTextContent("RequestedThu, Aug 203:00 to 4:00 PM");
  });

  it("has no title line or note without them", () => {
    renderDialog({ sessionTitle: None });
    const heading = screen.getByRole("heading", { name: "James asked for a new time" });
    expect(heading.nextElementSibling).toBeNull();
    expect(screen.queryByRole("blockquote")).not.toBeInTheDocument();
  });

  it("keeps both meridiems for a session that crosses midnight", () => {
    renderDialog({ requested: at("2026-08-20T23:30") });
    expect(card("Requested")).toHaveTextContent("Thu, Aug 2011:30 PM to 12:30 AM");
  });

  it("reads the times in the display zone", () => {
    renderDialog({ zone: "Asia/Tokyo", busy: [PRIYA] });
    expect(card("Requested")).toHaveTextContent("Fri, Aug 215:00 to 6:00 AM");
    expect(line()).toBe("Overlaps with Priya, 5:30–6:20 AM");
    expect(button("Move to Fri 5:00 AM")).toBeInTheDocument();
  });

  it.each<[string, Partial<Props>, string]>([
    ["free", {}, "Nothing else is booked at this time."],
    ["busy", { busy: [PRIYA] }, "Overlaps with Priya, 3:30–4:20 PM"],
    ["loading", { availability: { kind: "loading" } }, "Checking your calendar…"],
    ["failed", { availability: { kind: "error" } }, "Couldn't check your calendar."],
  ])("when the calendar is %s says so, and still allows the move", (_, overrides, text) => {
    renderDialog(overrides);
    expect(line()).toBe(text);
    expect(button("Move to Thu 3:00 PM")).toBeEnabled();
  });

  it("names the first of several overlapping sessions", () => {
    const earlier = busy("s-ehab", "Ehab Badawi", "2026-08-20T14:30", "2026-08-20T15:20");
    renderDialog({ busy: [PRIYA, earlier] });
    expect(line()).toBe("Overlaps with Ehab, 2:30–3:20 PM");
  });

  it("shows the note as plain text", () => {
    const note = "<b>Dentist</b> at two\nhttps://example.com/x";
    renderDialog({ note: Some(note) });
    const box = screen.getByRole("blockquote");
    expect(box.textContent).toBe(note);
    expect(box).toHaveClass("whitespace-pre-wrap");
    expect(box.children).toHaveLength(0);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  const ANSWERS = ["Move to Thu 3:00 PM", "Pick another time…", "Decline"];
  const DECLINING = ["Decline request", "Back"];

  it("asks for a message in place of the answers, keeping both times", async () => {
    renderDialog({ note: Some("Dentist") });
    await userEvent.click(button("Decline"));
    expect(card("Current")).toBeInTheDocument();
    expect(card("Requested")).toBeInTheDocument();
    expect(screen.getByLabelText("Message to James (optional)")).toHaveAttribute("maxlength", "200");
    const gone = [screen.queryByRole("status"), screen.queryByRole("blockquote"), screen.queryByText(/^Moves this/)];
    expect(gone).toEqual([null, null, null]);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([...DECLINING, "Close"]);
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
  });

  it.each([
    [MoveRequestAction.Accept, ANSWERS],
    [MoveRequestAction.Decline, DECLINING],
  ])("while sending %s, holds every action and stays open", async (answer, names) => {
    const { onClose, update } = renderDialog();
    if (answer === MoveRequestAction.Decline) await userEvent.click(button("Decline"));
    update({ sending: Some(answer) });
    for (const name of names) {
      expect(button(name)).toBeDisabled();
      expect(button(name).querySelectorAll("svg")).toHaveLength(name === names[0] ? 1 : 0);
    }
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can't move to a time that has passed", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderDialog({ requested: NOW, busy: [PRIYA], availability: { kind: "loading" } });
    expect(line()).toBe("This time has passed.");
    expect(screen.queryByRole("button", { name: /^Move to/ })).not.toBeInTheDocument();
    expect(button("Pick another time…")).toBeEnabled();
    expect(button("Decline")).toBeEnabled();
    expect(screen.queryByText(/Moves this session only/)).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
    // Radix warns about a missing description.
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
