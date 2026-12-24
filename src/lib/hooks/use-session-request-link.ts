"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Result } from "neverthrow";
import { useSearchParams } from "next/navigation";
import type { DateTime } from "ts-luxon";
import { CoachingSessionRequestApi } from "@/lib/api/coaching-session-requests";
import { isOpenFromAnother, type ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useReplaceSearchParams } from "@/lib/hooks/use-replace-search-params";
import { NO_LONGER_OPEN } from "@/lib/move-request";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { toast } from "@/lib/toast";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import { None } from "@/types/option";

const PARAM = "session_request";

/** A list the dashboard reads for the current organization. */
export interface ListRead {
  isLoading: boolean;
  isError: unknown;
  refresh: () => Promise<unknown>;
}

type LinkEnd = { kind: "found"; request: ShownCoachingSessionRequest } | { kind: "failed" } | { kind: "gone" };

type LinkStep =
  | { kind: "idle" }
  /** Looking for it in every organization. */
  | { kind: "finding"; id: Id }
  /** Its organization is selected, and `reads` may still be loading. */
  | { kind: "opening"; id: Id; organizationId: Id }
  /** It wasn't in `reads`, which may be older than the request. */
  | { kind: "rereading"; id: Id; organizationId: Id }
  | { kind: "reread"; id: Id; organizationId: Id }
  | { kind: "ended"; end: LinkEnd };

const IDLE: LinkStep = { kind: "idle" };
const FAILED: LinkStep = { kind: "ended", end: { kind: "failed" } };
const GONE: LinkStep = { kind: "ended", end: { kind: "gone" } };

const stepFor = (param: string | null): LinkStep => (param === null ? IDLE : { kind: "finding", id: param });

interface SessionRequestLinkInput {
  /** The current organization's requests waiting for the viewer's answer. */
  toReview: ShownCoachingSessionRequest[];
  now: DateTime;
  /** What `toReview` comes from. */
  reads: ListRead[];
  /** The requests being answered. A link to one of them is dropped, and any other waits. */
  answering: Id[];
  /** Another dialog is open, so the link waits. */
  held: boolean;
  onFound: (request: ShownCoachingSessionRequest) => void;
}

type Lists = Pick<SessionRequestLinkInput, "toReview" | "reads" | "answering" | "held"> & { currentOrganizationId: Id };

/** Where the current organization's lists take it; the same step while there's nothing to go on. */
function advance(step: LinkStep, { toReview, reads, answering, held, currentOrganizationId }: Lists): LinkStep {
  switch (step.kind) {
    case "idle":
    case "ended":
      return step;
    case "finding":
    case "opening":
    case "rereading":
    case "reread": {
      if (answering.includes(step.id)) return IDLE;
      if (held || step.kind === "finding") return step;
      // The user picked another organization meanwhile.
      if (step.organizationId !== currentOrganizationId) return IDLE;
      const request = toReview.find((shown) => shown.request.id === step.id);
      if (request) return { kind: "ended", end: { kind: "found", request } };
      if (step.kind === "rereading" || reads.some((read) => read.isLoading)) return step;
      if (reads.some((read) => read.isError)) return FAILED;
      return step.kind === "opening" ? { ...step, kind: "rereading" } : GONE;
    }
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Follows an email's link to a session request, selecting its organization first. */
export function useSessionRequestLink(input: SessionRequestLinkInput): { pending: boolean } {
  const { toReview, now, reads, answering, onFound } = input;
  const userId = useAuthStore((s) => s.userId);
  const { currentOrganizationId, setCurrentOrganizationId } = useCurrentOrganization();
  const replaceSearchParams = useReplaceSearchParams();
  const param = useSearchParams()?.get(PARAM) ?? null;
  const [seenParam, setSeenParam] = useState(param);
  const [step, setStep] = useState(() => stepFor(param));

  const held = input.held || answering.length > 0;
  const next = advance(step, { toReview, reads, answering, held, currentOrganizationId });
  if (param !== seenParam) {
    setSeenParam(param);
    // Removing the param leaves the link it came with going.
    if (param !== null) setStep(stepFor(param));
  } else if (next !== step) {
    setStep(next);
  }

  const removeParam = useEffectEvent(() => replaceSearchParams((params) => params.delete(PARAM)));
  useEffect(() => {
    if (param !== null) removeParam();
  }, [param]);

  const select = useEffectEvent((id: Id, result: Result<CoachingSessionRequest[], EntityApiError>) => {
    if (result.isErr()) return setStep(FAILED);
    const request = result.value.find((r) => r.id === id);
    if (!request || !isOpenFromAnother(request, userId, now)) return setStep(GONE);
    const organizationId = request.organization_id;
    // Not remembered, as for a session's page.
    if (organizationId !== currentOrganizationId) setCurrentOrganizationId(organizationId);
    setStep({ kind: "opening", id, organizationId });
  });
  const reread = useEffectEvent(() => Promise.all(reads.map((read) => read.refresh())));

  useEffect(() => {
    if (held) return;
    let current = true;
    if (step.kind === "finding" && userId) {
      CoachingSessionRequestApi.list(userId, None).then((result) => {
        if (current) select(step.id, result);
      });
    }
    if (step.kind === "rereading") {
      reread().then(() => {
        if (current) setStep({ ...step, kind: "reread" });
      });
    }
    return () => {
      current = false;
    };
  }, [step, userId, held]);

  const finish = useEffectEvent((end: LinkEnd) => {
    switch (end.kind) {
      case "found":
        return onFound(end.request);
      case "failed":
        return toast.error("Couldn't open the request · Try again");
      case "gone":
        return toast(NO_LONGER_OPEN);
      default: {
        const _exhaustive: never = end;
        throw new Error(`Unhandled end: ${JSON.stringify(_exhaustive)}`);
      }
    }
  });
  useEffect(() => {
    if (step.kind === "ended") finish(step.end);
  }, [step]);

  return { pending: step.kind !== "idle" && step.kind !== "ended" };
}
