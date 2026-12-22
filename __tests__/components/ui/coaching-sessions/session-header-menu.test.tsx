import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateTime } from "ts-luxon";

import { SessionHeaderMenu } from "@/components/ui/coaching-sessions/session-header-menu";
import { CoachingSessionCancelledContext } from "@/lib/contexts/coaching-session-cancelled-context";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import { EntityApiError } from "@/types/entity-api-error";
import { MeetingRecordingStatus } from "@/types/meeting-recording";
import { None, Some } from "@/types/option";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import {
  COACHEE_VIEWER,
  createMockEnrichedSession,
  createMockRelationship,
  createMockSession,
} from "../../../test-utils";

const NOW = DateTime.fromISO("2026-08-18T18:00:00Z");

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: "user-1", userSession: { id: "user-1" } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => "America/Chicago" }));
vi.mock("@/lib/contexts/coaching-session-countdown-context", () => ({
  useCoachingSessionCountdown: () => ({ state: { kind: "idle" }, now: NOW }),
}));
const refreshSession = vi.fn(() => Promise.resolve(undefined));
vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: () => ({ refresh: refreshSession }),
}));
const recordingState: { recording: { status: MeetingRecordingStatus } | null } = { recording: null };
const stopRecording = vi.fn(() => Promise.resolve({}));
vi.mock("@/lib/api/meeting-recordings", () => ({
  useMeetingRecording: () => ({ recording: recordingState.recording, stopRecording }),
}));
const nearestState: { sessions: EnrichedCoachingSession[]; isLoading: boolean; isError: unknown } = {
  sessions: [],
  isLoading: false,
  isError: undefined,
};
const refreshNearest = vi.fn();
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-sessions")>();
  return {
    ...actual,
    useNearestCoachingSessions: () => ({ ...nearestState, refresh: refreshNearest }),
    CoachingSessionApi: { ...actual.CoachingSessionApi, delete: vi.fn() },
  };
});
const openSchedule = vi.fn();
const openMoveSession = vi.fn();
vi.mock("@/lib/providers/new-session-dialog-store-provider", () => ({
  useNewSessionDialogStore: (select: (s: unknown) => unknown) =>
    select({ openSchedule, openMoveSession, open: None }),
}));
const copyLink = vi.fn();
vi.mock("@/lib/session-link", () => ({
  copyCoachingSessionLinkWithToast: (...args: unknown[]) => copyLink(...args),
}));
const h = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(h.desktop),
}));
const requestNewTime = vi.fn();
vi.mock("@/lib/hooks/use-request-new-time", () => ({
  useRequestNewTime: () => ({ request: requestNewTime, dialog: None }),
}));
const moveRequest = vi.hoisted(() => ({ tooLate: false }));
vi.mock("@/lib/move-request", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/move-request")>();
  return {
    ...actual,
    moveRequestAvailability: (input: Parameters<typeof actual.moveRequestAvailability>[0]) =>
      moveRequest.tooLate
        ? { kind: "tooLate", startsIn: "3 hours", noticeHours: 24 }
        : actual.moveRequestAvailability(input),
  };
});
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: (...args: unknown[]) => toastError(...args) }),
}));

const deleteSession = vi.mocked(CoachingSessionApi.delete);

const UPCOMING_DATE = "2026-08-20T15:00:00";
const PAST_DATE = "2026-08-10T15:00:00";
const COACH = createMockRelationship();
const COACHEE = createMockRelationship({ viewer: COACHEE_VIEWER });

function sessionOn(date: string): CoachingSession {
  return createMockSession({ id: "s-1", date, coaching_relationship_id: COACH.id });
}

function enrichedOf(session: CoachingSession): EnrichedCoachingSession {
  return createMockEnrichedSession({ ...session });
}

const LATER = createMockEnrichedSession({ id: "s-2", date: "2026-08-27T15:00:00" });

interface RenderOptions {
  session?: CoachingSession;
  relationship?: CoachingRelationshipWithUserNames;
  cancelled?: boolean;
  controlsRecording?: boolean;
}

function renderMenu({
  session = sessionOn(UPCOMING_DATE),
  relationship = COACH,
  cancelled = false,
  controlsRecording = true,
}: RenderOptions = {}) {
  return render(
    <CoachingSessionCancelledContext.Provider value={cancelled}>
      <SessionHeaderMenu loaded={Some({ session, relationship })} controlsRecording={controlsRecording} />
    </CoachingSessionCancelledContext.Provider>
  );
}

async function openMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "More for this session" }));
  return user;
}

const itemNames = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

function conflict(): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status: 409, statusText: "Conflict", data: { details: { reason: "sessions_have_content" } } },
  });
  return new EntityApiError("DELETE", "/coaching_sessions/s-1", axiosLike);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.clearAllMocks();
  h.desktop = true;
  moveRequest.tooLate = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  recordingState.recording = null;
  nearestState.sessions = [enrichedOf(sessionOn(UPCOMING_DATE))];
  nearestState.isLoading = false;
  nearestState.isError = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SessionHeaderMenu trigger", () => {
  it("is disabled until the session and relationship load", () => {
    render(<SessionHeaderMenu loaded={None} controlsRecording={false} />);
    expect(screen.getByRole("button", { name: "More for this session" })).toBeDisabled();
  });
});

describe("SessionHeaderMenu items", () => {
  it("offers the coach Copy, Reschedule, Schedule next and Cancel on an upcoming session", async () => {
    renderMenu();
    await openMenu();
    expect(itemNames()).toEqual([
      "Copy session link",
      "Reschedule…",
      "Schedule next session…",
      "Cancel session…",
    ]);
  });

  it("offers the coachee only Copy", async () => {
    renderMenu({ relationship: COACHEE, controlsRecording: false });
    await openMenu();
    expect(itemNames()).toEqual(["Copy session link"]);
  });

  it("offers Copy and Remove on a past, locked session", async () => {
    const past = sessionOn(PAST_DATE);
    nearestState.sessions = [enrichedOf(past), LATER];
    renderMenu({ session: past });
    await openMenu();
    expect(itemNames()).toEqual(["Copy session link", "Remove session…"]);
  });

  it("offers only Copy once cancelled", async () => {
    nearestState.sessions = [];
    renderMenu({ cancelled: true });
    await openMenu();
    expect(itemNames()).toEqual(["Copy session link"]);
  });

  it("offers Stop recording after a divider while a recording can be stopped", async () => {
    recordingState.recording = { status: MeetingRecordingStatus.Recording };
    nearestState.sessions = [enrichedOf(sessionOn(UPCOMING_DATE)), LATER];
    renderMenu();
    await openMenu();
    expect(itemNames()).toEqual(["Copy session link", "Reschedule…", "Stop recording…", "Cancel session…"]);
    const stop = screen.getByRole("menuitem", { name: "Stop recording…" });
    expect(stop.previousElementSibling).toHaveAttribute("role", "separator");
  });

  it("hides Schedule next while the nearest read loads", async () => {
    nearestState.sessions = [];
    nearestState.isLoading = true;
    renderMenu();
    await openMenu();
    expect(screen.queryByRole("menuitem", { name: "Schedule next session…" })).not.toBeInTheDocument();
  });

  it("offers Schedule next when the nearest read fails", async () => {
    nearestState.sessions = [];
    nearestState.isError = new Error("nearest failed");
    renderMenu();
    await openMenu();
    expect(screen.getByRole("menuitem", { name: "Schedule next session…" })).toBeInTheDocument();
  });

  it("hides Schedule next when a later session is booked", async () => {
    nearestState.sessions = [enrichedOf(sessionOn(UPCOMING_DATE)), LATER];
    renderMenu();
    await openMenu();
    expect(screen.queryByRole("menuitem", { name: "Schedule next session…" })).not.toBeInTheDocument();
  });
});

describe("SessionHeaderMenu actions", () => {
  it("copies the session link", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Copy session link" }));
    expect(copyLink).toHaveBeenCalledWith("s-1");
  });

  it("reschedules the session with its relationship, without waiting on the nearest read", async () => {
    nearestState.sessions = [];
    nearestState.isLoading = true;
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Reschedule…" }));
    const { participants, ...relationship } = COACH;
    expect(openMoveSession).toHaveBeenCalledWith({
      ...sessionOn(UPCOMING_DATE),
      relationship,
      participants: Some(participants),
      topics: None,
      viewer_last_viewed_at: None,
    });
  });

  it("schedules the next session with the other person picked", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Schedule next session…" }));
    expect(openSchedule).toHaveBeenCalledWith(None, Some("user-2"));
  });

  it("stops the recording after confirming", async () => {
    recordingState.recording = { status: MeetingRecordingStatus.InMeeting };
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Stop recording…" }));
    await user.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(stopRecording).toHaveBeenCalledTimes(1);
  });
});

describe("SessionHeaderMenu request a new time", () => {
  const withNotice = (hours: number) => ({ ...COACHEE, reschedule_notice_hours: Some(hours) });
  const LABEL = "Request a new time…";

  it("opens the request for the coachee, outside the notice period", async () => {
    renderMenu({ relationship: withNotice(24), controlsRecording: false });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: LABEL }));
    expect(requestNewTime).toHaveBeenCalledTimes(1);
  });

  it("is off inside the relationship's own notice period", async () => {
    renderMenu({ relationship: withNotice(72), controlsRecording: false });
    await openMenu();
    expect(screen.getByRole("menuitem", { name: LABEL })).toHaveAttribute("aria-disabled", "true");
  });

  it("isn't offered to the coach", async () => {
    renderMenu({ relationship: { ...COACH, reschedule_notice_hours: Some(24) } });
    await openMenu();
    expect(screen.queryByRole("menuitem", { name: LABEL })).not.toBeInTheDocument();
  });
});

describe("SessionHeaderMenu cancel", () => {
  it("asks to cancel without waiting on the nearest read", async () => {
    nearestState.sessions = [];
    nearestState.isLoading = true;
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    expect(screen.getByRole("button", { name: "Keep session" })).toBeInTheDocument();
  });

  it("deletes on confirm, then refreshes the session", async () => {
    deleteSession.mockResolvedValueOnce(sessionOn(UPCOMING_DATE));
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Cancel session" }));
    });
    expect(deleteSession).toHaveBeenCalledWith("s-1");
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(deleteSession.mock.invocationCallOrder[0]).toBeLessThan(refreshSession.mock.invocationCallOrder[0]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("shows the shipped toast when the session has content", async () => {
    deleteSession.mockRejectedValueOnce(conflict());
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Cancel session" }));
    });
    expect(toastError).toHaveBeenCalledWith("Couldn't cancel the session · It has notes, actions or agreements");
    expect(refreshSession).not.toHaveBeenCalled();
  });
});

describe("SessionHeaderMenu focus", () => {
  const expectTriggerFocused = () =>
    waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "More for this session" })));

  it("returns focus to ⋯ when the cancel dialog is kept", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    await user.click(screen.getByRole("button", { name: "Keep session" }));
    await expectTriggerFocused();
  });

  it("returns focus to ⋯ when the cancel dialog is dismissed with Escape", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    await user.keyboard("{Escape}");
    await expectTriggerFocused();
  });

  it("returns focus to ⋯ after a confirmed cancel", async () => {
    deleteSession.mockResolvedValueOnce(sessionOn(UPCOMING_DATE));
    renderMenu();
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Cancel session…" }));
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Cancel session" }));
    });
    await expectTriggerFocused();
  });

  it("returns focus to ⋯ when the stop dialog closes, kept or confirmed", async () => {
    recordingState.recording = { status: MeetingRecordingStatus.Recording };
    renderMenu();
    let user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Stop recording…" }));
    await user.click(screen.getByRole("button", { name: "Keep recording" }));
    await expectTriggerFocused();

    user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Stop recording…" }));
    await user.click(screen.getByRole("button", { name: "Stop recording" }));
    await expectTriggerFocused();
  });
});

describe("SessionHeaderMenu at desktop width", () => {
  it("opens a menu, not a sheet", async () => {
    renderMenu();
    await openMenu();
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("SessionHeaderMenu on a phone", () => {
  beforeEach(() => {
    h.desktop = false;
  });

  const sheet = () => screen.getByRole("dialog", { name: "More for this session" });
  const sheetRows = () => within(sheet()).getAllByRole("button").filter((b) => b.hasAttribute("data-testid"));

  it.each<[string, RenderOptions]>([
    ["coach", {}],
    ["coachee", { relationship: COACHEE, controlsRecording: false }],
    ["cancelled", { cancelled: true }],
  ])("lists the same items in the same order as desktop for the %s", async (_, options) => {
    h.desktop = true;
    renderMenu(options);
    await openMenu();
    const desktopNames = itemNames();
    cleanup();

    h.desktop = false;
    renderMenu(options);
    await openMenu();
    expect(sheetRows().map((row) => row.textContent)).toEqual(desktopNames);
  });

  it("draws 48px button rows, with a divider before the destructive group", async () => {
    renderMenu();
    await openMenu();
    const rows = sheetRows();
    rows.forEach((row) => expect(row).toHaveClass("min-h-12"));
    const cancel = within(sheet()).getByRole("button", { name: "Cancel session…" });
    expect(cancel.previousElementSibling).toHaveClass("bg-hairline");
  });

  it("closes the sheet, then copies the link", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(within(sheet()).getByRole("button", { name: "Copy session link" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(copyLink).toHaveBeenCalledWith("s-1");
  });

  it("opens the cancel dialog, and closing it returns focus to ⋯", async () => {
    renderMenu();
    const user = await openMenu();
    await user.click(within(sheet()).getByRole("button", { name: "Cancel session…" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep session" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "More for this session" }))
    );
  });
});

describe("SessionHeaderMenu when it's too late to request a new time", () => {
  const INFO = "Available until 24 hours before the session starts. This session starts in 3 hours.";
  const LABEL = "Request a new time…";
  const ABOUT = "About Request a new time";

  beforeEach(() => {
    moveRequest.tooLate = true;
  });

  const openAsCoachee = () => {
    renderMenu({ relationship: COACHEE, controlsRecording: false });
    return openMenu();
  };

  describe("at desktop width", () => {
    const row = () => screen.getByRole("menuitem", { name: LABEL });
    const infoItem = () => screen.getByRole("menuitem", { name: ABOUT });

    it("disables the row, and choosing it does nothing", async () => {
      const user = await openAsCoachee();
      expect(row()).toHaveAttribute("aria-disabled", "true");
      await user.click(row());
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(screen.queryByText(INFO)).not.toBeInTheDocument();
    });

    it("explains why from the info button, with the menu still open", async () => {
      const user = await openAsCoachee();
      expect(infoItem()).not.toHaveAttribute("aria-disabled");
      await user.click(infoItem());
      expect(screen.getByText(INFO)).toBeInTheDocument();
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("keeps the explanation open while the pointer moves over the menu", async () => {
      const user = await openAsCoachee();
      await user.click(infoItem());
      await user.hover(screen.getByRole("menuitem", { name: "Copy session link" }));
      expect(screen.getByText(INFO)).toBeInTheDocument();
      await user.hover(screen.getByText(INFO));
      expect(screen.getByText(INFO)).toBeInTheDocument();
    });

    it("reaches both by arrow keys, and Escape closes the explanation before the menu", async () => {
      const user = userEvent.setup();
      renderMenu({ relationship: COACHEE, controlsRecording: false });
      screen.getByRole("button", { name: "More for this session" }).focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("menuitem", { name: "Copy session link" })).toHaveFocus());
      await user.keyboard("{ArrowDown}");
      await waitFor(() => expect(row()).toHaveFocus());
      await user.keyboard("{Enter}");
      expect(screen.getByRole("menu")).toBeInTheDocument();
      await user.keyboard("{ArrowDown}");
      await waitFor(() => expect(infoItem()).toHaveFocus());
      await user.keyboard("{Enter}");
      expect(screen.getByText(INFO)).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByText(INFO)).not.toBeInTheDocument());
      expect(screen.getByRole("menu")).toBeInTheDocument();
      await waitFor(() => expect(infoItem()).toHaveFocus());
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    });
  });

  describe("on a phone", () => {
    beforeEach(() => {
      h.desktop = false;
    });

    it("disables the row, and choosing it keeps the sheet open", async () => {
      const user = await openAsCoachee();
      const row = screen.getByRole("button", { name: LABEL });
      expect(row).toHaveAttribute("aria-disabled", "true");
      await user.click(row);
      expect(screen.getByRole("dialog", { name: "More for this session" })).toBeInTheDocument();
      expect(screen.getByText(INFO)).not.toBeVisible();
    });

    it("explains in place under the row, with the sheet still open", async () => {
      const user = await openAsCoachee();
      const info = screen.getByRole("button", { name: ABOUT });
      expect(info).toHaveAttribute("aria-expanded", "false");
      await user.click(info);
      expect(info).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText(INFO)).toBeVisible();
      expect(screen.getByRole("dialog", { name: "More for this session" })).toBeInTheDocument();
    });
  });
});
