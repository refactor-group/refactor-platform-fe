"use client";

import { useCallback, useMemo, useState } from "react";
import { DateTime } from "ts-luxon";
import { toast } from "@/lib/toast";
import type { DeleteSessionDialogProps } from "@/components/ui/dashboard/delete-session-dialog";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { hasSessionContent } from "@/lib/api/coaching-session-errors";
import { SessionRemoval, sessionRemovalFor } from "@/lib/session-actions";
import { getSessionParticipantInfo } from "@/lib/utils/session";
import { sessionLocked } from "@/lib/week-grid/card";
import type { EnrichedCoachingSession } from "@/types/coaching-session";

/**
 * Models the only legal states of the delete-confirmation flow, so the type
 * system rejects `deleting` with no session.
 */
type DeleteDialogState =
  | { kind: "closed" }
  | { kind: "pending"; session: EnrichedCoachingSession; removal: SessionRemoval }
  | { kind: "deleting"; session: EnrichedCoachingSession; removal: SessionRemoval };

export interface UseDeleteSessionActionInput {
  userTimezone: string;
  /** Deletes the session and settles the caller's state; a rejection shows the failure toast. */
  deleteAndSettle: (session: EnrichedCoachingSession, removal: SessionRemoval) => Promise<void>;
}

export interface DeleteSessionAction {
  request: (session: EnrichedCoachingSession) => void;
  dialog: DeleteSessionDialogProps;
}

function removalVerb(removal: SessionRemoval): string {
  switch (removal) {
    case SessionRemoval.Cancel:
      return "cancel";
    case SessionRemoval.Remove:
      return "remove";
    default: {
      const _exhaustive: never = removal;
      throw new Error(`Unhandled removal: ${_exhaustive}`);
    }
  }
}

export function removalFailedMessage(removal: SessionRemoval, error: unknown): string {
  const next = hasSessionContent(error) ? "It has notes, actions or agreements" : "Try again";
  return `Couldn't ${removalVerb(removal)} the session · ${next}`;
}

/** Cancel or Remove a session behind the shipped confirmation. */
export function useDeleteSessionAction({ userTimezone, deleteAndSettle }: UseDeleteSessionActionInput): DeleteSessionAction {
  const userSession = useAuthStore((s) => s.userSession);
  const [state, setState] = useState<DeleteDialogState>({ kind: "closed" });

  const participantName = useMemo(() => {
    if (state.kind === "closed" || !userSession) return "";
    const info = getSessionParticipantInfo(state.session, userSession.id);
    return info?.participantName ?? "Unknown";
  }, [state, userSession]);

  const request = useCallback(
    (session: EnrichedCoachingSession) =>
      setState({
        kind: "pending",
        session,
        removal: sessionRemovalFor(sessionLocked(session, DateTime.now(), userTimezone)),
      }),
    [userTimezone]
  );

  const cancel = useCallback(() => setState({ kind: "closed" }), []);

  const confirm = useCallback(async () => {
    if (state.kind !== "pending") return;
    const { session, removal } = state;
    setState({ kind: "deleting", session, removal });
    try {
      await deleteAndSettle(session, removal);
    } catch (err) {
      console.error("Failed to delete coaching session:", err);
      toast.error(removalFailedMessage(removal, err));
    }
    setState({ kind: "closed" });
  }, [state, deleteAndSettle]);

  return {
    request,
    dialog: {
      session: state.kind === "closed" ? undefined : state.session,
      removal: state.kind === "closed" ? SessionRemoval.Cancel : state.removal,
      participantName,
      userTimezone,
      isDeleting: state.kind === "deleting",
      onCancel: cancel,
      onConfirm: confirm,
    },
  };
}
