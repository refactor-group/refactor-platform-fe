"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import type { DateTime } from "ts-luxon";
import { useAnswerMoveRequest } from "@/lib/hooks/use-answer-move-request";
import { nothingFocused, useFocusHeaderButton } from "@/lib/hooks/use-keep-header-focus";
import {
  interruptionMessage,
  MoveRequestAnswer,
  type RequestToReview,
  reviewInterruption,
} from "@/lib/move-request";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSession, withRelationship } from "@/types/coaching-session";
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
  sending: Option<MoveRequestAnswer>;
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
  const [reviewed, setReviewed] = useState<Option<RequestToReview>>(None);
  const [interrupted, setInterrupted] = useState<Option<string>>(None);
  const close = () => setReviewed(None);
  const { sending, send } = useAnswerMoveRequest({ relationship, zone, onClose: close });
  const { pick, onCloseAutoFocus } = usePickAnotherTime(input);

  // While an answer is on its way, a live update may well be its own result.
  const interruption = reviewed.some && sending.none ? reviewInterruption(reviewed.val.request, input) : None;
  if (reviewed.some && interruption.some) {
    setReviewed(None);
    setInterrupted(interruptionMessage(interruption.val, reviewed.val.requester.first_name));
  }
  useEffect(() => {
    if (interrupted.some) toast(interrupted.val);
  }, [interrupted]);

  return {
    review: (request) => setReviewed(Some(request)),
    open: reviewed.some
      ? Some({
          reviewed: reviewed.val,
          sending,
          onMove: () => send(MoveRequestAnswer.Move, reviewed.val),
          onDecline: () => send(MoveRequestAnswer.Decline, reviewed.val),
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
