"use client";

import { type SendRequestInput, type SendRequestRules, useSendRequest } from "@/lib/hooks/use-send-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { coachingSessionRequestFailedMessage } from "@/lib/coaching-session-request";
import { CoachingSessionRequestFailure, coachingSessionRequestFailureOf } from "@/types/coaching-session-request";

const { NotPending, RequestedTimePassed } = CoachingSessionRequestFailure;

export const SESSION_REQUEST_RULES: SendRequestRules<CoachingSessionRequestFailure> = {
  noun: "session request",
  failureOf: coachingSessionRequestFailureOf,
  messageFor: coachingSessionRequestFailedMessage,
  closeOn: new Set([NotPending, RequestedTimePassed]),
  refreshOn: new Set([NotPending, RequestedTimePassed]),
};

export const useSendCoachingSessionRequest = (
  input: Omit<SendRequestInput<CoachingSessionRequestFailure>, "refresh">
) => useSendRequest(SESSION_REQUEST_RULES, { ...input, refresh: useRefreshCoachingSessions() });
