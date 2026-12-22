import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errAsync, okAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { SessionHeaderMetaLine } from "@/components/ui/coaching-sessions/session-header-meta-line";
import { SessionHeaderMenuRefProvider, useSessionHeaderMenuRef } from "@/lib/contexts/session-header-menu-context";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { EntityApiError } from "@/types/entity-api-error";
import { type MoveRequest, MoveRequestStatus } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import { createMockMoveRequest, createMockSession, mockParticipants } from "../../../test-utils";
import { RelationshipKind } from "@/types/coaching-relationship";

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
const LINE = "You asked to move this to Thu, Aug 20 at 3:00 PM";
const START = DateTime.fromISO("2026-08-20T19:00:00Z");
const [COACH] = mockParticipants("user-1", "user-2", RelationshipKind.Coaching);

function MoreButton() {
  return <button ref={useSessionHeaderMenuRef()}>More</button>;
}

interface HeaderProps {
  request: Option<MoveRequest>;
  cancelled: boolean;
  now?: DateTime;
}

function Header({ request, cancelled, now = START.minus({ hours: 30 }) }: HeaderProps) {
  const [current, setCurrent] = useState(request);
  h.refresh.mockImplementation(async () => setCurrent(None));
  return (
    <SessionHeaderMenuRefProvider>
      <SessionHeaderMetaLine
        session={createMockSession({ date: "2026-08-20T19:00:00", move_request: current })}
        other={COACH}
        otherPresent={false}
        state={{ kind: "idle" }}
        now={now}
        zone="America/Chicago"
        cancelled={cancelled}
        organizationId="org-1"
        relationshipId="rel-1"
      />
      <MoreButton />
    </SessionHeaderMenuRefProvider>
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

const withdrawButton = () => screen.queryByRole("button", { name: "Withdraw" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.userId = "user-2";
  withdraw.mockReturnValue(okAsync(undefined));
});

describe("the requester's line", () => {
  it("takes the state label's place while the request is open", () => {
    renderHeader();
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(withdrawButton()).toBeEnabled();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("isn't shown to the scheduler, who sees the header unchanged", () => {
    h.userId = "user-1";
    const { container } = renderHeader();
    expect(withdrawButton()).not.toBeInTheDocument();
    const html = container.innerHTML;
    const without = renderHeader(None);
    expect(without.container.innerHTML).toBe(html);
  });

  it.each<[string, Option<MoveRequest>, boolean]>([
    ["a declined request", Some(createMockMoveRequest({ status: MoveRequestStatus.Declined })), false],
    ["a cancelled session", Some(createMockMoveRequest()), true],
    ["no request", None, false],
  ])("isn't shown for %s", (_, request, cancelled) => {
    renderHeader(request, cancelled);
    expect(withdrawButton()).not.toBeInTheDocument();
  });

  it("goes when the start passes", () => {
    const { passStart } = renderHeader();
    passStart();
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });
});

describe("Withdraw", () => {
  const clickWithdraw = () => userEvent.setup().click(withdrawButton()!);
  const more = () => screen.getByRole("button", { name: "More" });

  it("withdraws, refreshes, and moves focus to ⋯", async () => {
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(withdrawButton()).not.toBeInTheDocument());
    expect(withdraw.mock.calls).toEqual([["session-1", "mr-1"]]);
    expect(h.success).toHaveBeenCalledWith("Request withdrawn");
    expect(more()).toHaveFocus();
  });

  it("moves focus to ⋯ when the focused button goes for another reason", () => {
    const { passStart } = renderHeader();
    withdrawButton()!.focus();
    passStart();
    expect(more()).toHaveFocus();
  });

  it("leaves focus alone when it's elsewhere", () => {
    const { passStart } = renderHeader();
    screen.getByRole("button", { name: "Jim Hodapp" }).focus();
    passStart();
    expect(screen.getByRole("button", { name: "Jim Hodapp" })).toHaveFocus();
  });

  it("refreshes when the request was already answered", async () => {
    withdraw.mockReturnValue(refused("move_request_not_pending"));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(withdrawButton()).not.toBeInTheDocument());
    expect(h.error).toHaveBeenCalledWith("This request was already answered.");
  });

  it("refreshes once the session has started", async () => {
    withdraw.mockReturnValue(refused("session_started"));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1));
    expect(h.error).toHaveBeenCalledWith("This session has already started.");
  });

  it("refreshes a cancelled session, leaving the page to explain it", async () => {
    withdraw.mockReturnValue(refused("cancelled", 410));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1));
    expect(h.error).not.toHaveBeenCalled();
  });

  it("explains any other failure, and keeps the button and its focus", async () => {
    withdraw.mockReturnValue(refused("boom"));
    renderHeader();
    await clickWithdraw();
    await waitFor(() => expect(h.error).toHaveBeenCalledWith("Couldn't withdraw your request · Try again"));
    await waitFor(() => expect(withdrawButton()).toBeEnabled());
    expect(withdrawButton()).toHaveFocus();
    expect(h.refresh).not.toHaveBeenCalled();
  });
});
