import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { DateTime } from "ts-luxon";
import { SessionHeaderMenu } from "@/components/ui/coaching-sessions/session-header-menu";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { server } from "@/test-utils/msw-server";
import type { MoveRequest } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import { COACHEE_VIEWER, createMockMoveRequest, createMockRelationship, createMockSession } from "../../../test-utils";

// The menu, the dialog and its hooks together, against a mocked backend, as the coachee.

const ZONE = "America/Chicago";
const NOW = DateTime.fromISO("2026-08-17T15:00:00Z");
const h = vi.hoisted(() => ({
  refreshSession: vi.fn(),
  refreshRelationship: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.unmock("@/lib/hooks/use-not-a-member-toast");
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => ZONE, useProfileTimezone: () => ZONE }));
vi.mock("@/lib/contexts/coaching-session-countdown-context", () => ({
  useCoachingSessionCountdown: () => ({ state: { kind: "idle" }, now: NOW }),
}));
vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: () => ({ refresh: h.refreshSession }),
}));
vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: () => ({ refresh: h.refreshRelationship }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-working-hours", () => ({ useWorkingHours: () => ({ start: 9 * 60, end: 17 * 60 }) }));
vi.mock("@/lib/hooks/use-session-header-nearest", () => ({
  useSessionHeaderNearest: () => ({ laterSessionBooked: false, refresh: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));
vi.mock("@/lib/api/meeting-recordings", () => ({
  useMeetingRecording: () => ({ recording: null, stopRecording: vi.fn() }),
}));
vi.mock("@/lib/providers/new-session-dialog-store-provider", () => ({
  useNewSessionDialogStore: (select: (s: unknown) => unknown) =>
    select({ openSchedule: vi.fn(), openMoveSession: vi.fn(), open: None }),
}));
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { success: h.toastSuccess, error: h.toastError }),
}));

const SESSION_URL = "http://localhost:4000/coaching_sessions/session-1";
const RELATIONSHIP = createMockRelationship(
  { viewer: COACHEE_VIEWER, reschedule_notice_hours: Some(24) },
  { coach: { first_name: "Jim", last_name: "Hodapp" } }
);

/** Every window asked for, as [from, to]. */
let windows: (string | null)[][];
let sent: unknown[];
let sessionReads: number;
/** Where the backend stops covering, 90 days ahead. */
const HORIZON = "2026-11-15T15:00:00";
const BUSY = [
  { start: "2026-08-21T15:00:00", end: "2026-08-21T16:00:00" },
  { start: "2026-09-09T15:00:00", end: "2026-09-09T16:00:00" },
  // 11:30 PM to 12:30 AM in Chicago, across the end of September.
  { start: "2026-10-01T04:30:00", end: "2026-10-01T05:30:00" },
];

function mockBackend(create: () => Response | Promise<Response> = () => HttpResponse.json({ data: {} }, { status: 201 })) {
  server.use(
    http.get(SESSION_URL, () => {
      sessionReads += 1;
      return HttpResponse.json({ data: createMockSession() });
    }),
    http.get(`${SESSION_URL}/busy_times`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const [from, to] = [params.get("from")!, params.get("to")!];
      windows.push([from, to]);
      const busy = BUSY.filter((b) => b.end > from && b.start < to);
      return HttpResponse.json({ data: { from, to: to > HORIZON ? HORIZON : to, busy } });
    }),
    http.post(`${SESSION_URL}/move_requests`, async ({ request }) => {
      sent.push(await request.json());
      return create();
    })
  );
}

const refuse = (status: number, reason: string, details = {}) => () =>
  HttpResponse.json({ details: { reason, ...details } }, { status });

const fresh = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** Reads the session as the page does, so a refetch of its cache shows. */
function SessionReader() {
  useCoachingSession("session-1");
  return null;
}

async function openDialog(moveRequest: Option<MoveRequest> = None) {
  const session = createMockSession({ date: "2026-08-20T19:00:00", move_request: moveRequest });
  render(
    <>
      <SessionReader />
      <SessionHeaderMenu loaded={Some({ session, relationship: RELATIONSHIP })} controlsRecording={false} />
    </>,
    { wrapper: fresh }
  );
  await waitFor(() => expect(sessionReads).toBe(1));
  const user = userEvent.setup();
  await user.click(more());
  await user.click(screen.getByRole("menuitem", { name: "Request a new time…" }));
  return user;
}

const more = () => screen.getByRole("button", { name: "More for this session", hidden: true });
const dialog = () => screen.queryByRole("dialog", { name: "Request a new time" });
const pickDay = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) }));
const pickTime = (value: string) => fireEvent.change(screen.getByLabelText("Start time"), { target: { value } });
const typeNote = (value: string) => fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value } });
const sendButton = () => screen.getByRole("button", { name: "Send request" });
const nextMonth = () => fireEvent.click(screen.getByRole("button", { name: "Next month" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  windows = [];
  sent = [];
  sessionReads = 0;
});
afterEach(() => vi.useRealTimers());

describe("sending a request", () => {
  it("sends the picked local time as naive UTC, then closes, refreshes and returns focus to ⋯", async () => {
    mockBackend();
    await openDialog();
    pickDay("Friday, August 21");
    pickTime("16:30");
    typeNote("Dentist");
    fireEvent.click(sendButton());
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(sent).toEqual([{ requested_start: "2026-08-21T21:30:00", note: "Dentist" }]);
    expect(h.toastSuccess).toHaveBeenCalledWith("Request sent");
    expect(h.refreshSession).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(more()).toHaveFocus());
  });

  it("returns focus to ⋯ when it's closed unsent", async () => {
    mockBackend();
    const user = await openDialog();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(more()).toHaveFocus());
    expect(sent).toEqual([]);
  });

  it("sends one request for two quick clicks", async () => {
    mockBackend();
    await openDialog();
    pickDay("Friday, August 21");
    pickTime("16:30");
    const send = sendButton();
    act(() => {
      send.click();
      send.click();
    });
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(sent).toHaveLength(1);
  });

  it("stays open with the note while it's sending, then says why it failed", async () => {
    let refuseNow = () => {};
    const held = new Promise<void>((resolve) => (refuseNow = resolve));
    mockBackend(() => held.then(refuse(500, "boom")));
    const user = await openDialog();
    pickDay("Friday, August 21");
    pickTime("16:30");
    typeNote("Dentist");
    fireEvent.click(sendButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    await user.keyboard("{Escape}");
    refuseNow();
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Dentist");
  });

  it("starts from the viewer's open request, in its month, and sends the change", async () => {
    mockBackend();
    await openDialog(Some(createMockMoveRequest({ requested_start: "2026-09-08T20:00:00", note: Some("Later is better") })));
    expect(screen.getByRole("button", { name: "Tuesday, September 8" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("15:00");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Later is better");
    await waitFor(() => expect(windows).toEqual([["2026-09-01T05:00:00", "2026-10-01T05:00:00"]]));
    pickTime("16:00");
    fireEvent.click(sendButton());
    await waitFor(() => expect(sent).toEqual([{ requested_start: "2026-09-08T21:00:00", note: "Later is better" }]));
  });
});

describe("a refused request", () => {
  const fillAndSend = async (create: () => Response) => {
    mockBackend(create);
    await openDialog();
    pickDay("Friday, August 21");
    pickTime("16:30");
    typeNote("Private reason");
    fireEvent.click(sendButton());
  };
  const sendAndFail = async (create: () => Response) => {
    await fillAndSend(create);
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
  };

  it.each([
    [409, "inside_notice_period", "It's too late to request a new time for this session."],
    [422, "requested_start_in_past", "Pick a time in the future."],
    [422, "requested_start_unchanged", "That's the session's current time."],
    [500, "boom", "Couldn't send your request · Try again"],
  ])("says why for a %i %s, and keeps what was typed", async (status, reason, message) => {
    await sendAndFail(refuse(status, reason));
    expect(h.toastError).toHaveBeenCalledWith(message);
    expect(h.refreshRelationship).toHaveBeenCalledTimes(reason === "inside_notice_period" ? 1 : 0);
    expect(screen.getByRole("button", { name: /^Friday, August 21/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("16:30");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Private reason");
    expect(sendButton()).toBeEnabled();
    fireEvent.click(sendButton());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it("names the coach who left the organization", async () => {
    await sendAndFail(refuse(409, "participant_not_a_member", { user_id: "user-1", organization_id: "org-1" }));
    expect(h.toastError.mock.calls[0][0]).toBe(
      "Jim Hodapp is no longer in this organization · Ask an admin to add Jim Hodapp back"
    );
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    await waitFor(() => expect(sessionReads).toBe(2));
  });

  it("closes and refetches once the session has started", async () => {
    await sendAndFail(refuse(409, "session_started"));
    expect(h.toastError).toHaveBeenCalledWith("This session has already started.");
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(h.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("closes and refetches a cancelled session, leaving the page to explain it", async () => {
    await fillAndSend(refuse(410, "cancelled"));
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(h.refreshSession).toHaveBeenCalledTimes(1);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("never logs the note", async () => {
    await sendAndFail(refuse(500, "boom"));
    const logged = vi.mocked(console.error).mock.calls.flat();
    expect(logged).toContain("Failed to request a new time:");
    expect(logged.every((part) => typeof part === "string" && !part.includes("Private"))).toBe(true);
  });
});

describe("the coach's busy times", () => {
  it("loads the session's month on open, and each month as it's shown", async () => {
    mockBackend();
    await openDialog();
    await waitFor(() => expect(windows).toEqual([["2026-08-01T05:00:00", "2026-09-01T05:00:00"]]));
    nextMonth();
    await waitFor(() => expect(windows).toContainEqual(["2026-09-01T05:00:00", "2026-10-01T05:00:00"]));
    expect(await screen.findByRole("button", { name: "Wednesday, September 9, 1 busy time" })).toBeInTheDocument();
    expect(windows).toHaveLength(2);
  });

  it("keeps the picked day's busy times, and all that was typed, while another month shows", async () => {
    mockBackend();
    await openDialog();
    pickDay("Friday, August 21");
    pickTime("10:00");
    typeNote("Dentist");
    expect(await screen.findByText("Jim's busy times on Friday, August 21")).toBeInTheDocument();
    nextMonth();
    expect(screen.getByText("Jim's busy times on Friday, August 21")).toBeInTheDocument();
    expect(screen.getByText("Jim is busy then.")).toBeInTheDocument();
    await screen.findByRole("button", { name: "Wednesday, September 9, 1 busy time" });
    expect(screen.getByText("Jim's busy times on Friday, August 21")).toBeInTheDocument();
    expect(screen.getByLabelText("Start time")).toHaveValue("10:00");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Dentist");
  });

  it("shows a session across two months once, on both days", async () => {
    mockBackend();
    await openDialog();
    nextMonth();
    fireEvent.click(await screen.findByRole("button", { name: "Wednesday, September 30, 1 busy time" }));
    nextMonth();
    fireEvent.click(await screen.findByRole("button", { name: "Thursday, October 1, 1 busy time" }));
    expect(await screen.findByRole("listitem")).toHaveTextContent("Busy11:30 PM–12:30 AM");
  });

  it("knows days up to where the reply stops, and asks for nothing beyond 90 days", async () => {
    mockBackend();
    await openDialog();
    nextMonth();
    nextMonth();
    nextMonth();
    pickDay("Saturday, November 14");
    expect(await screen.findByText("Nothing booked for Jim on Saturday, November 14.")).toBeInTheDocument();
    pickDay("Sunday, November 15");
    expect(screen.getByText("Jim's busy times aren't known this far ahead.")).toBeInTheDocument();
    await waitFor(() => expect(windows).toHaveLength(4));
    nextMonth();
    pickDay("Tuesday, December 1");
    expect(screen.getByText("Jim's busy times aren't known this far ahead.")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(windows).toHaveLength(4);
  });
});
