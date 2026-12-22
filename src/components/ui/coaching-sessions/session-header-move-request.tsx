import { forwardRef } from "react";
import type { DateTime } from "ts-luxon";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/lib/utils";
import { askedToMoveLine } from "@/lib/move-request";

// 44px tap target below 900px around the 28px control.
const COMPACT =
  "relative h-7 shrink-0 before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] modal:before:hidden";

type MoveRequestViewer =
  | { kind: "requester"; withdrawing: boolean; onWithdraw: () => void }
  | { kind: "scheduler"; requesterFirstName: string; onReview: () => void };

interface SessionHeaderMoveRequestProps {
  viewer: MoveRequestViewer;
  requestedStart: DateTime;
  zone: string;
}

/** Takes the state label's place while a request to move the session is open. The ref is its button. */
export const SessionHeaderMoveRequest = forwardRef<HTMLButtonElement, SessionHeaderMoveRequestProps>(
  ({ viewer, requestedStart, zone }, ref) => {
    const asker = viewer.kind === "requester" ? "You" : viewer.requesterFirstName;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-item text-ink-2">
        <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">
          {askedToMoveLine(asker, requestedStart.setZone(zone))}
        </span>
        <ViewerAction ref={ref} viewer={viewer} />
      </div>
    );
  }
);
SessionHeaderMoveRequest.displayName = "SessionHeaderMoveRequest";

const ViewerAction = forwardRef<HTMLButtonElement, { viewer: MoveRequestViewer }>(({ viewer }, ref) => {
  switch (viewer.kind) {
    case "requester":
      return (
        <Button
          ref={ref}
          variant="tertiary"
          size={null}
          className={COMPACT}
          disabled={viewer.withdrawing}
          onClick={viewer.onWithdraw}
        >
          Withdraw
        </Button>
      );
    case "scheduler":
      return (
        <Button
          ref={ref}
          variant="secondary"
          size={null}
          className={cn(COMPACT, "px-3")}
          aria-haspopup="dialog"
          onClick={viewer.onReview}
        >
          Review
        </Button>
      );
    default: {
      const _exhaustive: never = viewer;
      throw new Error(`Unhandled viewer: ${JSON.stringify(_exhaustive)}`);
    }
  }
});
ViewerAction.displayName = "ViewerAction";
