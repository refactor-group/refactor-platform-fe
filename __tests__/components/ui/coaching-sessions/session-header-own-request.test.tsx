import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errAsync, okAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { SessionHeaderMetaLine } from "@/components/ui/coaching-sessions/session-header-meta-line";
import { SessionHeaderControlsProvider } from "@/lib/contexts/session-header-controls-context";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { EntityApiError } from "@/types/entity-api-error";
import type { MoveRequest } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import { COACHEE_VIEWER, createMockMoveRequest, createMockRelationship, createMockSession } from "../../../test-utils";
import { mark, MoreButton, NAMES } from "../../../test-utils/move-requests";

const h = vi.hoisted(() => ({
  userId: "user-2",
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: h.userId }),
}));
vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: () => ({ refresh: h.refresh }),
}));
vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { success: h.success, error: h.error }) }));
vi.mock("@/components/ui/coaching-sessions/session-header-profile-summary", () => ({
  SessionHeaderProfileSummary: () => <button>Jim Hodapp</button>,
}));
vi.mock("@/components/ui/coaching-sessions/session-header-time-info", () => ({ SessionHeaderTimeInfo: () => null }));

const withdraw = vi.spyOn(MoveRequestApi, "withdraw");
const TEXT = "You asked to move this session to Thu, Aug 20 at 3:00 PM. Waiting for Jim.";
const START = DateTime.fromISO("2026-08-20T19:00:00Z");
const RELATIONSHIP = createMockRelationship({ viewer: COACHEE_VIEWER, reschedule_notice_hours: Some(24) }, NAMES);

interface HeaderProps {
  request: Option<MoveRequest>;
  cancelled: boolean;
  now?: DateTime;
}

function Header({ request, cancelled, now = START.minus({ hours: 30 }) }: HeaderProps) {
  const [current, setCurrent] = useState(request);
  h.refresh.mockImplementation(async () => setCurrent(None));
  return (
    <SessionHeaderControlsProvider>
      <SessionHeaderMetaLine
        session={createMockSession({ date: "2026-08-20T19:00:00", move_request: current })}
        relationship={RELATIONSHIP}
        other={RELATIONSHIP.participants[0]}
        otherPresent={false}
        state={{ kind: "upcoming", minutes: 10 }}
        now={now}
        zone="America/Chicago"
        cancelled={cancelled}
        organizationId="org-1"
      />
      <MoreButton />
    </SessionHeaderControlsProvider>
  );
}

const renderHeader = (request: Option<MoveRequest> = Some(createMockMoveRequest()), cancelled = false) => {
  const view = render(<Header request={request} cancelled={cancelled} />);
  const passStart = () => view.rerender(<Header request={request} cancelled={cancelled} now={START} />);
  return { ...view, passStart };
};

const refused = (reason: string, status = 409) =>
  errAsync(
    new EntityApiError(
      "POST",
      "/x",
      Object.assign(new Error("no"), { isAxiosError: true, response: { status, data: { details: { reason } } } })
    )
  );

const button = (name: string) => screen.queryByRole("button", { name });
const more = () => button("More");
const openMark = async () => {
  const user = userEvent.setup();
  await user.click(mark()!);
  return user;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.userId = "user-2";
  withdraw.mockReturnValue(okAsync(undefined));
});

describe("the requester's mark", () => {
  it("opens what was asked for, leaving the rest of the line as it is", async () => {
    renderHeader();
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.queryByText(TEXT)).not.toBeInTheDocument();
    await openMark();
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    expect(button("Change…")).toBeEnabled();
    expect(button("Withdraw")).toBeEnabled();
  });

  it("offers only Withdraw inside the notice period", async () => {
    render(<Header request={Some(createMockMoveRequest())} cancelled={false} now={START.minus({ hours: 23 })} />);
    await openMark();
    expect(button("Withdraw")).toBeEnabled();
    expect(button("Change…")).not.toBeInTheDocument();
  });

  it("isn't shown to someone who can't schedule, who sees the header unchanged", () => {
    h.userId = "user-1";
    const { container } = renderHeader();
    const html = container.innerHTML;
    const without = renderHeader(None);
    expect(without.container.innerHTML).toBe(html);
  });

  it.each<[string, Option<MoveRequest>, boolean]>([
    ["a cancelled session", Some(createMockMoveRequest()), true],
    ["no request", None, false],
  ])("isn't shown for %s", (_, request, cancelled) => {
    renderHeader(request, cancelled);
    expect(mark()).not.toBeInTheDocument();
  });

  it("returns focus to the mark when it's closed", async () => {
    renderHeader();
    const user = await openMark();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(mark()).toHaveFocus());
    expect(screen.queryByText(TEXT)).not.toBeInTheDocument();
  });

  it.each([
    ["closed", async () => mark()!.focus()],
    ["open", openMark],
  ])("goes when the start passes, moving focus to ⋯ (%s)", async (_, prepare) => {
    const { passStart } = renderHeader();
    await prepare();
    passStart();
    expect(mark()).not.toBeInTheDocument();
    expect(screen.queryByText(TEXT)).not.toBeInTheDocument();
    await waitFor(() => expect(more()).toHaveFocus());
  });

  it("leaves focus alone when it's elsewhere", () => {
    const { passStart } = renderHeader();
    button("Jim Hodapp")!.focus();
    passStart();
    expect(button("Jim Hodapp")).toHaveFocus();
  });
});

describe("Withdraw", () => {
  const clickWithdraw = async () => {
    const user = await openMark();
    await user.click(button("Withdraw")!);
  };

  it("withdraws, refreshes, and moves focus to ⋯", async () => {
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    expect(withdraw.mock.calls).toEqual([["session-1", "mr-1"]]);
    expect(h.success).toHaveBeenCalledWith("Request withdrawn");
    await waitFor(() => expect(more()).toHaveFocus());
  });

  it.each<[string, number, string[]]>([
    ["move_request_not_pending", 409, ["This request is no longer open."]],
    ["session_started", 409, ["This session has already started."]],
    // The page explains a cancelled session.
    ["cancelled", 410, []],
  ])("refreshes after a %s refusal", async (reason, status, messages) => {
    withdraw.mockReturnValue(refused(reason, status));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(h.error.mock.calls.flat()).toEqual(messages);
  });

  it("explains any other failure, and keeps the mark and its focus", async () => {
    withdraw.mockReturnValue(refused("boom"));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(h.error).toHaveBeenCalledWith("Couldn't withdraw your request · Try again"));
    await waitFor(() => expect(mark()).toHaveFocus());
    await openMark();
    expect(button("Withdraw")).toBeEnabled();
    expect(h.refresh).not.toHaveBeenCalled();
  });
});
