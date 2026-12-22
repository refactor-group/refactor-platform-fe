import { type ComponentProps, useRef, useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MoveRequestReviewDialog } from "@/components/ui/coaching-sessions/move-request-review-dialog";
import { MoveRequestAnswer } from "@/lib/move-request";
import { None, Some } from "@/types/option";
import { at, busy, NOW } from "../../../lib/scheduling/fixtures";

type Props = ComponentProps<typeof MoveRequestReviewDialog>;

const PRIYA = busy("s-priya", "Priya Raman", "2026-08-20T15:30", "2026-08-20T16:20");

function props(overrides: Partial<Props> = {}) {
  return {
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
}

function renderDialog(overrides: Partial<Props> = {}) {
  const all = props(overrides);
  render(<MoveRequestReviewDialog {...all} />);
  return all;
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

  it("has no title line for an untitled session", () => {
    renderDialog({ sessionTitle: None });
    const heading = screen.getByRole("heading", { name: "James asked for a new time" });
    expect(heading.nextElementSibling).toBeNull();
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

  it("doesn't count the session being moved as busy", () => {
    renderDialog({
      requested: at("2026-08-19T14:30"),
      busy: [busy("s-moving", "James Hodapp", "2026-08-19T14:00", "2026-08-19T15:00")],
    });
    expect(line()).toBe("Nothing else is booked at this time.");
  });

  it("names the first of several overlapping sessions", () => {
    const earlier = busy("s-ehab", "Ehab Badawi", "2026-08-20T14:30", "2026-08-20T15:20");
    renderDialog({ busy: [PRIYA, earlier] });
    expect(line()).toBe("Overlaps with Ehab, 2:30–3:20 PM");
  });

  it("says what moving does, except once the time has passed", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const consequence = "Moves this session only and sends the new invite.";
    const { rerender } = render(<MoveRequestReviewDialog {...props()} />);
    expect(screen.getByText(consequence)).toBeInTheDocument();
    rerender(<MoveRequestReviewDialog {...props({ requested: NOW })} />);
    expect(screen.queryByText(consequence)).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
    rerender(<MoveRequestReviewDialog {...props({ open: false })} />);
    rerender(<MoveRequestReviewDialog {...props({ requested: NOW })} />);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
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

  it("has no box without a note", () => {
    renderDialog();
    expect(screen.queryByRole("blockquote")).not.toBeInTheDocument();
  });

  it.each([
    ["Move to Thu 3:00 PM", "onMove"],
    ["Pick another time…", "onPickAnother"],
    ["Decline", "onDecline"],
    ["Close", "onClose"],
  ] as const)("%s calls only its own callback, once", async (name, called) => {
    const all = renderDialog();
    await userEvent.click(button(name));
    for (const callback of ["onMove", "onPickAnother", "onDecline", "onClose"] as const) {
      expect(all[callback]).toHaveBeenCalledTimes(callback === called ? 1 : 0);
    }
  });

  it.each([
    [MoveRequestAnswer.Move, "Move to Thu 3:00 PM"],
    [MoveRequestAnswer.Decline, "Decline"],
  ])("while sending %s, holds every action and stays open", async (answer, pressed) => {
    const { onClose } = renderDialog({ sending: Some(answer) });
    for (const name of ["Move to Thu 3:00 PM", "Pick another time…", "Decline"]) {
      expect(button(name)).toBeDisabled();
      expect(button(name).querySelectorAll("svg")).toHaveLength(name === pressed ? 1 : 0);
    }
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can't move to a time that has passed", () => {
    renderDialog({ requested: NOW, busy: [PRIYA], availability: { kind: "loading" } });
    expect(line()).toBe("This time has passed.");
    expect(screen.queryByRole("button", { name: /^Move to/ })).not.toBeInTheDocument();
    expect(button("Pick another time…")).toBeEnabled();
    expect(button("Decline")).toBeEnabled();
  });

  it("opens with focus on the dialog, not on Move, and returns it to the opener", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      const opener = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={opener} onClick={() => setOpen(true)}>
            Review
          </button>
          <MoveRequestReviewDialog
            {...props()}
            open={open}
            onClose={() => setOpen(false)}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          />
        </>
      );
    }
    render(<Harness />);
    await userEvent.click(button("Review"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(button("Review")).toHaveFocus());
  });
});
