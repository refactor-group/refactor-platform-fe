"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronsLeft, Plus } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/lib/utils";
import { CountPill } from "@/components/ui/count-pill";
import { GoalFlowStep } from "@/components/ui/coaching-sessions/goal-flow";
import { GoalFlowPages, computePanelCounts, computeHeaderTitle } from "@/components/ui/coaching-sessions/coaching-session-panel";
import { CoachingSessionPanelSelector, PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";
import { AgreementSectionContent } from "@/components/ui/coaching-sessions/agreement-section-content";
import { ActionSectionContent } from "@/components/ui/coaching-sessions/action-section-content";
import { TopicSectionContent } from "@/components/ui/coaching-sessions/topic-section-content";
import { SuggestionScanButton } from "@/components/ui/coaching-sessions/suggestion-scan-button";
import type { CoachingSessionPanelSharedProps } from "@/components/ui/coaching-sessions/coaching-session-panel";

interface CoachingSessionPanelDesktopProps extends CoachingSessionPanelSharedProps {
  collapsed?: boolean;
  /**
   * Optional — when provided, the collapsed rail becomes a clickable
   * button that expands the panel, and the expanded header renders a
   * matching collapse button. Lets the user control panel visibility
   * independently of layout defaults (e.g. keep Goals expanded while
   * the transcript is also open).
   */
  onToggleCollapsed?: () => void;
}

/** Width the panel expands to during add/create/swap flows (px). */
const EXPANDED_WIDTH = 420;

export function CoachingSessionPanelDesktop({
  linkedGoals,
  goalFlow,
  onUnlink,
  onUpdateGoal,
  goalsLocked = false,
  sectionsLocked = false,
  newTopicLocked = false,
  readOnly = false,
  collapsed = false,
  onToggleCollapsed,
  activeSection,
  onSectionChange,
  topics,
  viewerId,
  onTopicCreate,
  onTopicEdit,
  onTopicDelete,
  onTopicReorder,
  canDeleteAnyTopic,
  onTopicStatus,
  onTopicInsertToNotes,
  resolveTopicAuthorName,
  viewedAnchor,
  agreements,
  onAgreementEdit,
  onAgreementDelete,
  onAgreementCreate,
  isAddingAgreement,
  onAddingAgreementChange,
  agreementBodyAppend,
  goalTitlePrefill,
  // Action props
  reviewActions,
  sessionActions,
  actionSuggestions,
  suggestionsSettled,
  dismissedSuggestions,
  reviewSuggestions,
  viewer,
  onSuggestionAccept,
  onSuggestionDismiss,
  onSuggestionRestore,
  onShowInTranscript,
  scanStatus,
  onStartScan,
  sessionDateMap,
  coachId,
  coachName,
  coacheeId,
  coacheeName,
  onActionCreate,
  onActionDelete,
  onStatusChange,
  onDueDateChange,
  onAssigneesChange,
  onGoalChange,
  onBodyChange,
  isAddingAction,
  onAddingActionChange,
  actionBodyAppend,
  activeActionTab,
  onActiveActionTabChange,
  locale,
}: CoachingSessionPanelDesktopProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  const { flow } = goalFlow;

  // Dismiss the flow when clicking outside the expanded panel.
  useEffect(() => {
    if (flow.step === GoalFlowStep.Idle) return;

    const mq = window.matchMedia("(min-width: 768px)");

    function handlePointerDown(e: PointerEvent) {
      if (!mq.matches) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        goalFlow.handleCancel();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [flow.step, goalFlow]);

  const counts = computePanelCounts(
    linkedGoals,
    agreements,
    reviewActions,
    sessionActions,
    topics,
    actionSuggestions.length
  );

  if (collapsed) {
    const sectionLabels: Record<PanelSection, string> = {
      [PanelSection.Topics]: "Topics",
      [PanelSection.Goals]: "Goals",
      [PanelSection.Agreements]: "Agreements",
      [PanelSection.Actions]: "Actions",
    };
    const collapsedLabel = sectionLabels[activeSection];
    const collapsedCount = counts[activeSection] || undefined;
    const railClass =
      "hidden md:flex md:flex-col md:items-center md:gap-2 md:pt-3 md:pb-3 md:px-1 h-full rounded-lg border border-border/50 bg-card";

    if (onToggleCollapsed) {
      return (
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={`Expand ${collapsedLabel} panel`}
          className={cn(railClass, "cursor-pointer hover:bg-accent/40 transition-colors")}
        >
          <span className="text-[11px] font-medium text-muted-foreground [writing-mode:vertical-lr]">
            {collapsedLabel}
          </span>
          {collapsedCount && (
            <CountPill count={collapsedCount} className="text-[10px] text-muted-foreground/50" />
          )}
        </button>
      );
    }

    return (
      <div className={railClass}>
        <span className="text-[11px] font-medium text-muted-foreground [writing-mode:vertical-lr]">
          {collapsedLabel}
        </span>
        {collapsedCount && (
          <CountPill count={collapsedCount} className="text-[10px] text-muted-foreground/50" />
        )}
      </div>
    );
  }

  const addLocked = activeSection === PanelSection.Goals ? goalsLocked : sectionsLocked;
  const isInGoalFlow =
    activeSection === PanelSection.Goals && !goalsLocked && flow.step !== GoalFlowStep.Idle;
  const headerTitle = computeHeaderTitle(activeSection, flow.step);

  return (
    <div ref={panelRef} className="hidden md:block relative h-full min-h-0">
      <Card
        className={cn(
          "flex flex-col h-full overflow-clip transition-[width,box-shadow] duration-300 ease-in-out",
          isInGoalFlow
            ? "absolute inset-y-0 left-0 z-10 shadow-xl"
            : "relative shadow-sm"
        )}
        style={{ width: isInGoalFlow ? `${EXPANDED_WIDTH}px` : "100%" }}
      >
        <CardHeader className="p-4 pb-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {isInGoalFlow && (
                <button
                  type="button"
                  onClick={goalFlow.handleBack}
                  aria-label="Back"
                  className="rounded-md p-0.5 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
              {headerTitle ? (
                <h3 className="text-sm font-semibold text-foreground">{headerTitle}</h3>
              ) : (
                <CoachingSessionPanelSelector
                  activeSection={activeSection}
                  onSectionChange={onSectionChange}
                  counts={counts}
                />
              )}
            </div>
            <div className="flex items-center gap-1">
              {!isInGoalFlow && activeSection === PanelSection.Actions && scanStatus.some && (
                <SuggestionScanButton status={scanStatus.val} onStart={onStartScan} />
              )}
              {!isInGoalFlow && !addLocked && activeSection !== PanelSection.Topics && (
                <Button
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  disabled={
                    (isAddingAgreement && activeSection === PanelSection.Agreements) ||
                    (isAddingAction && activeSection === PanelSection.Actions) ||
                    (activeSection === PanelSection.Actions && activeActionTab === "due")
                  }
                  onClick={
                    activeSection === PanelSection.Goals
                      ? goalFlow.handleAddGoalClick
                      : activeSection === PanelSection.Actions
                        ? () => onAddingActionChange(true)
                        : () => onAddingAgreementChange(true)
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              )}
              {onToggleCollapsed && !isInGoalFlow && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground/60 hover:text-foreground"
                  onClick={onToggleCollapsed}
                  aria-label="Collapse panel"
                  title="Collapse"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin]">
          {activeSection === PanelSection.Topics ? (
            <TopicSectionContent
              topics={topics}
              viewerId={viewerId}
              onCreate={onTopicCreate}
              onEdit={onTopicEdit}
              onDelete={onTopicDelete}
              onReorder={onTopicReorder}
              readOnly={readOnly}
              addDisabled={newTopicLocked}
              canDeleteAny={canDeleteAnyTopic}
              onStatus={onTopicStatus}
              onInsertToNotes={onTopicInsertToNotes}
              resolveAuthorName={resolveTopicAuthorName}
              viewedAnchor={viewedAnchor}
            />
          ) : activeSection === PanelSection.Goals ? (
            <GoalFlowPages
              linkedGoals={linkedGoals}
              goalFlow={goalFlow}
              readOnly={goalsLocked}
              onUnlink={onUnlink}
              onUpdateGoal={onUpdateGoal}
              titlePrefill={goalTitlePrefill}
            />
          ) : activeSection === PanelSection.Agreements ? (
            <AgreementSectionContent
              agreements={agreements}
              locale={locale}
              isAddingAgreement={isAddingAgreement}
              onAddingAgreementChange={onAddingAgreementChange}
              agreementBodyAppend={agreementBodyAppend}
              onAgreementCreate={onAgreementCreate}
              onAgreementEdit={onAgreementEdit}
              onAgreementDelete={onAgreementDelete}
              readOnly={sectionsLocked}
            />
          ) : coachId && coachName && coacheeId && coacheeName ? (
            <ActionSectionContent
              reviewActions={reviewActions}
              sessionActions={sessionActions}
              actionSuggestions={actionSuggestions}
              suggestionsSettled={suggestionsSettled}
              reviewSuggestions={reviewSuggestions}
              dismissedSuggestions={dismissedSuggestions}
              viewer={viewer}
              onSuggestionAccept={onSuggestionAccept}
              onSuggestionDismiss={onSuggestionDismiss}
              onSuggestionRestore={onSuggestionRestore}
              onShowInTranscript={onShowInTranscript}
              sessionDateMap={sessionDateMap}
              locale={locale}
              coachId={coachId}
              coachName={coachName}
              coacheeId={coacheeId}
              coacheeName={coacheeName}
              isAddingAction={isAddingAction}
              onAddingActionChange={onAddingActionChange}
              actionBodyAppend={actionBodyAppend}
              onStatusChange={onStatusChange}
              onDueDateChange={onDueDateChange}
              onAssigneesChange={onAssigneesChange}
              onGoalChange={onGoalChange}
              onBodyChange={onBodyChange}
              goals={linkedGoals}
              onActionCreate={onActionCreate}
              onActionDelete={onActionDelete}
              deleteLocked={sectionsLocked}
              editsLocked={readOnly}
              onActiveTabChange={onActiveActionTabChange}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
