"use client";

import { useState } from "react";
import { ChevronLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CountPill } from "@/components/ui/count-pill";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { GoalFlowStep } from "@/components/ui/coaching-sessions/goal-flow";
import { GoalFlowPages, computePanelCounts, computeHeaderTitle } from "@/components/ui/coaching-sessions/coaching-session-panel";
import { CoachingSessionPanelSelector, PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";
import { AgreementSectionContent } from "@/components/ui/coaching-sessions/agreement-section-content";
import { ActionSectionContent } from "@/components/ui/coaching-sessions/action-section-content";
import { TopicSectionContent } from "@/components/ui/coaching-sessions/topic-section-content";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { PANEL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { SuggestionScanButton } from "@/components/ui/coaching-sessions/suggestion-scan-button";
import type { CoachingSessionPanelSharedProps } from "@/components/ui/coaching-sessions/coaching-session-panel";
import type { Id } from "@/types/general";

export function CoachingSessionPanelMobile({
  linkedGoals,
  goalFlow,
  onUnlink,
  onUpdateGoal,
  goalsLocked = false,
  sectionsLocked = false,
  newTopicLocked = false,
  readOnly = false,
  activeSection,
  onSectionChange,
  topics,
  viewerId,
  onTopicCreate,
  onTopicEdit,
  onTopicDelete,
  onTopicInsertToNotes,
  onTopicReorder,
  canDeleteAnyTopic,
  onTopicStatus,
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
  reviewSheetPending,
  onReviewSheetClosed,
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
}: CoachingSessionPanelSharedProps) {
  const [isOpen, setIsOpen] = useState(false);

  // A review link holds the sheet open on a phone until it's closed; the desktop panel already shows.
  const desktop = useMediaQuery(PANEL_DESKTOP_QUERY);
  const sheetOpen = isOpen || (reviewSheetPending && desktop.some && !desktop.val);
  const closeSheet = () => {
    setIsOpen(false);
    onReviewSheetClosed();
  };

  // Wrap onUnlink to close the sheet so the undo toast is accessible
  const handleUnlink = (goalId: string) => {
    closeSheet();
    onUnlink(goalId);
  };

  const { flow } = goalFlow;
  const addLocked = activeSection === PanelSection.Goals ? goalsLocked : sectionsLocked;
  const isInGoalFlow =
    activeSection === PanelSection.Goals && !goalsLocked && flow.step !== GoalFlowStep.Idle;
  const headerTitle = computeHeaderTitle(activeSection, flow.step);
  const counts = computePanelCounts(
    linkedGoals,
    agreements,
    reviewActions,
    sessionActions,
    topics,
    actionSuggestions.length
  );

  // Close the sheet first so the transcript is visible.
  const handleShowInTranscript = onShowInTranscript
    ? (segmentId: Id) => {
        closeSheet();
        onShowInTranscript(segmentId);
      }
    : undefined;

  // Reset flow when sheet closes
  const handleOpenChange = (open: boolean) => {
    if (!open && flow.step !== GoalFlowStep.Idle) {
      goalFlow.handleCancel();
    }
    if (open) setIsOpen(true);
    else closeSheet();
  };

  // Trigger button label
  const sectionLabels: Record<PanelSection, string> = {
    [PanelSection.Topics]: "Topics",
    [PanelSection.Goals]: "Goals",
    [PanelSection.Agreements]: "Agreements",
    [PanelSection.Actions]: "Actions",
  };
  const triggerLabel = sectionLabels[activeSection];
  const triggerCount = counts[activeSection] || undefined;

  return (
    <div className="md:hidden">
      {/* Trigger button */}
      <Button
        variant="outline"
        size="sm"
        className="h-8 gap-1.5 text-xs"
        onClick={() => setIsOpen(true)}
      >
        {triggerLabel}
        {triggerCount && (
          <CountPill count={triggerCount} />
        )}
      </Button>

      {/* Sheet overlay */}
      <Sheet open={sheetOpen} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[85vh] flex flex-col rounded-t-xl p-0"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{triggerLabel}</SheetTitle>
            <SheetDescription>Manage {triggerLabel.toLowerCase()} for this coaching session.</SheetDescription>
          </SheetHeader>

          {/* Panel header — outside scroll container so section headers don't overlap */}
          <div className="shrink-0 bg-background border-b border-border/50 px-4 py-3 rounded-t-xl">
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
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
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
                onUnlink={handleUnlink}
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
                onShowInTranscript={handleShowInTranscript}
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
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
