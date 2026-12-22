"use client";

import { useRef, useState } from "react";
import type { ResultAsync } from "neverthrow";
import { cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { AddBackPurpose } from "@/lib/api/membership-errors";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import { failedMessage, type MoveRequestAction } from "@/lib/move-request";
import { toast } from "@/lib/toast";
import type { EntityApiError } from "@/types/entity-api-error";
import { type NameLookup, notAMemberRefusalOf } from "@/types/membership";
import { MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";

interface SendMoveRequestInput {
  nameOf: NameLookup;
  /** Another send waits for what this returns. */
  refresh: () => unknown;
  onClose?: () => void;
  onRefused?: (reason: MoveRequestFailure) => void;
}

interface SendMoveRequest {
  /** What is being sent. */
  sending: Option<MoveRequestAction>;
  send: (action: MoveRequestAction, call: () => ResultAsync<void, EntityApiError>, onSent: () => void) => void;
}

/** Trying again can't succeed. */
const SETTLED: ReadonlySet<MoveRequestFailure> = new Set([
  MoveRequestFailure.NotPending,
  MoveRequestFailure.SessionStarted,
]);

/** Sends one thing about a move request at a time, and explains a refusal. */
export function useSendMoveRequest({
  nameOf,
  refresh,
  onClose = () => {},
  onRefused = () => {},
}: SendMoveRequestInput): SendMoveRequest {
  const showNotAMember = useNotAMemberToast();
  const [sending, setSending] = useState<Option<MoveRequestAction>>(None);
  const inFlight = useRef(false);

  const onFailed = (action: MoveRequestAction, error: EntityApiError) => {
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
    // The error itself holds the note, so only its reason is logged.
    console.error(`Failed to ${action} a move request:`, reason);
    toast.error(failedMessage(action, reason));
    onRefused(reason);
    if (SETTLED.has(reason)) onClose();
    if (SETTLED.has(reason) || reason === MoveRequestFailure.RequestedTimePassed) return refresh();
  };

  const send: SendMoveRequest["send"] = async (action, call, onSent) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(Some(action));
    try {
      const result = await call();
      if (result.isErr()) {
        await onFailed(action, result.error);
        return;
      }
      onClose();
      onSent();
      await refresh();
    } finally {
      inFlight.current = false;
      setSending(None);
    }
  };

  return { sending, send };
}
