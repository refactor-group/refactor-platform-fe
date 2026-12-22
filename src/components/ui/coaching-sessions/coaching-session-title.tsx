"use client";

import { useEffect, useState } from "react";
import type { FC } from "react";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useGoalsBySession } from "@/lib/api/goals";
import { useCoachingSessionTopicList } from "@/lib/api/coaching-session-topics";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import {
  coachingSessionTitle,
  COACHING_SESSION_TITLE_PLACEHOLDER,
} from "@/types/coaching-session-title";
import { Some, None, type Option } from "@/types/option";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { otherParticipantOf } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { toast as sonnerToast } from "@/lib/toast";
import { useEditorCache } from "./editor-cache-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import { EditableSessionTitle } from "./editable-session-title";
import { SessionHeaderMetaLine } from "./session-header-meta-line";
import { isForbiddenError, PERMISSION_DENIED_MESSAGE } from "@/types/general";

// Holds the title and line's height until the session and relationship load.
const SessionHeaderPlaceholder: FC = () => (
  <div aria-hidden="true" data-session-header-placeholder>
    <div className="min-h-[32.5px]" />
    <div className="mt-2.5 min-h-14 md:min-h-7" />
  </div>
);

const CoachingSessionTitle: FC = () => {
  const zone = useUserTimezone();
  const userId = useAuthStore((s) => s.userId);

  const { currentCoachingSession, loadedCoachingSession, refresh } = useCurrentCoachingSession();
  const { currentCoachingRelationship } = useCurrentCoachingRelationship();
  const { currentOrganizationId } = useCurrentOrganization();
  const sessionId = currentCoachingSession?.id ?? "";
  const { goals } = useGoalsBySession(sessionId || null);
  const { topics } = useCoachingSessionTopicList(sessionId);
  const { presenceState } = useEditorCache();
  const isCancelled = useIsCoachingSessionCancelled();
  const { state, now } = useCoachingSessionCountdown();

  const session = currentCoachingSession;
  const relationship = currentCoachingRelationship;

  // Optimistic override: while a save is in flight, show the just-saved title
  // immediately instead of letting the display fall back to the stale server
  // value during the PUT + refetch window (which caused a new→old→new flash).
  const [save, setSave] = useState<
    { kind: "idle" } | { kind: "saving"; title: Option<string> }
  >({ kind: "idle" });
  const effectiveTitle =
    save.kind === "saving" ? save.title : session?.title ?? None;

  // An untitled session shows the "Untitled" placeholder here (default
  // fallback) — never an empty heading or browser tab.
  const fallback = coachingSessionTitle({ title: None, topics, goals });
  const displayedTitle = effectiveTitle.some ? effectiveTitle.val : fallback;

  useEffect(() => {
    if (session)
      document.title = displayedTitle || COACHING_SESSION_TITLE_PLACEHOLDER;
  }, [session, displayedTitle]);

  const handleSave = async (next: string) => {
    if (!session) return;
    const title = next ? Some(next) : None;
    setSave({ kind: "saving", title });
    try {
      await CoachingSessionApi.updateTitle(session.id, title);
      await refresh();
    } catch (err) {
      console.error("Failed to save session title:", err);
      sonnerToast.error(
        isForbiddenError(err) ? PERMISSION_DENIED_MESSAGE : "Couldn't save the title"
      );
    } finally {
      setSave({ kind: "idle" });
    }
  };

  // The relationship hook serves a default (empty ids) while its read is in flight.
  if (
    loadedCoachingSession.none ||
    !relationship ||
    relationship.id !== loadedCoachingSession.val.coaching_relationship_id ||
    !currentOrganizationId
  ) {
    return <SessionHeaderPlaceholder />;
  }

  const other = otherParticipantOf(relationship, userId);

  return (
    <div className="min-w-0">
      <EditableSessionTitle
        title={effectiveTitle}
        fallbackTitle={fallback}
        onSave={handleSave}
        readOnly={isCancelled}
      />
      <SessionHeaderMetaLine
        session={loadedCoachingSession.val}
        other={other}
        otherPresent={presenceState?.users.get(other.id)?.status === "connected"}
        state={state}
        now={now}
        zone={zone}
        cancelled={isCancelled}
        organizationId={currentOrganizationId}
        relationshipId={relationship.id}
      />
    </div>
  );
};

export { CoachingSessionTitle };
