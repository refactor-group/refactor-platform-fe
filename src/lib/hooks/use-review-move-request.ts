"use client";

import { useEffect, useRef, useState } from "react";
import type { DateTime } from "ts-luxon";
import { movedMessage } from "@/components/ui/dashboard/session-change-message";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useSendMoveRequest } from "@/lib/hooks/use-send-move-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { type HeaderRequest, interruptionMessage, pendingRequest } from "@/lib/move-request";
import { participantName, participantOf } from "@/lib/participants";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { RequestAction } from "@/lib/request-sending";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSession, withRelationship } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import type { NameLookup } from "@/types/membership";
import { type Option, None, Some } from "@/types/option";

interface ReviewMoveRequestInput {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  now: DateTime;
  zone: string;
  isCancelled: boolean;
}

export interface OpenReview {
  reviewed: HeaderRequest;
  /** The answer being sent. */
  sending: Option<RequestAction>;
  onMove: () => void;
  onDecline: (note: Option<string>) => void;
  onPickAnother: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

interface ReviewMoveRequest {
  review: (request: HeaderRequest) => void;
  /** None while the dialog is closed. */
  open: Option<OpenReview>;
}

/** The scheduler's Review dialog. It holds the request it opened with, so an answer is only ever for what's on screen. */
export function useReviewMoveRequest(input: ReviewMoveRequestInput): ReviewMoveRequest {
  const { session, relationship, zone } = input;
  const refresh = useRefreshCoachingSessions();
  const [reviewed, setReviewed] = useState<Option<HeaderRequest>>(None);
  const [answered, setAnswered] = useState<Option<Id>>(None);
  const [interrupted, setInterrupted] = useState<Option<string>>(None);
  const close = () => setReviewed(None);
  const nameOf: NameLookup = (userId) => {
    const person = userId.some ? participantOf(relationship, userId.val) : None;
    return person.some ? Some(participantName(person.val)) : None;
  };
  const { sending, send } = useSendMoveRequest({ nameOf, refresh, onClose: close });
  const { focusMenu, focusMark } = useSessionHeaderControls();
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);
  const picking = useRef(false);

  // While an answer is on its way, a live update may well be its own result.
  if (reviewed.some && sending.none) {
    const current = pendingRequest(input);
    if (current.none || current.val.id !== reviewed.val.request.id) {
      setReviewed(None);
      setInterrupted(interruptionMessage(reviewed.val.other.first_name, input));
    }
  }
  useEffect(() => {
    if (interrupted.some) toast(interrupted.val);
  }, [interrupted]);

  const answer = ({ request, other }: HeaderRequest): Pick<OpenReview, "onMove" | "onDecline"> => ({
    onMove: () => {
      setAnswered(Some(request.id));
      send(
        RequestAction.Accept,
        () => MoveRequestApi.accept(request.coaching_session_id, request.id),
        () => toast(movedMessage(participantName(other), sessionStartIn(request.requested_start, zone)))
      );
    },
    onDecline: (note) => {
      setAnswered(Some(request.id));
      send(
        RequestAction.Decline,
        () => MoveRequestApi.decline(request.coaching_session_id, request.id, note),
        () => toast.success("Request declined")
      );
    },
  });

  return {
    // The mark outlasts an answer until its refetch lands, by when a new request may be here.
    review: (next) => {
      const answering = sending.some && answered.some && answered.val === next.request.id;
      if (!answering) setReviewed(Some(next));
    },
    open: reviewed.some
      ? Some({
          reviewed: reviewed.val,
          sending,
          ...answer(reviewed.val),
          onPickAnother: () => {
            picking.current = true;
            close();
          },
          onClose: close,
          onCloseAutoFocus: (event) => {
            event.preventDefault();
            if (!picking.current) return focusMark();
            picking.current = false;
            // The move dialog returns focus to what had it, and moving removes the mark.
            focusMenu();
            openMoveSession(withRelationship(session, relationship));
          },
        })
      : None,
  };
}
