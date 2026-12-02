"use client";

import { useCallback } from "react";
import { toast } from "@/lib/toast";
import {
  TranscriptSuggestionApi,
  type SuggestionFailure,
} from "@/lib/api/transcript-suggestions";
import { AddBackPurpose, notAMemberMessage } from "@/lib/api/membership-errors";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import type { NameLookup } from "@/types/membership";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import {
  AcceptAs,
  type Acceptance,
  type Accepted,
  type ActionSuggestion,
} from "@/types/transcript-suggestion";

export type SuggestionOp = "accept" | "dismiss" | "restore";

export function suggestionFailureMessage(op: SuggestionOp, f: SuggestionFailure): string {
  switch (f.kind) {
    case "no_longer_pending":
      return "Someone already handled this suggestion";
    case "not_a_member":
      return notAMemberMessage(AddBackPurpose.AssignActions, None, false);
    case "forbidden":
      return "Only your coach can change this suggestion";
    case "not_found":
      return "This suggestion is no longer available";
    case "invalid":
      return `Couldn't ${op} the suggestion · Check it and try again`;
    case "unreadable_reply":
      return "Couldn't confirm that went through · Showing the latest";
    case "network":
      return `Couldn't ${op} the suggestion · Check your connection and try again`;
    case "unexpected":
      return `Couldn't ${op} the suggestion`;
    default: {
      const _exhaustive: never = f;
      throw new Error(`Unhandled suggestion failure: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** True when the failure means the local suggestion list is out of date. */
function isStale(f: SuggestionFailure): boolean {
  return f.kind === "no_longer_pending" || f.kind === "forbidden" || f.kind === "not_found";
}

export interface UseSuggestionReviewArgs {
  coachingSessionId: Id;
  refreshSuggestions: () => void;
  refreshActions: () => void;
  refreshAgreements: () => void;
  /** Called after an accept creates an action linked to a goal. */
  refreshGoalProgress?: () => void;
  nameOf: NameLookup;
}

export function useSuggestionReview({
  coachingSessionId,
  refreshSuggestions,
  refreshActions,
  refreshAgreements,
  refreshGoalProgress,
  nameOf,
}: UseSuggestionReviewArgs) {
  const showNotAMember = useNotAMemberToast();
  const reportFailure = useCallback(
    (op: SuggestionOp, f: SuggestionFailure) => {
      if (f.kind === "not_a_member") {
        showNotAMember(f.refusal, AddBackPurpose.AssignActions, nameOf);
        return;
      }
      toast.error(suggestionFailureMessage(op, f));
      if (isStale(f)) refreshSuggestions();
      // The server may have created either kind, so every list it could touch refreshes.
      if (f.kind === "unreadable_reply") {
        refreshSuggestions();
        refreshActions();
        refreshAgreements();
      }
    },
    [refreshSuggestions, refreshActions, refreshAgreements, showNotAMember, nameOf]
  );

  const accept = useCallback(
    async (s: ActionSuggestion, acceptance: Acceptance): Promise<Option<Accepted>> => {
      const result = await TranscriptSuggestionApi.accept(coachingSessionId, s.id, acceptance);
      if (result.isErr()) {
        reportFailure("accept", result.error);
        return None;
      }
      refreshSuggestions();
      const accepted = result.value;
      switch (accepted.type) {
        case AcceptAs.Action:
          refreshActions();
          if (accepted.action.goal_id.some) refreshGoalProgress?.();
          break;
        case AcceptAs.Agreement:
          refreshAgreements();
          // The agreements list is in another section, so say where it went.
          toast.success("Added to agreements");
          break;
        default: {
          const _exhaustive: never = accepted;
          throw new Error(`Unhandled accept result: ${JSON.stringify(_exhaustive)}`);
        }
      }
      return Some(accepted);
    },
    [
      coachingSessionId,
      refreshSuggestions,
      refreshActions,
      refreshAgreements,
      refreshGoalProgress,
      reportFailure,
    ]
  );

  const dismiss = useCallback(
    async (s: ActionSuggestion): Promise<boolean> => {
      const result = await TranscriptSuggestionApi.dismiss(coachingSessionId, s.id);
      if (result.isErr()) {
        reportFailure("dismiss", result.error);
        return false;
      }
      refreshSuggestions();
      return true;
    },
    [coachingSessionId, refreshSuggestions, reportFailure]
  );

  const restore = useCallback(
    async (s: ActionSuggestion): Promise<boolean> => {
      const result = await TranscriptSuggestionApi.restore(coachingSessionId, s.id);
      if (result.isErr()) {
        reportFailure("restore", result.error);
        return false;
      }
      refreshSuggestions();
      return true;
    },
    [coachingSessionId, refreshSuggestions, reportFailure]
  );

  return { accept, dismiss, restore };
}
