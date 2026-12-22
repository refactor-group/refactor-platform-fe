import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "next/navigation";
import { DateTime } from "ts-luxon";
import { type Option, None, Some } from "@/types/option";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { cardView, CardTense, markMoved, type CardContext } from "@/lib/week-grid/card";
import { SessionAction } from "@/lib/session-actions";
import { SessionCard, SessionCardLayout } from "@/components/ui/dashboard/week-grid/session-card";
import { type MoveRequest, MoveRequestStatus } from "@/types/move-request";
import { createMockEnrichedSession, createMockMoveRequest, COACH_VIEWER, COACHEE_VIEWER } from "../../../../test-utils";

const TZ = "America/Chicago";
// 1:45 PM in Chicago.
const NOW = DateTime.fromISO("2026-08-18T18:45:00Z", { zone: "utc" });
const COACH: CardContext = { viewerId: "coach-1", now: NOW, timezone: TZ };
const COACHEE: CardContext = { viewerId: "coachee-1", now: NOW, timezone: TZ };

const topics = (n: number, user_id: string) =>
  Array.from({ length: n }, () => ({ ...defaultCoachingSessionTopic(), user_id }));

const BASE = createMockEnrichedSession();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
});

afterEach(() => {
  vi.useRealTimers();
});

function view(utc: string, topicCount: number, context = COACH, series = false, move_request: Option<MoveRequest> = None) {
  return cardView(
    createMockEnrichedSession({
      relationship: { ...BASE.relationship!, viewer: context === COACHEE ? COACHEE_VIEWER : COACH_VIEWER },
      id: "s-1",
      date: utc,
      duration_minutes: 50,
      move_request,
      topics: Some(topics(topicCount, context.viewerId)),
      ...(series && { coaching_session_series_id: Some("series-1") }),
    }),
    context
  );
}

function renderCard(v = view("2026-08-19T15:00:00", 3), layout = SessionCardLayout.Grid) {
  const onAction = vi.fn();
  const onOpen = vi.fn();
  const onPrepare = vi.fn();
  render(<SessionCard view={v} layout={layout} onAction={onAction} onOpen={onOpen} onPrepare={onPrepare} />);
  return { onAction, onOpen, onPrepare, card: screen.getByTestId("session-card-s-1") };
}

function openMenu(card: HTMLElement) {
  fireEvent.contextMenu(card);
  return screen.getByRole("menu");
}

const itemNames = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole("menuitem")
    .map((i) => i.textContent?.trim());

describe("SessionCard", () => {
  it("shows the time in the viewer's zone, the other person and the note", () => {
    const { card } = renderCard();
    expect(card).toHaveTextContent("10:00 AM");
    expect(card).toHaveTextContent("Alex Chen");
    expect(card).toHaveTextContent("3 topics");
  });

  it("shows how long the session runs beside its start", () => {
    const { card } = renderCard();
    expect(card).toHaveTextContent("10:00 AM · 50 min");
    expect(card).toHaveAccessibleName("10:00 AM, 50 min, Alex Chen");
  });

  it("tells keyboard and screen reader users how to act on it", () => {
    const { card } = renderCard();
    expect(card).toHaveAccessibleDescription(/Enter opens the session/);
    expect(card).toHaveAccessibleDescription(/Shift\+F10 shows actions/);
  });

  it("tells screen reader users when the filter leaves a card out", () => {
    const onAction = vi.fn();
    const onOpen = vi.fn();
    render(<SessionCard view={view("2026-08-19T15:00:00", 3)} dimmed onAction={onAction} onOpen={onOpen} onPrepare={vi.fn()} />);
    expect(screen.getByTestId("session-card-s-1")).toHaveAccessibleDescription(/Filtered out/);
    cleanup();
    const { card } = renderCard();
    expect(card).not.toHaveAccessibleDescription(/Filtered out/);
  });

  it("is keyboard focusable and carries its tense", () => {
    const { card } = renderCard(view("2026-08-17T15:00:00", 2));
    expect(card).toHaveAttribute("tabindex", "0");
    expect(card).toHaveAttribute("data-tense", CardTense.Past);
  });

  it("shows the relative start on a live card", () => {
    const { card } = renderCard(view("2026-08-18T19:30:00", 0));
    expect(card).toHaveAttribute("data-tense", CardTense.Live);
    expect(card).toHaveTextContent("in 45 min");
  });

  it("keeps the topic status beside the countdown on a live card, flagging none", () => {
    const empty = renderCard(view("2026-08-18T19:30:00", 0)).card;
    expect(empty).toHaveTextContent("in 45 min · No topics yet");
    expect(within(empty).getByText("No topics yet")).toHaveClass("text-warning-text");
  });

  it("shows the topic count beside the countdown when topics are set", () => {
    const ready = renderCard(view("2026-08-18T19:30:00", 3)).card;
    expect(ready).toHaveTextContent("in 45 min · 3 topics");
    expect(within(ready).getByText("3 topics")).not.toHaveClass("text-warning-text");
  });

  it("flags an upcoming card with no topics", () => {
    expect(renderCard(view("2026-08-19T15:00:00", 0)).card).toHaveTextContent("No topics yet");
  });

  it("opens the Prepare dialog from the pill on an upcoming card with topics missing", () => {
    const v = view("2026-08-19T15:00:00", 0);
    const { card, onOpen, onPrepare } = renderCard(v);
    fireEvent.click(within(card).getByRole("button", { name: /Prepare/ }));
    expect(onPrepare).toHaveBeenCalledTimes(1);
    expect(onPrepare).toHaveBeenCalledWith(v);
    expect(onOpen).not.toHaveBeenCalled();
    expect(within(card).queryByRole("link", { name: /Prepare/ })).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent("Ready");
  });

  it("opens the Prepare dialog from a live card that hasn't started yet", () => {
    const { card, onPrepare } = renderCard(view("2026-08-18T19:30:00", 0));
    fireEvent.click(within(card).getByRole("button", { name: /Prepare/ }));
    expect(onPrepare).toHaveBeenCalledTimes(1);
  });

  it("names the Prepare button for the person", () => {
    const { card } = renderCard(view("2026-08-19T15:00:00", 0));
    expect(within(card).getByRole("button", { name: "Prepare for Alex Chen" })).toHaveTextContent("Prepare");
  });

  it("links Prepare to the session page on an upcoming card without a Prepare handler", () => {
    render(<SessionCard view={view("2026-08-19T15:00:00", 0)} onAction={vi.fn()} onOpen={vi.fn()} />);
    const card = screen.getByTestId("session-card-s-1");
    expect(within(card).queryByRole("button", { name: /Prepare/ })).not.toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Prepare for Alex Chen" })).toHaveAttribute(
      "href",
      "/coaching-sessions/s-1"
    );
  });

  it("names the Ready button for the person", () => {
    const { card } = renderCard(view("2026-08-19T15:00:00", 3));
    expect(within(card).getByRole("button", { name: "Ready for Alex Chen" })).toHaveTextContent("Ready");
  });

  it("opens the Prepare dialog from the Ready pill on an upcoming card", () => {
    const v = view("2026-08-19T15:00:00", 3);
    const { card, onOpen, onPrepare } = renderCard(v);
    fireEvent.click(within(card).getByRole("button", { name: "Ready for Alex Chen" }));
    expect(onPrepare).toHaveBeenCalledTimes(1);
    expect(onPrepare).toHaveBeenCalledWith(v);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("links Ready to the session page once the session has started", () => {
    const { card, onPrepare } = renderCard(view("2026-08-18T18:25:00", 3));
    const ready = within(card).getByRole("link", { name: "Ready for Alex Chen" });
    expect(ready).toHaveAttribute("href", "/coaching-sessions/s-1");
    fireEvent.click(ready);
    expect(onPrepare).not.toHaveBeenCalled();
  });

  it("links Ready to the session page on an upcoming card without a Prepare handler", () => {
    render(<SessionCard view={view("2026-08-19T15:00:00", 3)} onAction={vi.fn()} onOpen={vi.fn()} />);
    const card = screen.getByTestId("session-card-s-1");
    expect(within(card).queryByRole("button", { name: /Ready/ })).not.toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Ready for Alex Chen" })).toHaveAttribute(
      "href",
      "/coaching-sessions/s-1"
    );
  });

  it("links Prepare to the session page once the session has started", () => {
    const { card, onPrepare } = renderCard(view("2026-08-18T18:25:00", 0));
    const prepare = within(card).getByRole("link", { name: /Prepare/ });
    expect(prepare).toHaveAttribute("href", "/coaching-sessions/s-1");
    fireEvent.click(prepare);
    expect(onPrepare).not.toHaveBeenCalled();
  });

  it("shapes Ready as a pill like Prepare", () => {
    const shape = (el: HTMLElement) =>
      el.className.split(" ").filter((c) => c && !/^(bg|text|hover:bg)-/.test(c)).sort();
    const prepareShape = shape(within(renderCard(view("2026-08-19T15:00:00", 0)).card).getByRole("button", { name: /Prepare/ }));
    cleanup();
    const { card } = renderCard();
    const ready = within(card).getByRole("button", { name: /Ready/ });
    expect(within(card).queryByRole("button", { name: /Prepare/ })).not.toBeInTheDocument();
    expect(shape(ready)).toEqual(prepareShape);
  });

  it.each([
    ["Prepare", 0],
    ["Ready", 3],
  ])("ends the %s pill with the same arrow", (name, topicCount) => {
    const { card } = renderCard(view("2026-08-19T15:00:00", topicCount));
    const pill = within(card).getByRole("button", { name: new RegExp(name) });
    expect(pill.lastElementChild?.getAttribute("class")).toMatch(/lucide-arrow-right/);
  });

  it("leaves Ready to its own button, like Prepare", () => {
    const { card, onOpen } = renderCard();
    const ready = within(card).getByRole("button", { name: /Ready/ });
    fireEvent.keyDown(ready, { key: "Enter" });
    fireEvent.click(ready);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("reads Done once past", () => {
    const { card } = renderCard(view("2026-08-17T15:00:00", 2));
    expect(card).toHaveTextContent("Done");
    expect(card).toHaveTextContent("2 topics");
  });
});

describe("SessionCard pill once the session starts", () => {
  it("goes to the session page instead of the dialog when the start passed since the last tick", () => {
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValueOnce({ push } as unknown as ReturnType<typeof useRouter>);
    const { card, onPrepare } = renderCard(view("2026-08-18T19:30:00", 0));
    vi.setSystemTime(new Date("2026-08-18T19:30:10Z"));
    fireEvent.click(within(card).getByRole("button", { name: /Prepare/ }));
    expect(onPrepare).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/coaching-sessions/s-1");
  });

  it.each([
    ["Prepare", 0],
    ["Ready", 3],
  ])("marks the %s button as opening a dialog", (name, topicCount) => {
    const { card } = renderCard(view("2026-08-19T15:00:00", topicCount));
    expect(within(card).getByRole("button", { name: new RegExp(name) })).toHaveAttribute("aria-haspopup", "dialog");
  });
});

describe("SessionCard context menu", () => {
  it("offers the coach's upcoming actions, with Cancel instead of Delete", () => {
    const { card } = renderCard();
    const menu = openMenu(card);
    expect(itemNames(menu)).toEqual([
      "Open session",
      "Reschedule…",
      "Copy session link",
      "Resend invite",
      "Cancel session…",
    ]);
    expect(menu).not.toHaveTextContent(/delete/i);
  });

  it("adds the series items on a series session", () => {
    const { card } = renderCard(view("2026-08-19T15:00:00", 3, COACH, true));
    expect(itemNames(openMenu(card))).toEqual([
      "Open session",
      "Reschedule…",
      "View series",
      "Edit series…",
      "Copy session link",
      "Resend series invite",
      "Cancel session…",
      "Cancel series…",
    ]);
  });

  it("offers Open and Remove on a past session the viewer coaches", () => {
    const { card } = renderCard(view("2026-08-17T15:00:00", 2));
    expect(itemNames(openMenu(card))).toEqual(["Open session", "Remove session…"]);
  });

  it("offers only Open session to a coachee", () => {
    const { card } = renderCard(view("2026-08-19T15:00:00", 3, COACHEE));
    expect(itemNames(openMenu(card))).toEqual(["Open session"]);
  });

  it("runs the chosen action on the card's session", () => {
    const v = view("2026-08-19T15:00:00", 3);
    const { card, onAction } = renderCard(v);
    fireEvent.click(within(openMenu(card)).getByRole("menuitem", { name: "Cancel session…" }));
    expect(onAction).toHaveBeenCalledWith(SessionAction.DeleteSession, v.session);
  });

  it("tags each item with a stable test id", () => {
    const { card } = renderCard();
    expect(within(openMenu(card)).getByTestId("session-action-resend-invite")).toBeInTheDocument();
  });
});

describe("SessionCard clicks", () => {
  it.each([
    ["an upcoming session", "2026-08-19T15:00:00", 3],
    ["a session under way", "2026-08-18T18:25:00", 0],
    ["a past session", "2026-08-17T15:00:00", 2],
  ])("opens %s on a single click, straight away", (_label, date, topicCount) => {
    const v = view(date, topicCount);
    const { card, onOpen } = renderCard(v);
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(v);
  });

  it("opens a session the viewer is coached in too", () => {
    const v = view("2026-08-19T15:00:00", 3, COACHEE);
    const { card, onOpen } = renderCard(v);
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledWith(v);
  });

  it("opens on Enter", () => {
    const v = view("2026-08-19T15:00:00", 3);
    const { card, onOpen } = renderCard(v);
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith(v);
  });

  it("leaves Prepare to its own button", () => {
    const { card, onOpen } = renderCard(view("2026-08-19T15:00:00", 0));
    const prepare = within(card).getByRole("button", { name: /Prepare/ });
    fireEvent.keyDown(prepare, { key: "Enter" });
    fireEvent.click(prepare);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("leaves a started session's Prepare to its own link", () => {
    const { card, onOpen } = renderCard(view("2026-08-18T18:25:00", 0));
    const prepare = within(card).getByRole("link", { name: /Prepare/ });
    fireEvent.keyDown(prepare, { key: "Enter" });
    fireEvent.click(prepare);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("ignores the pill click that ends a drag", () => {
    const onPrepare = vi.fn();
    render(
      <SessionCard
        view={view("2026-08-19T15:00:00", 0)}
        justDragged={Some({ current: true })}
        onAction={vi.fn()}
        onOpen={vi.fn()}
        onPrepare={onPrepare}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Prepare/ }));
    expect(onPrepare).not.toHaveBeenCalled();
  });

  it("does not open on a right-click", () => {
    const { card, onOpen } = renderCard();
    fireEvent.contextMenu(card);
    expect(onOpen).not.toHaveBeenCalled();
  });
});


describe("a card whose session has a request for a new time", () => {
  const TOMORROW = "2026-08-19T15:00:00";
  const PENDING = Some(createMockMoveRequest());
  const requested = (utc: string, topicCount: number, context = COACH) => view(utc, topicCount, context, false, PENDING);

  it.each([
    ["with topics", TOMORROW, 3, "New time requested3 topics"],
    ["with none", TOMORROW, 0, "New time requestedNo topics yet"],
    ["minutes away", "2026-08-18T18:57:00", 3, "New time requestedin 12 min · 3 topics"],
    ["minutes away with none", "2026-08-18T18:57:00", 0, "New time requestedin 12 min · No topics yet"],
  ])("says so %s", (_, utc, topicCount, text) => {
    const { card } = renderCard(requested(utc, topicCount));
    expect(card).toHaveTextContent(text);
    expect(screen.getByText("New time requested")).toHaveClass("text-brand", "font-medium");
    expect(card).toHaveAccessibleName(/, 50 min, Alex Chen, new time requested$/);
    expect(card.querySelectorAll(".text-warning-text")).toHaveLength(topicCount === 0 ? 1 : 0);
  });

  it("shows only the icon on a phone's card, and still names it", () => {
    const { card } = renderCard(requested(TOMORROW, 3), SessionCardLayout.Agenda);
    expect(card).not.toHaveTextContent("New time requested");
    expect(card.querySelector(".lucide-calendar-clock")).toBeInTheDocument();
    expect(card).toHaveAccessibleName(/, new time requested$/);
  });

  it("says so to the person being coached too", () => {
    const { card } = renderCard(requested(TOMORROW, 3, COACHEE));
    expect(card).toHaveTextContent("New time requested3 topics");
    expect(card).toHaveAccessibleName("10:00 AM, 50 min, Jim Hodapp, new time requested");
  });

  it.each([
    ["past", () => requested("2026-08-17T15:00:00", 3)],
    ["under way", () => requested("2026-08-18T18:30:00", 3)],
    ["just moved", () => markMoved(requested(TOMORROW, 3), Some("mr-1"))],
    [
      "whose request was declined",
      () => view(TOMORROW, 3, COACHEE, false, Some(createMockMoveRequest({ status: MoveRequestStatus.Declined }))),
    ],
  ])("doesn't say so on a card %s", (_, make) => {
    const { card } = renderCard(make());
    expect(card).not.toHaveTextContent("New time requested");
    expect(card).toHaveAccessibleName(/, 50 min, (Alex Chen|Jim Hodapp)$/);
  });
});
