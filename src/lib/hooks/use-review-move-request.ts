"use client";

import type { DateTime } from "ts-luxon";
import { movedMessage } from "@/components/ui/dashboard/session-change-message";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { type RequestReview, useRequestReview } from "@/lib/hooks/use-request-review";
import { MOVE_REQUEST_RULES } from "@/lib/hooks/use-send-move-request";
import { type HeaderRequest, interruptionMessage, pendingRequest } from "@/lib/move-request";
import { participantName, participantOf } from "@/lib/participants";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSession, withRelationship } from "@/types/coaching-session";
import { None, Some } from "@/types/option";

interface ReviewMoveRequestInput {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  now: DateTime;
  zone: string;
  isCancelled: boolean;
}

/** The scheduler's review of a request to move a session. */
export function useReviewMoveRequest(input: ReviewMoveRequestInput): RequestReview<HeaderRequest> {
  const { session, relationship, zone } = input;
  const { focusMenu, focusMark } = useSessionHeaderControls();
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);

  return useRequestReview({
    rules: MOVE_REQUEST_RULES,
    nameOf: () => (userId) => {
      const person = userId.some ? participantOf(relationship, userId.val) : None;
      return person.some ? Some(participantName(person.val)) : None;
    },
    isOpen: ({ request }) => {
      const current = pendingRequest(input);
      return current.some && current.val.id === request.id;
    },
    interruptionMessage: ({ other }) => interruptionMessage(other.first_name, input),
    accept: ({ request }) => MoveRequestApi.accept(request.coaching_session_id, request.id),
    onAccepted: ({ request, other }) =>
      toast(movedMessage(participantName(other), sessionStartIn(request.requested_start, zone))),
    decline: ({ request }, note) => MoveRequestApi.decline(request.coaching_session_id, request.id, note),
    onPickAnother: () => {
      // The move dialog returns focus to what had it, and moving removes the mark.
      focusMenu();
      openMoveSession(withRelationship(session, relationship));
    },
    returnFocus: focusMark,
  });
}
