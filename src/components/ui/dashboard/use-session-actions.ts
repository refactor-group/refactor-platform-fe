"use client";

import { useCallback, useState } from "react";
import { DateTime } from "ts-luxon";
import { useRouter } from "next/navigation";
import { toast as sonnerToast } from "@/lib/toast";
import { copyCoachingSessionLinkWithToast } from "@/lib/session-link";
import { useResendInvite } from "@/components/ui/dashboard/use-resend-invite";
import { useEditSeries } from "@/components/ui/dashboard/use-edit-series";
import type { SeriesAction } from "@/components/ui/dashboard/series-action-dialogs";
import type { SessionActionDialogsProps } from "@/components/ui/dashboard/session-action-dialogs";
import { sessionRemovedMessage } from "@/components/ui/dashboard/session-change-message";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { useCoachingSessionMutation } from "@/lib/api/coaching-sessions";
import { useDeleteSessionAction } from "@/lib/hooks/use-delete-session-action";
import { SessionAction, type SessionRemoval, sessionRemovalFor } from "@/lib/session-actions";
import { sessionLocked } from "@/lib/week-grid/card";
import type { MoveScope } from "@/lib/scheduling";
import type { EnrichedCoachingSession } from "@/types/coaching-session";

export interface UseSessionActionsInput {
  userTimezone: string;
  onReschedule: (session: EnrichedCoachingSession, scope?: MoveScope) => void;
  onSessionsChanged: () => void;
  onSeriesMutated?: () => void;
}

export interface SessionActions {
  run: (action: SessionAction, session: EnrichedCoachingSession) => void;
  dialogs: SessionActionDialogsProps;
}

/** Runs a session's menu actions and owns the confirmation dialogs they open. */
export function useSessionActions({
  userTimezone,
  onReschedule,
  onSessionsChanged,
  onSeriesMutated,
}: UseSessionActionsInput): SessionActions {
  const router = useRouter();
  const userSession = useAuthStore((s) => s.userSession);
  const { currentOrganizationId } = useCurrentOrganization();
  const { relationships } = useCoachingRelationshipList(currentOrganizationId);

  const { delete: deleteSession } = useCoachingSessionMutation();
  const deleteAndSettle = useCallback(
    async (session: EnrichedCoachingSession, removal: SessionRemoval) => {
      await deleteSession(session.id);
      // The mutation's own invalidation misses the user-scoped session caches.
      onSessionsChanged();
      sonnerToast.success(sessionRemovedMessage(session, relationships, userSession.id, userTimezone, removal));
    },
    [deleteSession, onSessionsChanged, relationships, userSession.id, userTimezone]
  );
  const { request: requestDelete, dialog: deleteDialog } = useDeleteSessionAction({ userTimezone, deleteAndSettle });
  const resend = useResendInvite();
  const [seriesAction, setSeriesAction] = useState<SeriesAction>({ kind: "closed" });
  const editSeries = useEditSeries(userTimezone, onReschedule);

  const closeSeriesAction = useCallback(() => setSeriesAction({ kind: "closed" }), []);

  // A series change moves future sessions, so sibling cards refresh too.
  const handleSeriesMutated = useCallback(() => {
    onSessionsChanged();
    onSeriesMutated?.();
  }, [onSessionsChanged, onSeriesMutated]);

  const { requestResend } = resend;
  const run = useCallback(
    (action: SessionAction, session: EnrichedCoachingSession) => {
      const seriesId = session.coaching_session_series_id;
      switch (action) {
        case SessionAction.OpenSession:
          router.push(`/coaching-sessions/${session.id}`);
          return;
        case SessionAction.Reschedule:
          onReschedule(session);
          return;
        case SessionAction.ViewSeries:
          if (seriesId.some) setSeriesAction({ kind: "view", seriesId: seriesId.val });
          return;
        case SessionAction.EditSeries:
          editSeries(session);
          return;
        case SessionAction.ShareLink:
          void copyCoachingSessionLinkWithToast(session.id);
          return;
        case SessionAction.ResendInvite:
          requestResend(session);
          return;
        case SessionAction.DeleteSession:
          requestDelete(session, sessionRemovalFor(sessionLocked(session, DateTime.now(), userTimezone)));
          return;
        case SessionAction.DeleteSeries:
          if (seriesId.some) setSeriesAction({ kind: "delete", seriesId: seriesId.val });
          return;
        case SessionAction.RequestNewTime:
        case SessionAction.ScheduleNext:
        case SessionAction.StopRecording:
          return;
        default: {
          const _exhaustive: never = action;
          throw new Error(`Unhandled action: ${_exhaustive}`);
        }
      }
    },
    [router, onReschedule, editSeries, requestResend, requestDelete, userTimezone]
  );

  return {
    run,
    dialogs: {
      deleteSession: deleteDialog,
      resendInvite: resend.dialogProps,
      seriesAction: {
        action: seriesAction,
        userTimezone,
        relationships,
        viewerId: userSession?.id,
        onClose: closeSeriesAction,
        onMutated: handleSeriesMutated,
      },
    },
  };
}
