"use client";

import { useEffect, useState } from "react";
import type { FC } from "react";
import type { DateTime } from "ts-luxon";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useGoalsBySession } from "@/lib/api/goals";
import { useCoachingSessionTopicList } from "@/lib/api/coaching-session-topics";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import {
  countdownLabel,
  sessionDateText,
  sessionWhenText,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import {
  coachingSessionTitle,
  COACHING_SESSION_TITLE_PLACEHOLDER,
} from "@/types/coaching-session-title";
import { Some, None, type Option } from "@/types/option";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { cn } from "@/components/lib/utils";
import { getCoachName, getCoacheeName } from "@/lib/utils/relationship";
import { toast as sonnerToast } from "@/lib/toast";
import { useEditorCache } from "./editor-cache-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import { EditableSessionTitle } from "./editable-session-title";
import { CoachingSessionCountdown } from "./coaching-session-countdown";
import { PresenceIndicator } from "@/components/ui/presence-indicator";
import { TimezoneChip } from "@/components/ui/timezone/timezone-chip";
import { TimezoneChipSize } from "@/lib/timezone-menu";
import { UserPresence } from "@/types/presence";
import type { CoachingSession } from "@/types/coaching-session";
import { type Id, isForbiddenError, PERMISSION_DENIED_MESSAGE } from "@/types/general";

const MetaSeparator = () => (
  <span aria-hidden="true" className="hidden text-muted-foreground/40 sm:inline">
    ·
  </span>
);

// The zone chip's 44px tap target below modal.
const CHIP_ROW_HEIGHT = "min-h-11 modal:min-h-0";

// Phones put the timing on its own row; hold it so the line doesn't grow on load.
const SessionTimingPlaceholder: FC<{ chipShown: boolean }> = ({ chipShown }) => (
  <span
    aria-hidden="true"
    data-session-timing-placeholder
    className={cn("basis-full sm:hidden", chipShown ? CHIP_ROW_HEIGHT : "min-h-5")}
  />
);

const SessionTiming: FC<{
  session: CoachingSession;
  state: CountdownState;
  now: DateTime;
  timezone: string;
  isCancelled: boolean;
}> = ({ session, state, now, timezone, isCancelled }) => {
  const when = isCancelled
    ? sessionDateText(session, now, timezone)
    : sessionWhenText(session, state, now, timezone);
  if (when.none) return null;
  // The time and chip wrap as one piece, so a narrow line breaks before "at", never between them.
  const at = when.val.lastIndexOf(" at ");
  return (
    <>
      <MetaSeparator />
      <span className="basis-full tabular-nums sm:basis-auto">
        {when.val.slice(0, at)}{" "}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {when.val.slice(at + 1)}
          <TimezoneChip size={TimezoneChipSize.Inline} />
        </span>
      </span>
      {countdownLabel(state).some && (
        <>
          <MetaSeparator />
          <span className="flex basis-full sm:basis-auto">
            <CoachingSessionCountdown state={state} />
          </span>
        </>
      )}
    </>
  );
};

const CoachingSessionTitle: FC = () => {
  const timezone = useUserTimezone();
  const chipShown = useTimezoneDisplay().awayZone.some;

  const { currentCoachingSession, loadedCoachingSession, refresh } = useCurrentCoachingSession();
  const { currentCoachingRelationship } = useCurrentCoachingRelationship();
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

  // By account, not announced role: colleagues both announce "colleague".
  const presenceOf = (userId: Id): Option<UserPresence> => {
    const presence = presenceState?.users.get(userId);
    return presence ? Some(presence) : None;
  };

  if (!session || !relationship) return null;

  const coachName = getCoachName(relationship);
  const coacheeName = getCoacheeName(relationship);

  return (
    <div>
      <EditableSessionTitle
        title={effectiveTitle}
        fallbackTitle={fallback}
        onSave={handleSave}
        readOnly={isCancelled}
      />
      <p
        className={cn(
          "mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground",
          chipShown && CHIP_ROW_HEIGHT
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <PresenceIndicator presence={presenceOf(relationship.coach_id)} />
          {coachName}
        </span>
        <span className="text-muted-foreground/40">/</span>
        <span className="inline-flex items-center gap-1.5">
          <PresenceIndicator presence={presenceOf(relationship.coachee_id)} />
          {coacheeName}
        </span>
        {loadedCoachingSession.some ? (
          <SessionTiming
            session={loadedCoachingSession.val}
            state={state}
            now={now}
            timezone={timezone}
            isCancelled={isCancelled}
          />
        ) : (
          <SessionTimingPlaceholder chipShown={chipShown} />
        )}
      </p>
    </div>
  );
};

export { CoachingSessionTitle };
