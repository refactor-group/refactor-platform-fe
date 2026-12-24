import { type ComponentPropsWithoutRef, forwardRef, useId } from "react";
import { cn } from "@/components/lib/utils";
import { participantName } from "@/lib/participants";
import { durationText } from "@/lib/scheduling-copy";
import { timeOfDay } from "@/lib/session-window";
import type { RequestCard } from "@/lib/week-grid/week-item";
import type { Id } from "@/types/general";
import { cardShape, type SessionCardLayout } from "./session-card";

export interface SessionRequestCardLook {
  card: RequestCard;
  layout: SessionCardLayout;
}

/** The card's element id, for returning focus to it. */
export const sessionRequestCardId = (requestId: Id) => `session-request-${requestId}`;

interface SessionRequestCardButtonProps extends SessionRequestCardLook, ComponentPropsWithoutRef<"button"> {
  /** Ends the accessible name. */
  status: string;
}

/** The look every session request shares; `children` go under "Session request". */
export const SessionRequestCardButton = forwardRef<HTMLButtonElement, SessionRequestCardButtonProps>(
  ({ card, layout, status, children, ...props }, ref) => {
    const { shown, start, dimmed } = card;
    const filteredOutId = useId();
    const time = timeOfDay(start);
    const length = durationText(shown.request.duration_minutes);
    const name = participantName(shown.other);
    return (
      <>
        <button
          ref={ref}
          id={sessionRequestCardId(shown.request.id)}
          type="button"
          aria-label={`${time}, ${length}, ${name}, session request, ${status}`}
          aria-describedby={dimmed ? filteredOutId : undefined}
          className={cn(
            cardShape(layout),
            // A pixel less padding than a session card, for the border.
            "w-full border border-dashed border-brand-border bg-card p-2.5 text-left",
            dimmed && "opacity-[.28]"
          )}
          {...props}
        >
          <span className="flex flex-wrap gap-x-1 text-xs tabular-nums text-muted-foreground">
            <span>{time}</span> <span className="whitespace-nowrap">· {length}</span>
          </span>
          <span className="max-w-full truncate text-[13px] font-semibold text-foreground">{name}</span>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-tiny font-medium text-brand">Session request</span>
            {children}
          </span>
        </button>
        {dimmed && (
          <span id={filteredOutId} hidden>
            Filtered out.
          </span>
        )}
      </>
    );
  }
);
SessionRequestCardButton.displayName = "SessionRequestCardButton";
