"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useProfileTimezone } from "@/lib/hooks/use-user-timezone";
import { useAddFromNotes } from "@/lib/hooks/use-add-from-notes";

import { CoachingSessionTitle } from "@/components/ui/coaching-sessions/coaching-session-title";
import { CoachingSessionProgress } from "@/components/ui/coaching-sessions/coaching-session-progress-line";
import { CoachingSessionPanel } from "@/components/ui/coaching-sessions/coaching-session-panel";
import { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";
import { CoachingTabsContainer } from "@/components/ui/coaching-sessions/coaching-tabs-container";
import {
  TranscriptPanel,
  type TranscriptJump,
} from "@/components/ui/coaching-sessions/transcript-panel";
import { TranscriptToggleButton } from "@/components/ui/coaching-sessions/transcript-toggle-button";
import { JoinMeetingButton } from "@/components/ui/coaching-sessions/join-meeting-button";
import {
  SessionHeaderMenu,
  type SessionHeaderMenuLoaded,
} from "@/components/ui/coaching-sessions/session-header-menu";
import {
  IndicatorStatus,
  deriveIndicatorStatus,
} from "@/lib/utils/transcript-indicator-status";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import { useTranscription } from "@/lib/api/transcriptions";
import { useTranscriptionToasts } from "@/lib/hooks/use-transcription-toasts";
import { useUiPreferencesStore } from "@/lib/providers/ui-preferences-state-store-provider";
import { TranscriptionStatus } from "@/types/transcription";
import { meetingEndedAt } from "@/types/meeting-recording";
import { EditorCacheProvider } from "@/components/ui/coaching-sessions/editor-cache-context";
import { CancelledSessionBanner } from "@/components/ui/coaching-sessions/cancelled-session-banner";
import { CancelledSessionPage } from "@/components/ui/coaching-sessions/cancelled-session-page";
import { CoachingSessionCancelledContext } from "@/lib/contexts/coaching-session-cancelled-context";
import { SessionHeaderControlsProvider } from "@/lib/contexts/session-header-controls-context";
import { CoachingSessionCountdownProvider } from "@/lib/contexts/coaching-session-countdown-context";
import { useCancelledCoachingSession } from "@/lib/hooks/use-cancelled-coaching-session";

import { useSearchParams } from "next/navigation";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useCurrentRelationshipRole } from "@/lib/hooks/use-current-relationship-role";
import { useSyncOrganizationFromSession } from "@/lib/hooks/use-sync-organization-from-session";
import { useCoachingSessionLayout } from "@/lib/hooks/use-coaching-session-layout";
import { useReplaceSearchParams } from "@/lib/hooks/use-replace-search-params";
import { ForbiddenError } from "@/components/ui/errors/forbidden-error";
import { NotFoundError } from "@/components/ui/errors/not-found-error";
import { isForbiddenError, isNotFoundError, type Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import { isPastSession } from "@/types/coaching-session";
import type { CoachingSession } from "@/types/coaching-session";
import { RelationshipRole } from "@/types/relationship-role";
import { RESTRICTED_VIEWER } from "@/types/coaching-relationship";
import {
  LockExtent,
  NO_AFTER_SESSION_LOCK,
  addLockedSections,
  type AfterSessionLock,
} from "@/types/after-session-lock";
import {
  FocusedPanel,
  REVIEW_PARAM,
  REVIEW_SUGGESTIONS,
  TRANSCRIPT_SEGMENT_PARAM,
} from "@/types/coaching-session-layout";

import { DateTime } from "ts-luxon";

// Width of the shared left side panel (Topics / Goals / Actions / Agreements).
// One value drives all four sections so spacing stays consistent.
const COLLAPSED_PANEL_WIDTH = "40px";
const EXPANDED_PANEL_WIDTH = "400px";
// `minmax(280px, 440px)` lets the transcript shrink from 440 down to a
// 280-px readability floor when the viewport gets tight between md: and
// wider desktop widths — keeps Notes from being crushed.
const DOCKED_TRANSCRIPT_WIDTH = "minmax(280px,440px)";
const FLEX_COL = "minmax(0,1fr)";

/**
 * After-session lock scopes by concern, gated on whether the session has ended
 * (end of day in the viewer's profile zone, wherever they are). The panel resolves each scope against
 * the viewer's role:
 *  - Agreements lock for the coachee (the coach edits retroactively),
 *  - the new-topic affordance locks for both (a concluded session takes no new
 *    topics; existing topics stay editable),
 *  - nothing is locked while the session is still current.
 */
function afterSessionLockFor(
  session: CoachingSession,
  timezone: string
): AfterSessionLock {
  const ended = isPastSession(session, {
    cutoff: DateTime.fromISO(session.date, { zone: 'utc' })
      .setZone(timezone)
      .endOf('day'),
  });
  if (!ended) return NO_AFTER_SESSION_LOCK;
  return {
    sections: RelationshipRole.Coachee,
    newTopic: LockExtent.Both,
  };
}

/**
 * Determines if coaching relationship ID should be synced from session data.
 * Always sync when store is empty (new tab) or when IDs differ (switching sessions).
 */
function shouldSyncRelationship(
  sessionRelationshipId: string | undefined,
  currentRelationshipId: string | null
): boolean {
  if (!sessionRelationshipId) return false;
  return !currentRelationshipId || sessionRelationshipId !== currentRelationshipId;
}

/**
 * Derives the CSS grid column template from layout state.
 *
 * Four distinct layouts, each expressed as a single grid-template-columns string:
 *   - Notes maximized:      [rail][notes]
 *   - Transcript maximized: [rail][transcript]    (notes hidden)
 *   - Transcript docked:    [goals/rail][transcript][notes]
 *   - Default:              [goals][notes]
 *
 * `minmax(0, 1fr)` (not bare `1fr`) is required on the flex column so the
 * child's overflow-y-auto can actually trigger — otherwise the row stretches
 * to fit content and internal scrolling breaks.
 */
function computeGridColumns(
  focusedPanel: FocusedPanel,
  isTranscriptOpen: boolean,
  isGoalsCollapsed: boolean
): string {
  const panelColumn = isGoalsCollapsed ? COLLAPSED_PANEL_WIDTH : EXPANDED_PANEL_WIDTH;
  const isDockedThreeColumn =
    focusedPanel === FocusedPanel.None && isTranscriptOpen;
  if (isDockedThreeColumn) {
    return `${panelColumn} ${DOCKED_TRANSCRIPT_WIDTH} ${FLEX_COL}`;
  }
  return `${panelColumn} ${FLEX_COL}`;
}

// Live updates skip sessions no page is showing, so a cached one can be out of date on return.
const REFETCH_ON_VISIT = { revalidateOnMount: true };

export default function CoachingSessionsPage() {
  const searchParams = useSearchParams();
  const replaceSearchParams = useReplaceSearchParams();

  const reviewLink = searchParams.get(REVIEW_PARAM) === REVIEW_SUGGESTIONS;

  // Panel section persisted via URL param "panel".
  // Also recognize the legacy "tab" param so old bookmarks still work.
  const panelParam =
    searchParams.get("panel") ??
    searchParams.get("tab") ??
    (reviewLink ? PanelSection.Actions : null);
  const panelSection = panelParam === PanelSection.Goals
    ? PanelSection.Goals
    : panelParam === PanelSection.Agreements
      ? PanelSection.Agreements
      : panelParam === PanelSection.Actions
        ? PanelSection.Actions
        : PanelSection.Topics;

  // A review link applies once: kept for this visit, dropped from the URL so a reload doesn't replay it.
  const [reviewSuggestions] = useState(reviewLink);
  // The phone sheet opens for it until the user first closes it.
  const [reviewSheetPending, setReviewSheetPending] = useState(reviewLink);
  const handleReviewSheetClosed = useCallback(() => setReviewSheetPending(false), []);
  useEffect(() => {
    if (!searchParams.has(REVIEW_PARAM)) return;
    // One replace for every one-time param, so separate replaces can't undo each other.
    replaceSearchParams((p) => {
      p.delete(REVIEW_PARAM);
      if (!reviewLink) return;
      p.delete("actions");
      if (!p.has("panel") && !p.has("tab")) p.set("panel", PanelSection.Actions);
    });
  }, [searchParams, reviewLink, replaceSearchParams]);

  const timezone = useProfileTimezone();

  // Get current coaching session from URL
  const { currentCoachingSession, currentCoachingSessionId, loadedCoachingSession, isError } =
    useCurrentCoachingSession(REFETCH_ON_VISIT);
  const cancelReason = useCancelledCoachingSession(
    currentCoachingSessionId ? Some(currentCoachingSessionId) : None,
    isError
  );
  const isCancelled = cancelReason.some;

  // A session in another organization selects it, so its relationship reads resolve.
  useSyncOrganizationFromSession(currentCoachingSession ? Some(currentCoachingSession) : None);

  // Get current coaching relationship state and data
  const {
    currentCoachingRelationshipId,
    currentCoachingRelationship,
    setCurrentCoachingRelationshipId,
    refresh,
  } = useCurrentCoachingRelationship();
  // The relationship hook serves a default while its read is in flight.
  const header: Option<SessionHeaderMenuLoaded> =
    loadedCoachingSession.some &&
    currentCoachingRelationship &&
    currentCoachingRelationship.id === loadedCoachingSession.val.coaching_relationship_id
      ? Some({ session: loadedCoachingSession.val, relationship: currentCoachingRelationship })
      : None;

  const { controlsRecording, relationship_role } = useCurrentRelationshipRole();
  const isCoachee =
    header.some && relationship_role.some && relationship_role.val === RelationshipRole.Coachee;
  const afterSessionLock = currentCoachingSession
    ? afterSessionLockFor(currentCoachingSession, timezone)
    : NO_AFTER_SESSION_LOCK;
  // Same role fallback as the panel, so the notes never offer a locked section.
  const lockedNoteSections = addLockedSections(
    afterSessionLock,
    relationship_role.some ? relationship_role.val : RESTRICTED_VIEWER.role
  );

  // Three-pane layout state (focus mode + transcript visibility). URL-backed.
  const layout = useCoachingSessionLayout();

  const handlePanelSectionChange = useCallback(
    (section: PanelSection) => {
      replaceSearchParams((p) => {
        // Remove panel parameter for the default section to keep URL clean
        if (section === PanelSection.Topics) p.delete("panel");
        else p.set("panel", section);
      });
    },
    [replaceSearchParams]
  );

  // Bridge the notes "Add as …" affordance to the panel: a selection becomes a
  // NoteSelection carrying its target section, pinned to the URL once expanded.
  const { selection: noteSelection, addFromNote } = useAddFromNotes({
    isGoalsCollapsed: layout.isGoalsCollapsed,
    toggleGoalsCollapsed: layout.toggleGoalsCollapsed,
    pinSection: handlePanelSectionChange,
  });

  // Recording and transcription status — used for the header indicator.
  // TranscriptPanel calls the same hooks internally; SWR deduplicates the requests.
  const { recording } = useMeetingRecording(currentCoachingSessionId ?? null);
  const { transcription } = useTranscription(currentCoachingSessionId ?? null);
  const callEndedAt = useMemo(() => meetingEndedAt(recording), [recording]);
  const baseIndicatorStatus = deriveIndicatorStatus({
    recordingStatus: recording?.status,
    transcriptionStatus: transcription?.status,
  });

  // Suppress the "transcript ready" green dot once the user has opened the
  // panel for this transcript. Persisted across reload via UI prefs store.
  const viewedTranscripts = useUiPreferencesStore((s) => s.viewedTranscripts);
  const markTranscriptViewed = useUiPreferencesStore(
    (s) => s.markTranscriptViewed
  );
  const transcriptIsViewed =
    currentCoachingSessionId &&
    transcription?.id &&
    viewedTranscripts[currentCoachingSessionId] === transcription.id;
  const indicatorStatus =
    baseIndicatorStatus === IndicatorStatus.TranscriptReady &&
    transcriptIsViewed
      ? IndicatorStatus.None
      : baseIndicatorStatus;

  // Notes maximized keeps ?transcript=1 in the URL while hiding the transcript.
  const isTranscriptShown = layout.isTranscriptOpen && !layout.isNotesMaximized;
  const completedTranscriptionId =
    transcription?.status === TranscriptionStatus.Completed ? transcription.id : null;

  // Viewed means on screen, however the transcript got opened: a click, a link or a reload.
  useEffect(() => {
    if (!isTranscriptShown || !currentCoachingSessionId || !completedTranscriptionId) return;
    markTranscriptViewed(currentCoachingSessionId, completedTranscriptionId);
  }, [isTranscriptShown, currentCoachingSessionId, completedTranscriptionId, markTranscriptViewed]);

  // A jump is a one-time request: dropped once the transcript carries it out, so reopening the
  // transcript never replays it. The count keeps each request's nonce unique.
  const [transcriptJump, setTranscriptJump] = useState<Option<TranscriptJump>>(None);
  const jumpCount = useRef(0);
  const requestTranscriptJump = useCallback((segmentId: Id) => {
    jumpCount.current += 1;
    setTranscriptJump(Some({ segmentId, nonce: jumpCount.current }));
  }, []);
  const handleShowInTranscript = (segmentId: Id) => {
    if (!layout.isTranscriptOpen || layout.isGoalsCollapsed) {
      layout.openTranscriptKeepingPanel();
    }
    requestTranscriptJump(segmentId);
  };
  const handleJumpHandled = useCallback((nonce: number) => {
    setTranscriptJump((prev) => (prev.some && prev.val.nonce === nonce ? None : prev));
  }, []);

  // Closing the transcript drops a jump it never carried out.
  const [wasTranscriptShown, setWasTranscriptShown] = useState(isTranscriptShown);
  if (wasTranscriptShown !== isTranscriptShown) {
    setWasTranscriptShown(isTranscriptShown);
    if (!isTranscriptShown) setTranscriptJump(None);
  }

  // A linked segment (e.g. from a search hit) jumps once if the transcript is showing. The param is
  // always dropped so a reload doesn't replay it; the ref stops a rerun before the drop lands from
  // jumping again, and clears once it lands so the same link can jump again.
  const linkedSegmentId = searchParams.get(TRANSCRIPT_SEGMENT_PARAM);
  const jumpedSegmentParam = useRef<Option<string>>(None);
  useEffect(() => {
    if (linkedSegmentId === null) {
      jumpedSegmentParam.current = None;
      return;
    }
    const alreadyJumped =
      jumpedSegmentParam.current.some && jumpedSegmentParam.current.val === linkedSegmentId;
    if (!alreadyJumped && linkedSegmentId && isTranscriptShown) {
      jumpedSegmentParam.current = Some(linkedSegmentId);
      requestTranscriptJump(linkedSegmentId);
    }
    replaceSearchParams((p) => p.delete(TRANSCRIPT_SEGMENT_PARAM));
  }, [linkedSegmentId, isTranscriptShown, requestTranscriptJump, replaceSearchParams]);

  useTranscriptionToasts({
    sessionId: currentCoachingSessionId ?? null,
    onOpenTranscript: layout.openTranscript,
  });

  // Auto-sync relationship ID when session data loads
  // This ensures the relationship selector always matches the current session
  useEffect(() => {
    if (
      currentCoachingSession?.coaching_relationship_id &&
      shouldSyncRelationship(
        currentCoachingSession.coaching_relationship_id,
        currentCoachingRelationshipId
      )
    ) {
      setCurrentCoachingRelationshipId(
        currentCoachingSession.coaching_relationship_id
      );

      // Force immediate fetch of new relationship data to prevent showing stale cached data
      // This ensures the coaching session title shows the correct coach/coachee names
      refresh();
    }
  }, [
    currentCoachingSession?.coaching_relationship_id,
    currentCoachingRelationshipId,
    setCurrentCoachingRelationshipId,
    refresh,
  ]);

  // Check for 403 / 404 AFTER all hooks are called
  if (isForbiddenError(isError)) {
    return (
      <ForbiddenError
        title="Coaching Session Access Denied"
        message="You don't have permission to access this coaching session. Only the people meeting in it can view this session."
      />
    );
  }

  if (cancelReason.some && loadedCoachingSession.none) {
    return <CancelledSessionPage reason={cancelReason.val} />;
  }

  // Returning before the editor mounts also stops its collab-token retries.
  if (isNotFoundError(isError)) {
    return (
      <NotFoundError
        title="Coaching Session Not Found"
        message="We couldn't find this coaching session."
      />
    );
  }

  const gridColumns = computeGridColumns(
    layout.focusedPanel,
    layout.isTranscriptOpen,
    layout.isGoalsCollapsed
  );

  const shouldRenderNotes = !layout.isTranscriptMaximized;

  return (
    // Never grow wider than the site-header
    <div className="max-w-screen-2xl flex-1 flex flex-col min-h-0 md:overflow-hidden">
      <CoachingSessionCancelledContext.Provider value={isCancelled}>
      <EditorCacheProvider sessionId={currentCoachingSessionId || ""}>
        <CoachingSessionCountdownProvider
          session={loadedCoachingSession}
          isCancelled={isCancelled}
          callEndedAt={callEndedAt}
        >
          <div className="flex-col pl-4 md:flex">
            <SessionHeaderControlsProvider>
              <div className="flex flex-col gap-4 pt-5 pb-4 px-4 md:flex-row md:items-center md:justify-between md:min-h-16">
                <CoachingSessionTitle />
                <div className="flex min-h-11 items-center gap-2 self-end md:min-h-0 md:self-auto">
                  <TranscriptToggleButton
                    isOpen={layout.isTranscriptOpen}
                    onToggle={layout.toggleTranscript}
                    indicatorStatus={indicatorStatus}
                    disabled={loadedCoachingSession.none}
                  />
                  <SessionHeaderMenu loaded={header} controlsRecording={controlsRecording} />
                  {/* Until this session's relationship loads, the role is unknown, so Join only opens the meeting. */}
                  <JoinMeetingButton
                    session={loadedCoachingSession}
                    controlsRecording={header.some && controlsRecording}
                    isCoachee={isCoachee}
                  />
                </div>
              </div>
            </SessionHeaderControlsProvider>
          </div>

          {cancelReason.some && <CancelledSessionBanner reason={cancelReason.val} />}

          <div className="px-3">
            <CoachingSessionProgress />
          </div>
        </CoachingSessionCountdownProvider>

        <div
          className="grid grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)] gap-4 py-3 px-4 flex-1 min-h-0 md:grid-rows-[minmax(0,1fr)] md:[grid-template-columns:var(--session-grid-cols)] md:transition-[grid-template-columns,gap] md:duration-300 md:ease-in-out"
          style={
            { "--session-grid-cols": gridColumns } as React.CSSProperties
          }
        >
          {currentCoachingSessionId && currentCoachingRelationshipId && (
            <CoachingSessionPanel
              coachingSessionId={currentCoachingSessionId}
              coachingRelationshipId={currentCoachingRelationshipId}
              collapsed={layout.isGoalsCollapsed}
              onToggleCollapsed={layout.toggleGoalsCollapsed}
              afterSessionLock={afterSessionLock}
              defaultSection={panelSection}
              onSectionChange={handlePanelSectionChange}
              noteSelection={noteSelection}
              onShowInTranscript={handleShowInTranscript}
              reviewSuggestions={reviewSuggestions}
              reviewSheetPending={reviewSheetPending}
              onReviewSheetClosed={handleReviewSheetClosed}
            />
          )}

          {isTranscriptShown && currentCoachingSessionId && (
            <TranscriptPanel
              sessionId={currentCoachingSessionId}
              meetingUrl={currentCoachingSession?.meeting_url}
              isCoachee={isCoachee}
              isMaximized={layout.isTranscriptMaximized}
              onToggleMaximize={layout.toggleTranscriptMaximized}
              onClose={layout.closeTranscript}
              jumpTo={transcriptJump}
              onJumpHandled={handleJumpHandled}
            />
          )}

          {shouldRenderNotes && (
            <CoachingTabsContainer
              isMaximized={layout.isNotesMaximized}
              onToggleMaximize={layout.toggleNotesMaximized}
              onAddFromNote={addFromNote}
              lockedNoteSections={lockedNoteSections}
            />
          )}
        </div>
      </EditorCacheProvider>
      </CoachingSessionCancelledContext.Provider>
    </div>
  );
}
