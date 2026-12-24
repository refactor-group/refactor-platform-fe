"use client";

import { movedMessage } from "@/components/ui/dashboard/session-change-message";
import type { CancelReason } from "@/lib/api/coaching-session-errors";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { type RequestReview, useRequestReview } from "@/lib/hooks/use-request-review";
import { MOVE_REQUEST_RULES } from "@/lib/hooks/use-send-move-request";
import {
  interruptionMessage,
  NO_LONGER_OPEN,
  pendingRequest,
  type SessionMoveRequest,
  type SessionStateInput,
} from "@/lib/move-request";
import { participantName, participantOf } from "@/lib/participants";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import { withRelationship } from "@/types/coaching-session";
import { None, type Option, Some } from "@/types/option";

interface ReviewMoveRequestInput {
  zone: string;
  /** The reviewed session as it is now; None once it's gone. */
  currentOf: (reviewed: SessionMoveRequest) => Option<SessionStateInput>;
  /** Focuses what the move dialog should return to. */
  focusForMove: () => void;
  returnFocus: () => void;
  onCancelled?: (reason: CancelReason) => void;
}

/** The scheduler's review of a request to move a session. */
export function useReviewMoveRequest(input: ReviewMoveRequestInput): RequestReview<SessionMoveRequest> {
  const { zone, currentOf, focusForMove, returnFocus, onCancelled } = input;
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);

  return useRequestReview({
    rules: MOVE_REQUEST_RULES,
    nameOf: ({ relationship }) => (userId) => {
      const person = userId.some ? participantOf(relationship, userId.val) : None;
      return person.some ? Some(participantName(person.val)) : None;
    },
    isOpen: (reviewed) => {
      const now = currentOf(reviewed);
      const pending = now.some ? pendingRequest(now.val) : None;
      return pending.some && pending.val.id === reviewed.request.id;
    },
    interruptionMessage: (reviewed) => {
      const now = currentOf(reviewed);
      return now.some ? interruptionMessage(reviewed.other.first_name, now.val) : Some(NO_LONGER_OPEN);
    },
    onCancelled,
    accept: ({ request }) => MoveRequestApi.accept(request.coaching_session_id, request.id),
    onAccepted: ({ request, other }) =>
      toast(movedMessage(participantName(other), sessionStartIn(request.requested_start, zone))),
    decline: ({ request }, note) => MoveRequestApi.decline(request.coaching_session_id, request.id, note),
    onPickAnother: (reviewed) => {
      const now = currentOf(reviewed);
      focusForMove();
      openMoveSession(withRelationship(now.some ? now.val.session : reviewed.session, reviewed.relationship));
    },
    returnFocus,
  });
}
