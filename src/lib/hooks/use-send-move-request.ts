"use client";

import { type SendRequestInput, type SendRequestRules, useSendRequest } from "@/lib/hooks/use-send-request";
import { moveRequestFailedMessage } from "@/lib/move-request";
import { MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";

const { NotPending, SessionStarted, RequestedTimePassed } = MoveRequestFailure;

export const MOVE_REQUEST_RULES: SendRequestRules<MoveRequestFailure> = {
  noun: "move request",
  failureOf: moveRequestFailureOf,
  messageFor: moveRequestFailedMessage,
  closeOn: new Set([NotPending, SessionStarted]),
  refreshOn: new Set([NotPending, SessionStarted, RequestedTimePassed]),
};

export const useSendMoveRequest = (input: SendRequestInput<MoveRequestFailure>) =>
  useSendRequest(MOVE_REQUEST_RULES, input);
