import type { ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import type { ChangeRequest } from "@/lib/hooks/use-request-session";
import type { RequestCard } from "@/lib/week-grid/week-item";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Option } from "@/types/option";
import { SessionCardLayout } from "./session-card";
import { SessionRequestCardOwn } from "./session-request-card-own";
import { SessionRequestCardReview } from "./session-request-card-review";

export interface SessionRequestCardHandlers {
  /** None when that coach can't be asked any more. */
  changeFor: (request: CoachingSessionRequest) => Option<ChangeRequest>;
  /** A change is being sent. */
  sending: boolean;
  /** Opens Review. */
  review: (request: ShownCoachingSessionRequest) => void;
  /** Moves focus once the viewer's own card is gone. Must be stable. */
  refocus: () => void;
  /** As `refocus`, once a reviewed card is gone. */
  refocusReviewed: () => void;
}

interface SessionRequestCardProps extends SessionRequestCardHandlers {
  card: RequestCard;
  layout?: SessionCardLayout;
}

/** A request waiting for an answer: the viewer's own, or one to review. */
export function SessionRequestCard({
  card,
  layout = SessionCardLayout.Grid,
  changeFor,
  sending,
  review,
  refocus,
  refocusReviewed,
}: SessionRequestCardProps) {
  const { kind } = card.shown;
  switch (kind) {
    case "waiting":
      return <SessionRequestCardOwn card={card} layout={layout} changeFor={changeFor} sending={sending} refocus={refocus} />;
    case "toReview":
      return <SessionRequestCardReview card={card} layout={layout} review={review} refocusReviewed={refocusReviewed} />;
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unhandled request: ${_exhaustive}`);
    }
  }
}
