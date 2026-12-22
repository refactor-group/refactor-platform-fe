"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import type { DateTime } from "ts-luxon";
import { movedMessage } from "@/components/ui/dashboard/session-change-message";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { nothingFocused, useFocusHeaderButton } from "@/lib/hooks/use-keep-header-focus";
import { useSendMoveRequest } from "@/lib/hooks/use-send-move-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { interruptionMessage, MoveRequestAction, pendingRequest, type RequestToReview } from "@/lib/move-request";
import { participantName, participantOf } from "@/lib/participants";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSession, withRelationship } from "@/types/coaching-session";
import type { NameLookup } from "@/types/membership";
import { type Option, None, Some } from "@/types/option";

interface ReviewMoveRequestInput {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  now: DateTime;
  zone: string;
  isCancelled: boolean;
  /** The Review button, which focus returns to. */
  button: RefObject<HTMLButtonElement | null>;
}

export interface OpenReview {
  reviewed: RequestToReview;
  /** The answer being sent. */
  sending: Option<MoveRequestAction>;
  onMove: () => void;
  onDecline: () => void;
  onPickAnother: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

interface ReviewMoveRequest {
  review: (request: RequestToReview) => void;
  /** None while the dialog is closed. */
  open: Option<OpenReview>;
}

/** Opens the move dialog once Review has closed, so the two never fight over focus. */
function usePickAnotherTime({ session, relationship, button }: ReviewMoveRequestInput) {
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);
  const moveDialogOpen = useNewSessionDialogStore((s) => s.open.some);
  const focusHeader = useFocusHeaderButton(button);
  const picking = useRef(false);
  const wasOpen = useRef(moveDialogOpen);

  // The move dialog refocuses Review itself, unless the request was settled meanwhile.
  useEffect(() => {
    const closed = wasOpen.current && !moveDialogOpen;
    wasOpen.current = moveDialogOpen;
    if (!closed || !picking.current) return;
    picking.current = false;
    setTimeout(() => {
      if (nothingFocused()) focusHeader();
    });
  }, [moveDialogOpen, focusHeader]);

  return {
    pick: () => {
      picking.current = true;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      focusHeader();
      if (picking.current) openMoveSession(withRelationship(session, relationship));
    },
  };
}

/** The scheduler's Review dialog. It holds the request it opened with, so an answer is only ever for what's on screen. */
export function useReviewMoveRequest(input: ReviewMoveRequestInput): ReviewMoveRequest {
  const { relationship, zone } = input;
  const refresh = useRefreshCoachingSessions();
  const [reviewed, setReviewed] = useState<Option<RequestToReview>>(None);
  const [interrupted, setInterrupted] = useState<Option<string>>(None);
  const close = () => setReviewed(None);
  const nameOf: NameLookup = (userId) => {
    const person = userId.some ? participantOf(relationship, userId.val) : None;
    return person.some ? Some(participantName(person.val)) : None;
  };
  const { sending, send } = useSendMoveRequest({ nameOf, refresh, onClose: close });
  const { pick, onCloseAutoFocus } = usePickAnotherTime(input);

  // While an answer is on its way, a live update may well be its own result.
  if (reviewed.some && sending.none) {
    const current = pendingRequest(input);
    if (current.none || current.val.id !== reviewed.val.request.id) {
      setReviewed(None);
      setInterrupted(interruptionMessage(reviewed.val.requester.first_name, input));
    }
  }
  useEffect(() => {
    if (interrupted.some) toast(interrupted.val);
  }, [interrupted]);

  const answer = ({ request, requester }: RequestToReview): Pick<OpenReview, "onMove" | "onDecline"> => ({
    onMove: () =>
      send(
        MoveRequestAction.Accept,
        () => MoveRequestApi.accept(request.coaching_session_id, request.id),
        () => toast(movedMessage(participantName(requester), sessionStartIn(request.requested_start, zone)))
      ),
    onDecline: () =>
      send(
        MoveRequestAction.Decline,
        () => MoveRequestApi.decline(request.coaching_session_id, request.id),
        () => toast.success("Request declined")
      ),
  });

  return {
    review: (request) => setReviewed(Some(request)),
    open: reviewed.some
      ? Some({
          reviewed: reviewed.val,
          sending,
          ...answer(reviewed.val),
          onPickAnother: () => {
            pick();
            close();
          },
          onClose: close,
          onCloseAutoFocus,
        })
      : None,
  };
}
