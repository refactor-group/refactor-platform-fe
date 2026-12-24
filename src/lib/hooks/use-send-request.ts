"use client";

import { useRef, useState } from "react";
import type { ResultAsync } from "neverthrow";
import { type CancelReason, cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { AddBackPurpose } from "@/lib/api/membership-errors";
import { organizationArchivedMessage } from "@/lib/api/organization-errors";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import { RequestAction } from "@/lib/request-sending";
import { toast } from "@/lib/toast";
import type { EntityApiError } from "@/types/entity-api-error";
import { type NameLookup, notAMemberRefusalOf } from "@/types/membership";
import { type Option, None, Some } from "@/types/option";

/** How one kind of request explains and handles a refusal. */
export interface SendRequestRules<Failure> {
  /** Names it in the log. */
  noun: string;
  failureOf: (error: EntityApiError) => Failure;
  messageFor: (action: RequestAction, reason: Failure) => string;
  /** Trying again can't succeed. */
  closeOn: ReadonlySet<Failure>;
  refreshOn: ReadonlySet<Failure>;
}

export interface SendRequestInput<Failure> {
  nameOf: NameLookup;
  /** Another send waits for what this returns. */
  refresh: () => unknown;
  onClose?: () => void;
  onRefused?: (reason: Failure) => void;
  /** The session was cancelled; the session page's own banner says so. */
  onCancelled?: (reason: CancelReason) => void;
}

interface SendRequest {
  /** What is being sent. */
  sending: Option<RequestAction>;
  send: (action: RequestAction, call: () => ResultAsync<void, EntityApiError>, onSent: () => void) => void;
}

/** Sends one thing about a request at a time, and explains a refusal. */
export function useSendRequest<Failure>(
  { noun, failureOf, messageFor, closeOn, refreshOn }: SendRequestRules<Failure>,
  { nameOf, refresh, onClose = () => {}, onRefused = () => {}, onCancelled = () => {} }: SendRequestInput<Failure>
): SendRequest {
  const showNotAMember = useNotAMemberToast();
  const [sending, setSending] = useState<Option<RequestAction>>(None);
  const inFlight = useRef(false);

  const onFailed = (action: RequestAction, error: EntityApiError) => {
    const notAMember = notAMemberRefusalOf(error);
    if (notAMember.some) {
      showNotAMember(notAMember.val, AddBackPurpose.ScheduleSessions, nameOf);
      return onClose();
    }
    const archived = organizationArchivedMessage(error);
    if (archived !== null) {
      toast.error(archived);
      onClose();
      return refresh();
    }
    const cancelled = cancelReasonOf(error);
    if (cancelled.some) {
      onClose();
      onCancelled(cancelled.val);
      return refresh();
    }
    const reason = failureOf(error);
    // The error itself holds the note, so only its reason is logged.
    console.error(`Failed to ${action} a ${noun}:`, reason);
    toast.error(messageFor(action, reason));
    onRefused(reason);
    if (closeOn.has(reason)) onClose();
    if (refreshOn.has(reason)) return refresh();
  };

  const send: SendRequest["send"] = async (action, call, onSent) => {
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

export interface Withdrawal {
  withdrawing: boolean;
  withdraw: () => void;
}

export const withdrawalBy = (
  { sending, send }: SendRequest,
  call: () => ResultAsync<void, EntityApiError>,
  onWithdrawn = () => {}
): Withdrawal => ({
  withdrawing: sending.some,
  withdraw: () =>
    send(RequestAction.Withdraw, call, () => {
      onWithdrawn();
      toast.success("Request withdrawn");
    }),
});
