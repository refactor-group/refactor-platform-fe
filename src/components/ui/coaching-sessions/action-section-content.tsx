"use client";

import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";
import { toast } from "@/lib/toast";
import { actionPreview } from "@/lib/utils/action-preview";
import { CompactActionCard } from "@/components/ui/coaching-sessions/action-card-compact";
import { SuggestedActionCard } from "@/components/ui/coaching-sessions/suggested-action-card";
import { DismissedSuggestions } from "@/components/ui/coaching-sessions/dismissed-suggestions";
import { defaultAction } from "@/types/action";
import type { Action } from "@/types/action";
import type { Goal } from "@/types/goal";
import type { Id } from "@/types/general";
import type { ItemStatus } from "@/types/general";
import { type Option, Some, None } from "@/types/option";
import { RESTRICTED_VIEWER, type RelationshipViewer } from "@/types/coaching-relationship";
import {
  AcceptAs,
  type Acceptance,
  type Accepted,
  type ActionEdits,
  type ActionSuggestion,
} from "@/types/transcript-suggestion";
import { cn } from "@/components/lib/utils";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { DateTime } from "ts-luxon";
import { centerInScrollParent } from "@/lib/utils/center-in-container";
import { useReplaceSearchParams } from "@/lib/hooks/use-replace-search-params";

// ── Action Section Content ───────────────────────────────────────────
//
// Two tabbed sub-sections for the coaching session panel:
//   "Due" — actions from previous sessions that are due for review
//   "New" — actions created in the current session

export type ActionTab = "due" | "new";

const without = (id: Id) => (prev: ReadonlySet<Id>) =>
  new Set([...prev].filter((x) => x !== id));

export interface ActionSectionContentProps {
  reviewActions: Action[];
  sessionActions: Action[];
  /** Pending transcript suggestions, shown in the New tab; never locked. */
  actionSuggestions?: ActionSuggestion[];
  /** True once the pending suggestions have loaded without error. */
  suggestionsSettled?: boolean;
  /** Opens on New and says so when no suggestions are left to review. */
  reviewSuggestions?: boolean;
  /** Dismissed transcript suggestions, collapsed under the pending ones. */
  dismissedSuggestions?: ActionSuggestion[];
  /** Decides who may act on a suggestion. */
  viewer?: RelationshipViewer;
  /** Resolves to what the accept created, when it succeeded. */
  onSuggestionAccept?: (s: ActionSuggestion, acceptance: Acceptance) => Promise<Option<Accepted>>;
  /** Resolves true when the suggestion was dismissed. */
  onSuggestionDismiss?: (s: ActionSuggestion) => Promise<boolean>;
  /** Resolves true when the dismissed suggestion was restored. */
  onSuggestionRestore?: (s: ActionSuggestion) => Promise<boolean>;
  /** Shows a suggestion's quoted segment in the transcript. */
  onShowInTranscript?: (segmentId: Id) => void;
  /** Maps coaching_session_id → session date for "view source session" links on review cards */
  sessionDateMap?: Map<Id, DateTime>;
  locale: string;
  coachId: Id;
  coachName: string;
  coacheeId: Id;
  coacheeName: string;
  isAddingAction: boolean;
  onAddingActionChange: (adding: boolean) => void;
  /** Selected notes text appended into the add-action form body. */
  actionBodyAppend?: Option<{ text: string; nonce: number }>;
  onStatusChange: (id: Id, newStatus: ItemStatus) => void;
  onDueDateChange: (id: Id, newDueBy: DateTime) => void;
  onAssigneesChange: (id: Id, assigneeIds: Id[]) => void;
  onBodyChange: (id: Id, newBody: string, assigneeIds?: Id[], goalId?: Id, dueBy?: DateTime) => Promise<void>;
  /** Session goals for the goal picker on action cards */
  goals?: Goal[];
  /** Called when user links/unlinks a goal on an action */
  onGoalChange?: (id: Id, goalId: Id | undefined) => void;
  onActionCreate?: (body: string, assigneeIds?: Id[], goalId?: Id, dueBy?: DateTime) => Promise<void>;
  onActionDelete?: (id: Id) => void;
  /** Locks action deletion. */
  deleteLocked?: boolean;
  /** Locks every action write, not just deletion. */
  editsLocked?: boolean;
  /** Called when the active tab changes so the parent can react (e.g. disable Add button) */
  onActiveTabChange?: (tab: ActionTab) => void;
}

export function ActionSectionContent({
  reviewActions,
  sessionActions,
  actionSuggestions = [],
  suggestionsSettled = false,
  reviewSuggestions = false,
  dismissedSuggestions = [],
  viewer = RESTRICTED_VIEWER,
  onSuggestionAccept,
  onSuggestionDismiss,
  onSuggestionRestore,
  onShowInTranscript,
  sessionDateMap,
  locale,
  coachId,
  coachName,
  coacheeId,
  coacheeName,
  isAddingAction,
  onAddingActionChange,
  actionBodyAppend = None,
  onStatusChange,
  onDueDateChange,
  onAssigneesChange,
  onBodyChange,
  goals,
  onGoalChange,
  onActionCreate,
  onActionDelete,
  deleteLocked = false,
  editsLocked = false,
  onActiveTabChange,
}: ActionSectionContentProps) {
  const searchParams = useSearchParams();
  const replaceSearchParams = useReplaceSearchParams();
  const [activeTab, setActiveTab] = useState<ActionTab>(() =>
    !reviewSuggestions && searchParams.get("actions") === "due" ? "due" : "new"
  );

  // ?actions applies once; drop it so a later visit or reload opens on New. A review link's page drops it.
  useEffect(() => {
    if (reviewSuggestions || !searchParams.has("actions")) return;
    replaceSearchParams((params) => params.delete("actions"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  const handleTabChange = useCallback(
    (value: string) => {
      if (value !== "due" && value !== "new") return;
      setActiveTab(value);
    },
    []
  );

  // Report every tab change, including the initial one from ?actions=due.
  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  // ── Highlight & scroll-to for deep-linked or in-page requested actions ─
  const [highlightRequest, setHighlightRequest] = useState<Option<{ id: Id; nonce: number }>>(None);
  const highlightId = highlightRequest.some
    ? highlightRequest.val.id
    : searchParams.get("highlight");
  // The nonce lets a repeat request for the same id ring it again.
  const highlightKey = highlightRequest.some
    ? `${highlightRequest.val.id}#${highlightRequest.val.nonce}`
    : highlightId;
  const [clearedHighlightKey, setClearedHighlightKey] = useState<string | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const setCardRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) cardRefs.current.set(id, el);
    else cardRefs.current.delete(id);
  }, []);

  // Derive the required tab from highlight param or isAddingAction.
  // Compute this synchronously so we can pass it to setActiveTab outside
  // of an effect (avoids the react-hooks/set-state-in-effect warning).
  const highlightTarget = useMemo(() => {
    if (!highlightId) return null;
    const allActions = [...reviewActions, ...sessionActions];
    return allActions.find((a) => a.id === highlightId) ?? null;
  }, [highlightId, reviewActions, sessionActions]);

  // An in-page request pins the tab only while ringed, so tabs stay switchable after.
  const highlightActive =
    highlightTarget !== null && clearedHighlightKey !== highlightKey;
  const tabTarget =
    !highlightRequest.some || highlightActive ? highlightTarget : null;

  // A deep link can also name a pending suggestion: it lives in New and gets scrolled to, not ringed.
  const suggestionTargetId = useMemo((): Id | null => {
    if (highlightRequest.some || !highlightId) return null;
    return actionSuggestions.some((s) => s.id === highlightId) ? highlightId : null;
  }, [highlightRequest, highlightId, actionSuggestions]);

  const requiredTab = useMemo((): ActionTab | null => {
    if (tabTarget) {
      return reviewActions.some((a) => a.id === tabTarget.id)
        ? "due"
        : "new";
    }
    if (suggestionTargetId || isAddingAction) return "new";
    return null;
  }, [tabTarget, suggestionTargetId, reviewActions, isAddingAction]);

  // Switch tab when required (highlight deep-link or adding action).
  // setState during render is a React-supported pattern for derived state.
  if (requiredTab !== null && activeTab !== requiredTab) {
    setActiveTab(requiredTab);
  }

  // Derive activeHighlight from the highlight target, cleared after animation.
  // When clearedHighlightKey matches the current key, the highlight is off.
  // A new request automatically shows the highlight since keys won't match.
  const activeHighlight = highlightActive ? highlightTarget.id : null;

  // Scroll to highlighted card and clear highlight after animation.
  // Depend on the key so a repeat request for the same action still fires.
  const highlightTargetId = highlightTarget?.id ?? suggestionTargetId;
  useEffect(() => {
    if (!highlightTargetId || !highlightKey) return;

    // Scroll to the card after a frame (let tab switch render)
    requestAnimationFrame(() => {
      const el = cardRefs.current.get(highlightTargetId);
      if (el) centerInScrollParent(el);
    });

    // Clear highlight after animation
    const key = highlightKey;
    const timer = setTimeout(() => setClearedHighlightKey(key), 2000);
    return () => clearTimeout(timer);
  }, [highlightTargetId, highlightKey]);

  const requestHighlight = useCallback((id: Id) => {
    setHighlightRequest((prev) => Some({ id, nonce: (prev.some ? prev.val.nonce : 0) + 1 }));
  }, []);

  const showAction = (id: Id) => {
    if ([...reviewActions, ...sessionActions].some((a) => a.id === id)) requestHighlight(id);
  };

  // ── Suggestion exit: animate out, then hide until the refresh drops it ─
  const [exitingIds, setExitingIds] = useState<ReadonlySet<Id>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<Id>>(new Set());
  const [returningIds, setReturningIds] = useState<ReadonlySet<Id>>(new Set());
  const exitTimers = useRef<Map<Id, ReturnType<typeof setTimeout>>>(new Map());

  // A hidden id absent from the list is forgotten, so a restored one renders again.
  const listedIds = new Set(actionSuggestions.map((s) => s.id));
  const keepListed = (ids: ReadonlySet<Id>) => [...ids].every((id) => listedIds.has(id));
  if (!keepListed(hiddenIds)) {
    setHiddenIds(new Set([...hiddenIds].filter((id) => listedIds.has(id))));
  }
  if (!keepListed(exitingIds)) {
    setExitingIds(new Set([...exitingIds].filter((id) => listedIds.has(id))));
  }
  if (!keepListed(returningIds)) {
    setReturningIds(new Set([...returningIds].filter((id) => listedIds.has(id))));
  }

  const clearExitTimer = useCallback((id: Id) => {
    const timer = exitTimers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    exitTimers.current.delete(id);
  }, []);

  const hideSuggestion = useCallback(
    (id: Id) => {
      clearExitTimer(id);
      setExitingIds(without(id));
      setHiddenIds((prev) => new Set(prev).add(id));
    },
    [clearExitTimer]
  );

  // jsdom never fires animationend, hence the timer fallback.
  const exitSuggestion = useCallback(
    (id: Id) => {
      setReturningIds(without(id));
      setExitingIds((prev) => new Set(prev).add(id));
      exitTimers.current.set(id, setTimeout(() => hideSuggestion(id), 400));
    },
    [hideSuggestion]
  );

  // Shows the card again at once, before the list refetches.
  const returnSuggestion = useCallback(
    (id: Id) => {
      clearExitTimer(id);
      setExitingIds(without(id));
      setHiddenIds(without(id));
      setReturningIds((prev) => new Set(prev).add(id));
    },
    [clearExitTimer]
  );

  // Undo and the Dismissed section both restore through here, so a restore made while the
  // dismiss animation runs also cancels its pending hide.
  const restoreSuggestion = async (suggestion: ActionSuggestion): Promise<boolean> => {
    if (!onSuggestionRestore) return false;
    const restored = await onSuggestionRestore(suggestion);
    if (restored) returnSuggestion(suggestion.id);
    return restored;
  };

  const offerUndo = (suggestion: ActionSuggestion) => {
    if (!onSuggestionRestore) return;
    toast(`Dismissed "${actionPreview(suggestion.proposal)}"`, {
      duration: 6000,
      action: {
        label: "Undo",
        onClick: () => void restoreSuggestion(suggestion),
      },
    });
  };

  useEffect(() => {
    const timers = exitTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const visibleSuggestions = actionSuggestions.filter((s) => !hiddenIds.has(s.id));

  const acceptSuggestion = async (suggestion: ActionSuggestion, acceptance: Acceptance) => {
    if (!onSuggestionAccept) return;
    const accepted = await onSuggestionAccept(suggestion, acceptance);
    if (!accepted.some) return;
    if (accepted.val.type === AcceptAs.Action) requestHighlight(accepted.val.action.id);
    exitSuggestion(suggestion.id);
  };

  const reviewHandlers = (suggestion: ActionSuggestion) => ({
    onAccept: onSuggestionAccept
      ? (edits: Option<ActionEdits>) =>
          acceptSuggestion(suggestion, { as: AcceptAs.Action, edits })
      : undefined,
    onAcceptAsAgreement: onSuggestionAccept
      ? (body: Option<string>) =>
          acceptSuggestion(suggestion, { as: AcceptAs.Agreement, body })
      : undefined,
    onDismiss: onSuggestionDismiss
      ? async () => {
          if (!(await onSuggestionDismiss(suggestion))) return;
          exitSuggestion(suggestion.id);
          offerUndo(suggestion);
        }
      : undefined,
  });

  // Lazy-init placeholder so defaultAction() isn't called at module scope.
  // Seed due_by to +7 days so the picker initially shows the same default
  // that the backend create handler falls back to when none is selected.
  const newActionPlaceholder = useMemo(
    () => ({ ...defaultAction(), due_by: Some(DateTime.now().plus({ days: 7 })) }),
    []
  );

  const sharedCardProps = {
    locale,
    coachId,
    coachName,
    coacheeId,
    coacheeName,
    onStatusChange,
    onDueDateChange,
    onAssigneesChange,
    onBodyChange,
    goals,
    onGoalChange,
    readOnly: editsLocked,
  };

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="flex flex-col">
      <TabsList className="h-8 w-full">
        <TabsTrigger value="due" className="flex-1 gap-1.5 py-1 text-xs" data-testid="action-tab-due">
          Due
          <span className="text-[10px] font-normal text-muted-foreground/60">
            ({reviewActions.length})
          </span>
        </TabsTrigger>
        <TabsTrigger value="new" className="min-w-0 flex-1 gap-1.5 py-1 text-xs" data-testid="action-tab-new">
          New
          <span className="text-[10px] font-normal text-muted-foreground/60">
            ({sessionActions.length})
          </span>
          {visibleSuggestions.length > 0 && (
            <span className="min-w-0 truncate text-[10px] font-normal text-muted-foreground/60">
              · {visibleSuggestions.length} suggested
            </span>
          )}
        </TabsTrigger>
      </TabsList>

      {/* ── Due for Review ─────────────────────────────────────── */}
      <TabsContent value="due" data-testid="review-section-content">
        {reviewActions.length === 0 ? (
          <p className="text-sm text-muted-foreground/50 italic px-1 py-2">
            No actions due for review
          </p>
        ) : (
          <div className="space-y-3">
            {reviewActions.map((action) => {
              const sourceSessionDate = sessionDateMap?.get(action.coaching_session_id);
              return (
                <div key={action.id} ref={(el) => setCardRef(action.id, el)}>
                  <CompactActionCard
                    action={action}
                    variant="review"
                    sourceSessionId={action.coaching_session_id}
                    sourceSessionDate={sourceSessionDate}
                    highlighted={activeHighlight === action.id}
                    onDelete={deleteLocked ? undefined : onActionDelete}
                    {...sharedCardProps}
                  />
                </div>
              );
            })}
          </div>
        )}
      </TabsContent>

      {/* ── New This Session ───────────────────────────────────── */}
      <TabsContent value="new" data-testid="session-section-content">
        {isAddingAction && onActionCreate && (
          <div>
            <CompactActionCard
              action={newActionPlaceholder}
              initialEditing
              bodyAppend={actionBodyAppend}
              onDelete={undefined}
              onDismiss={() => onAddingActionChange(false)}
              {...sharedCardProps}
              onBodyChange={async (_id, body, assigneeIds, goalId, dueBy) => {
                await onActionCreate(body, assigneeIds, goalId, dueBy);
                onAddingActionChange(false);
              }}
            />
          </div>
        )}
        {reviewSuggestions && suggestionsSettled && visibleSuggestions.length === 0 && (
          <p
            data-testid="no-suggestions-left"
            className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            No suggested actions left to review
          </p>
        )}
        {visibleSuggestions.length > 0 && (
          <div data-testid="suggested-actions-group" className="mb-4 flex flex-col gap-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Suggested from transcript
            </div>
            {visibleSuggestions.map((suggestion) => (
              <div
                key={suggestion.id}
                ref={(el) => setCardRef(suggestion.id, el)}
                className={cn(
                  exitingIds.has(suggestion.id)
                    ? "animate-kanban-card-exit"
                    : returningIds.has(suggestion.id) && "animate-in fade-in"
                )}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget && exitingIds.has(suggestion.id)) {
                    hideSuggestion(suggestion.id);
                  }
                }}
              >
                <SuggestedActionCard
                  suggestion={suggestion}
                  viewer={viewer}
                  locale={locale}
                  coachId={coachId}
                  coachName={coachName}
                  coacheeId={coacheeId}
                  coacheeName={coacheeName}
                  goals={goals}
                  {...reviewHandlers(suggestion)}
                  onShowAction={showAction}
                  onShowInTranscript={onShowInTranscript}
                />
              </div>
            ))}
          </div>
        )}
        {sessionActions.length === 0 && !isAddingAction && visibleSuggestions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/50 py-6 px-4 text-center">
            <p className="text-sm text-muted-foreground/50 italic">
              No actions yet
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessionActions.map((action) => (
              <div key={action.id} ref={(el) => setCardRef(action.id, el)}>
                <CompactActionCard
                  action={action}
                  variant="current"
                  highlighted={activeHighlight === action.id}
                  onDelete={deleteLocked ? undefined : onActionDelete}
                  {...sharedCardProps}
                />
              </div>
            ))}
          </div>
        )}
        <DismissedSuggestions
          suggestions={dismissedSuggestions}
          viewer={viewer}
          locale={locale}
          coachId={coachId}
          coachName={coachName}
          coacheeId={coacheeId}
          coacheeName={coacheeName}
          onRestore={onSuggestionRestore && restoreSuggestion}
          onShowInTranscript={onShowInTranscript}
        />
      </TabsContent>
    </Tabs>
  );
}
