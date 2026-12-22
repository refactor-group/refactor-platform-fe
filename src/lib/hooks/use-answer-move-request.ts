"use client";

import { useRef, useState } from "react";
import { movedMessage } from "@/components/ui/dashboard/session-change-message";
import { cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { AddBackPurpose } from "@/lib/api/membership-errors";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { answerFailedMessage, MoveRequestAnswer, type RequestToReview } from "@/lib/move-request";
import { participantName, participantOf } from "@/lib/participants";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type NameLookup, notAMemberRefusalOf } from "@/types/membership";
import { MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";

interface AnswerMoveRequestInput {
  relationship: CoachingRelationshipWithUserNames;
  zone: string;
  onClose: () => void;
}

interface AnswerMoveRequest {
  /** The answer being sent. */
  sending: Option<MoveRequestAnswer>;
  send: (answer: MoveRequestAnswer, reviewed: RequestToReview) => void;
}

/** The request can no longer be answered at all. */
const SETTLED: ReadonlySet<MoveRequestFailure> = new Set([
  MoveRequestFailure.NotPending,
  MoveRequestFailure.SessionStarted,
]);

function post(answer: MoveRequestAnswer, { request }: RequestToReview) {
  const call = answer === MoveRequestAnswer.Move ? MoveRequestApi.accept : MoveRequestApi.decline;
  return call(request.coaching_session_id, request.id);
}

function confirmAnswer(answer: MoveRequestAnswer, { request, requester }: RequestToReview, zone: string) {
  switch (answer) {
    case MoveRequestAnswer.Move:
      toast(movedMessage(participantName(requester), sessionStartIn(request.requested_start, zone)));
      return;
    case MoveRequestAnswer.Decline:
      toast.success("Request declined");
      return;
    default: {
      const _exhaustive: never = answer;
      throw new Error(`Unhandled move request answer: ${_exhaustive}`);
    }
  }
}

/** Sends the scheduler's answer to a request, one at a time. */
export function useAnswerMoveRequest({ relationship, zone, onClose }: AnswerMoveRequestInput): AnswerMoveRequest {
  const refresh = useRefreshCoachingSessions();
  const showNotAMember = useNotAMemberToast();
  const [sending, setSending] = useState<Option<MoveRequestAnswer>>(None);
  const inFlight = useRef(false);

  const nameOf: NameLookup = (userId) => {
    const person = userId.some ? participantOf(relationship, userId.val) : None;
    return person.some ? Some(participantName(person.val)) : None;
  };

  const onFailed = (answer: MoveRequestAnswer, error: unknown) => {
    const notAMember = notAMemberRefusalOf(error);
    if (notAMember.some) {
      showNotAMember(notAMember.val, AddBackPurpose.ScheduleSessions, nameOf);
      return onClose();
    }
    if (cancelReasonOf(error).some) {
      // The refetch answers 410 too, and the page's own banner explains it.
      onClose();
      return refresh();
    }
    const reason = moveRequestFailureOf(error);
    console.error(`Failed to answer a move request (${answer}):`, reason);
    toast.error(answerFailedMessage(answer, reason));
    if (SETTLED.has(reason)) onClose();
    if (SETTLED.has(reason) || reason === MoveRequestFailure.RequestedTimePassed) refresh();
  };

  const send = (answer: MoveRequestAnswer, reviewed: RequestToReview) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(Some(answer));
    const settled = () => {
      inFlight.current = false;
      setSending(None);
    };
    void post(answer, reviewed).match(
      () => {
        settled();
        onClose();
        confirmAnswer(answer, reviewed, zone);
        refresh();
      },
      (error) => {
        settled();
        onFailed(answer, error);
      }
    );
  };

  return { sending, send };
}
