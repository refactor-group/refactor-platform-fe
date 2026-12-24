"use client";

import { useEffect, useRef, useState } from "react";
import type { ResultAsync } from "neverthrow";
import type { CancelReason } from "@/lib/api/coaching-session-errors";
import { type SendRequestRules, useSendRequest } from "@/lib/hooks/use-send-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { RequestAction } from "@/lib/request-sending";
import { toast } from "@/lib/toast";
import type { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { NameLookup } from "@/types/membership";
import { type Option, None, Some } from "@/types/option";

type Call = ResultAsync<void, EntityApiError>;

/** How one kind of request is reviewed. */
interface RequestReviewInput<Reviewed, Failure> {
  rules: SendRequestRules<Failure>;
  nameOf: (reviewed: Reviewed) => NameLookup;
  /** Whether it still waits for an answer. */
  isOpen: (reviewed: Reviewed) => boolean;
  /** Why Review closed itself; None when something else explains it. */
  interruptionMessage: (reviewed: Reviewed) => Option<string>;
  /** An answer found the session cancelled. */
  onCancelled?: (reason: CancelReason) => void;
  accept: (reviewed: Reviewed) => Call;
  onAccepted: (reviewed: Reviewed) => void;
  decline: (reviewed: Reviewed, note: Option<string>) => Call;
  /** Runs once Review has closed, in place of `returnFocus`. */
  onPickAnother: (reviewed: Reviewed) => void;
  returnFocus: (reviewed: Reviewed) => void;
}

export interface OpenReview<Reviewed> {
  reviewed: Reviewed;
  /** The answer being sent. */
  sending: Option<RequestAction>;
  onAccept: () => void;
  onDecline: (note: Option<string>) => void;
  onPickAnother: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

export interface RequestReview<Reviewed> {
  review: (request: Reviewed) => void;
  /** None while the dialog is closed. */
  open: Option<OpenReview<Reviewed>>;
  /** The requests still being answered, which can outlast the dialog. */
  answering: Id[];
}

type Shown<Reviewed> = { kind: "none" } | { kind: "open" | "closing"; reviewed: Reviewed };

/** The scheduler's Review dialog. It holds the request it opened with, so an answer is only ever for what's on screen. */
export function useRequestReview<Reviewed extends { request: { id: Id } }, Failure>(
  input: RequestReviewInput<Reviewed, Failure>
): RequestReview<Reviewed> {
  const [shown, setShown] = useState<Shown<Reviewed>>({ kind: "none" });
  const reviewed = shown.kind === "open" ? Some(shown.reviewed) : None;
  const [answered, setAnswered] = useState<Option<Id>>(None);
  const [interrupted, setInterrupted] = useState<Option<string>>(None);
  const close = () => setShown((now) => (now.kind === "open" ? { ...now, kind: "closing" } : now));
  const { sending, send } = useSendRequest(input.rules, {
    nameOf: (userId) => (reviewed.some ? input.nameOf(reviewed.val)(userId) : None),
    refresh: useRefreshCoachingSessions(),
    onClose: close,
    onCancelled: input.onCancelled,
  });
  const picking = useRef(false);

  // While an answer is on its way, a live update may well be its own result.
  if (reviewed.some && sending.none && !input.isOpen(reviewed.val)) {
    close();
    setInterrupted(input.interruptionMessage(reviewed.val));
  }
  useEffect(() => {
    if (interrupted.some) toast(interrupted.val);
  }, [interrupted]);
  useEffect(() => {
    if (shown.kind !== "closing") return;
    // Runs after the dialog's onCloseAutoFocus, which never comes if it closed before mounting.
    const timer = setTimeout(() => setShown((now) => (now.kind === "closing" ? { kind: "none" } : now)));
    return () => clearTimeout(timer);
  }, [shown.kind]);

  const answer = (action: RequestAction, { request }: Reviewed, call: () => Call, onSent: () => void) => {
    setAnswered(Some(request.id));
    send(action, call, onSent);
  };
  const answersTo = (current: Reviewed): Pick<OpenReview<Reviewed>, "onAccept" | "onDecline"> => ({
    onAccept: () =>
      answer(RequestAction.Accept, current, () => input.accept(current), () => input.onAccepted(current)),
    onDecline: (note) =>
      answer(RequestAction.Decline, current, () => input.decline(current, note), () => toast.success("Request declined")),
  });

  return {
    // What opens Review outlasts an answer until its refetch lands, by when a new request may be here.
    review: (next) => {
      const answering = sending.some && answered.some && answered.val === next.request.id;
      if (!answering) setShown({ kind: "open", reviewed: next });
    },
    open: reviewed.some
      ? Some({
          reviewed: reviewed.val,
          sending,
          ...answersTo(reviewed.val),
          onPickAnother: () => {
            picking.current = true;
            close();
          },
          onClose: close,
          onCloseAutoFocus: (event) => {
            event.preventDefault();
            if (!picking.current) return input.returnFocus(reviewed.val);
            picking.current = false;
            input.onPickAnother(reviewed.val);
          },
        })
      : None,
    answering: [
      ...(shown.kind === "none" ? [] : [shown.reviewed.request.id]),
      ...(sending.some && answered.some ? [answered.val] : []),
    ],
  };
}
