import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { SessionHeaderMoveRequest } from "@/components/ui/coaching-sessions/session-header-move-request";

const REQUESTED = DateTime.fromISO("2026-08-20T20:00:00Z", { zone: "utc" });

function renderRequester({ zone = "America/Chicago", withdrawing = false } = {}) {
  const onWithdraw = vi.fn();
  render(
    <SessionHeaderMoveRequest
      viewer={{ kind: "requester", withdrawing, onWithdraw }}
      requestedStart={REQUESTED}
      zone={zone}
    />
  );
  return onWithdraw;
}

describe("SessionHeaderMoveRequest", () => {
  it("tells the requester what they asked for, and lets them withdraw it", () => {
    const onWithdraw = renderRequester();
    expect(screen.getByText("You asked to move this to Thu, Aug 20 at 3:00 PM")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(onWithdraw).toHaveBeenCalledTimes(1);
  });

  it("tells the scheduler who asked, and hands out the Review button", () => {
    const onReview = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <SessionHeaderMoveRequest
        ref={ref}
        viewer={{ kind: "scheduler", requesterFirstName: "James", onReview }}
        requestedStart={REQUESTED}
        zone="America/Chicago"
      />
    );
    expect(screen.getByText("James asked to move this to Thu, Aug 20 at 3:00 PM")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Withdraw" })).not.toBeInTheDocument();
    const review = screen.getByRole("button", { name: "Review" });
    expect(ref.current).toBe(review);
    fireEvent.click(review);
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["America/New_York", "Thu, Aug 20 at 4:00 PM"],
    ["Asia/Tokyo", "Fri, Aug 21 at 5:00 AM"],
  ])("reads the time in %s", (zone, when) => {
    renderRequester({ zone });
    expect(screen.getByText(`You asked to move this to ${when}`)).toBeInTheDocument();
  });

  it("keeps the time on one line", () => {
    renderRequester();
    expect(screen.getByText(/^You asked/).textContent).toContain("3:00\u00a0PM");
  });

  it("holds Withdraw while it is being sent", () => {
    const onWithdraw = renderRequester({ withdrawing: true });
    const withdraw = screen.getByRole("button", { name: "Withdraw" });
    expect(withdraw).toBeDisabled();
    fireEvent.click(withdraw);
    expect(onWithdraw).not.toHaveBeenCalled();
  });
});
