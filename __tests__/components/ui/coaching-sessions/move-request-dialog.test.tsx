import { type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { MoveRequestDialog } from "@/components/ui/coaching-sessions/move-request-dialog";
import { None, Some } from "@/types/option";

const ZONE = "America/Chicago";
const h = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => ZONE,
  useProfileTimezone: () => ZONE,
}));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(h.desktop) }));

const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
/** 2:30 to 3:20 PM on Friday, stored in UTC as the backend would send it. */
const BUSY = { start: at("2026-08-21T14:30").toUTC(), end: at("2026-08-21T15:20").toUTC() };

type Props = ComponentProps<typeof MoveRequestDialog>;

function renderDialog(overrides: Partial<Props> = {}) {
  const onSend = vi.fn<Props["onSend"]>();
  const onClose = vi.fn();
  const onMonthChange = vi.fn<Props["onMonthChange"]>();
  const onDayChange = vi.fn<Props["onDayChange"]>();
  render(
    <MoveRequestDialog
      start={at("2026-08-20T14:00").toUTC()}
      minutes={60}
      coachFirstName="Jim"
      busy={[BUSY]}
      availability={{ kind: "loaded" }}
      coveredTo={Some(at("2026-10-01"))}
      hours={{ start: 9 * 60, end: 17 * 60 }}
      existing={None}
      submitting={false}
      onMonthChange={onMonthChange}
      onDayChange={onDayChange}
      onSend={onSend}
      onClose={onClose}
      onCloseAutoFocus={vi.fn()}
      {...overrides}
    />
  );
  return { onSend, onClose, onMonthChange, onDayChange };
}

const pickDay = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) }));
const pickTime = (value: string) => fireEvent.change(screen.getByLabelText("Start time"), { target: { value } });
const typeNote = (value: string) => fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value } });
const sendButton = () => screen.queryByRole("button", { name: "Send request" });

beforeEach(() => {
  h.desktop = true;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(at("2026-08-17T10:00").toJSDate());
});
afterEach(() => vi.useRealTimers());

describe("MoveRequestDialog", () => {
  it("shows the current time and no length field", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "Request a new time" })).toBeInTheDocument();
    expect(screen.getByText("Now Thu, Aug 20 at 2:00 PM, 60 minutes")).toBeInTheDocument();
    expect(screen.queryByText(/duration|length/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/duration|length|minutes/i)).not.toBeInTheDocument();
  });

  it.each([true, false])("sends the picked start and the trimmed note (desktop: %s)", (desktop) => {
    h.desktop = desktop;
    const { onSend } = renderDialog();
    expect(screen.getByText("Pick a date and time.")).toBeInTheDocument();
    pickDay("Friday, August 21");
    expect(sendButton()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "10:00 AM" }));
    typeNote("  Dentist at two  ");
    fireEvent.click(sendButton()!);
    expect(onSend).toHaveBeenCalledTimes(1);
    const [{ start, note }] = onSend.mock.calls[0];
    expect(start.toMillis()).toBe(at("2026-08-21T10:00").toMillis());
    expect(note).toEqual(Some("Dentist at two"));
  });

  it("sends an empty note as None", () => {
    const { onSend } = renderDialog();
    pickDay("Friday, August 21");
    pickTime("10:00");
    typeNote("   ");
    fireEvent.click(sendButton()!);
    expect(onSend.mock.calls[0][0].note).toEqual(None);
  });

  it("limits the note to 500 characters", () => {
    renderDialog();
    expect(screen.getByLabelText("Note (optional)")).toHaveAttribute("maxlength", "500");
  });

  it("prefills the request being changed", () => {
    const { onSend } = renderDialog({
      existing: Some({ start: at("2026-09-01T15:00").toUTC(), note: Some("Later is better") }),
    });
    expect(screen.getByRole("button", { name: "Tuesday, September 1" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("15:00");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Later is better");
    fireEvent.click(sendButton()!);
    expect(onSend.mock.calls[0][0].start.toMillis()).toBe(at("2026-09-01T15:00").toMillis());
  });

  it("says the coach is busy, and still sends", () => {
    const { onSend } = renderDialog();
    pickDay("Friday, August 21");
    expect(screen.queryByText("Jim is busy then.")).not.toBeInTheDocument();
    pickTime("14:30");
    expect(screen.getByText("Jim is busy then.")).toBeInTheDocument();
    fireEvent.click(sendButton()!);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("can't send the current time or a past one", () => {
    renderDialog();
    pickDay("Thursday, August 20");
    pickTime("14:00");
    expect(screen.getByText("That's the current time. Pick a new one.")).toBeInTheDocument();
    expect(sendButton()).not.toBeInTheDocument();
    pickDay("Monday, August 17");
    pickTime("09:00");
    expect(screen.getByText("That time has passed. Pick a later one.")).toBeInTheDocument();
    expect(sendButton()).not.toBeInTheDocument();
  });

  it("never offers the current time or a busy one", () => {
    renderDialog();
    pickDay("Thursday, August 20");
    expect(screen.queryByRole("button", { name: "2:00 PM" })).not.toBeInTheDocument();
    pickDay("Friday, August 21");
    expect(screen.queryByRole("button", { name: "2:00 PM" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
  });

  it("names nobody on a busy block, in the list, the day's label or its tooltip", () => {
    renderDialog();
    pickDay("Friday, August 21");
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent(/^Busy2:30 PM–3:20 PM$/);
    const day = screen.getByRole("button", { name: "Friday, August 21, 1 busy time" });
    fireEvent.mouseEnter(day);
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Busy2:30 PM–3:20 PM");
    expect(document.body.textContent).not.toMatch(/session with|someone|undefined|null/i);
  });

  it("lists a session that runs past midnight on both days, and marks both", () => {
    renderDialog({ busy: [{ start: at("2026-08-20T23:30").toUTC(), end: at("2026-08-21T00:30").toUTC() }] });
    for (const day of ["Thursday, August 20", "Friday, August 21"]) {
      expect(screen.getByRole("button", { name: `${day}, 1 busy time` })).toBeInTheDocument();
      pickDay(day);
      expect(screen.getByRole("listitem")).toHaveTextContent(/^Busy11:30 PM–12:30 AM$/);
    }
    pickTime("00:00");
    expect(screen.getByText("Jim is busy then.")).toBeInTheDocument();
  });

  it("doesn't mark a day it doesn't know, even when a session runs into it", () => {
    renderDialog({
      busy: [{ start: at("2026-08-21T23:30").toUTC(), end: at("2026-08-22T00:30").toUTC() }],
      coveredTo: Some(at("2026-08-22T12:00")),
    });
    expect(screen.getByRole("button", { name: "Friday, August 21, 1 busy time" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saturday, August 22" })).toBeInTheDocument();
  });

  it("describes the day as the coach's calendar", () => {
    renderDialog();
    pickDay("Friday, August 21");
    expect(screen.getByText("Jim's busy times on Friday, August 21")).toBeInTheDocument();
    pickDay("Wednesday, August 19");
    expect(screen.getByText("Nothing booked for Jim on Wednesday, August 19.")).toBeInTheDocument();
    expect(screen.queryByText(/Already on|Nothing else on/)).not.toBeInTheDocument();
  });

  it.each([
    ["loading", "Checking Jim's calendar…"],
    ["error", "Couldn't check Jim's calendar."],
  ] as const)("suggests nothing while the calendar is %s, but takes an exact time", (kind, line) => {
    renderDialog({ busy: [], availability: { kind } });
    pickDay("Friday, August 21");
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing booked/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "10:00 AM" })).not.toBeInTheDocument();
    pickTime("10:00");
    expect(sendButton()).toBeEnabled();
  });

  it.each([
    ["after the covered window", "2026-08-22T00:00", "Monday, August 24"],
    ["only partly inside it", "2026-08-21T12:00", "Friday, August 21"],
  ])("says a day %s isn't known, suggests nothing, and still sends it", (_, coveredTo, day) => {
    const { onSend } = renderDialog({ busy: [], coveredTo: Some(at(coveredTo)) });
    pickDay(day);
    expect(screen.getByText("Jim's busy times aren't known this far ahead.")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing booked/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "10:00 AM" })).not.toBeInTheDocument();
    pickTime("10:00");
    fireEvent.click(sendButton()!);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("knows a day that ends exactly where the window does", () => {
    renderDialog({ busy: [], coveredTo: Some(at("2026-08-22T00:00")) });
    pickDay("Friday, August 21");
    expect(screen.getByText("Nothing booked for Jim on Friday, August 21.")).toBeInTheDocument();
  });

  it("says nothing about the coach's calendar for a requested day that has passed", () => {
    renderDialog({ existing: Some({ start: at("2026-08-14T10:00"), note: None }) });
    expect(screen.queryByText(/busy times|Nothing booked/)).not.toBeInTheDocument();
    expect(screen.getByText("That time has passed. Pick a later one.")).toBeInTheDocument();
  });

  it("tells the caller which day was picked", () => {
    const { onDayChange } = renderDialog();
    pickDay("Friday, August 21");
    expect(onDayChange.mock.calls.map(([day]) => day.toISODate())).toEqual(["2026-08-21"]);
  });

  it("tells the caller which month is showing when it changes", () => {
    const { onMonthChange } = renderDialog();
    pickDay("Friday, August 21");
    expect(onMonthChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(onMonthChange).toHaveBeenCalledTimes(1);
    expect(onMonthChange.mock.calls[0][0].toISODate()).toBe("2026-09-01");
    expect(screen.getByText("Sep 2026")).toBeInTheDocument();
  });

  const closings: [string, () => void][] = [
    ["Close", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Escape", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
    [
      "a click outside",
      () => {
        act(() => vi.advanceTimersByTime(1));
        fireEvent.pointerDown(document.body);
        fireEvent.click(document.body);
      },
    ],
  ];

  it.each(closings)("closes with %s, but not while it's sending", (_, close) => {
    const { onClose } = renderDialog({
      submitting: true,
      existing: Some({ start: at("2026-08-21T10:00"), note: None }),
    });
    expect(sendButton()).toBeDisabled();
    close();
    expect(onClose).not.toHaveBeenCalled();
    cleanup();
    const idle = renderDialog();
    close();
    expect(idle.onClose).toHaveBeenCalledTimes(1);
  });
});
