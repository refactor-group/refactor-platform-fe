"use client";

import type { DateTime } from "ts-luxon";
import { MoveRequestReview } from "@/components/ui/coaching-sessions/move-request-review";
import { useMarkRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useReviewMoveRequest } from "@/lib/hooks/use-review-move-request";
import { useSessionMoveRequests } from "@/lib/hooks/use-session-move-requests";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { dashboardRequestMessage, headerRequestKey, type SessionMoveRequest } from "@/lib/move-request";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { Id } from "@/types/general";
import { None, type Option, Some } from "@/types/option";

interface SessionMoveRequestsProps {
  organizationId: Option<Id>;
  relationships: CoachingRelationshipWithUserNames[];
  now: DateTime;
  /** Focuses something that stays once a message or dialog closes. */
  returnFocus: () => void;
}

/** The dashboard's messages about moving sessions: requests to review, and answers to the viewer's own. */
export function SessionMoveRequests({ organizationId, relationships, now, returnFocus }: SessionMoveRequestsProps) {
  const zone = useUserTimezone();
  const { sessions, requests } = useSessionMoveRequests({ organizationId, relationships, now });
  const latest = ({ session: { id } }: SessionMoveRequest) => sessions.find((s) => s.id === id);
  const { review, open } = useReviewMoveRequest({
    zone,
    currentOf: (reviewed) => {
      const session = latest(reviewed);
      return session ? Some({ session, now, isCancelled: false }) : None;
    },
    focusForMove: returnFocus,
    returnFocus,
  });
  return (
    <>
      {requests.map((current) => (
        <MoveRequestMessage
          key={headerRequestKey(current)}
          current={current}
          zone={zone}
          held={open.some}
          onReview={() => review(current)}
        />
      ))}
      {open.some && (
        <MoveRequestReview
          {...open.val}
          session={latest(open.val.reviewed) ?? open.val.reviewed.session}
          now={now}
          zone={zone}
        />
      )}
    </>
  );
}

interface MoveRequestMessageProps {
  current: SessionMoveRequest;
  zone: string;
  held: boolean;
  onReview: () => void;
}

function MoveRequestMessage({ current, zone, held, onReview }: MoveRequestMessageProps) {
  const markSeen = useMarkRequestSeen();
  const toReview = current.kind === "toReview";
  const closeMessage = useRequestMessage({
    message: Some(dashboardRequestMessage(current, zone)),
    action: toReview
      ? {
          label: "Review",
          onClick: () => {
            closeMessage();
            onReview();
          },
        }
      : { label: "OK", onClick: () => markSeen(current.request) },
    held,
  });
  return null;
}
