"use client";

import { useRef } from "react";
import { ArrowRight } from "lucide-react";
import { useRefocusOnUnmount } from "@/lib/hooks/use-refocus-on-unmount";
import { PillTone, pillClass } from "./session-card";
import type { SessionRequestCardHandlers } from "./session-request-card";
import { SessionRequestCardButton, type SessionRequestCardLook } from "./session-request-card-button";

type SessionRequestCardReviewProps = SessionRequestCardLook & Pick<SessionRequestCardHandlers, "review" | "refocus">;

/** Someone's request for the viewer to answer: a button that opens Review. */
export function SessionRequestCardReview({ card, layout, review, refocus }: SessionRequestCardReviewProps) {
  const button = useRef<HTMLButtonElement>(null);
  useRefocusOnUnmount(button, refocus);
  const returnFocus = () => (button.current ? button.current.focus() : refocus());
  return (
    <SessionRequestCardButton
      ref={button}
      card={card}
      layout={layout}
      status="review"
      aria-haspopup="dialog"
      onClick={() => review({ ...card.shown, returnFocus })}
    >
      <span className="mt-auto flex pt-1">
        <span className={pillClass(PillTone.Neutral)}>
          Review
          <ArrowRight aria-hidden className="h-3 w-3" />
        </span>
      </span>
    </SessionRequestCardButton>
  );
}
