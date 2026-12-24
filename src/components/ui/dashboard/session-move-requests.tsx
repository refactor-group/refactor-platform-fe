"use client";

import type { DateTime } from "ts-luxon";
import { MoveRequestReview } from "@/components/ui/coaching-sessions/move-request-review";
import { useMarkRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import type { SessionMoveRequestsModel } from "@/lib/hooks/use-session-move-requests";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { dashboardRequestMessage, headerRequestKey, type SessionMoveRequest } from "@/lib/move-request";
import { Some } from "@/types/option";

interface SessionMoveRequestsProps extends SessionMoveRequestsModel {
  now: DateTime;
  /** Another dialog is open, so the messages wait. */
  held: boolean;
}

/** The dashboard's messages about moving sessions: requests to review, and answers to the viewer's own. */
export function SessionMoveRequests({ requests, review, open, reviewing, now, held }: SessionMoveRequestsProps) {
  const zone = useUserTimezone();
  return (
    <>
      {requests.map((current) => (
        <MoveRequestMessage
          key={headerRequestKey(current)}
          current={current}
          zone={zone}
          held={held || reviewing}
          onReview={() => review(current)}
        />
      ))}
      {open.some && <MoveRequestReview {...open.val} now={now} zone={zone} />}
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
