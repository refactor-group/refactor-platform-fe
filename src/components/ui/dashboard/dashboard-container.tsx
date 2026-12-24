"use client";

import { useCallback, useState } from "react";
import { SessionRequestDialog } from "@/components/ui/coaching-sessions/session-request-dialog";
import { SessionRequestReviewDialog } from "@/components/ui/coaching-sessions/session-request-review-dialog";
import { GoalsOverviewCard } from "@/components/ui/dashboard/goals-overview-card";
import { NextSessionCard } from "@/components/ui/dashboard/next-session-card";
import { SessionCancellations } from "@/components/ui/dashboard/session-cancellations";
import { SessionMoveRequests } from "@/components/ui/dashboard/session-move-requests";
import { SessionRequestAnswer } from "@/components/ui/dashboard/session-request-answer";
import { TodaysBriefingPanel } from "@/components/ui/dashboard/todays-briefing-panel";
import { WeekPanel } from "@/components/ui/dashboard/week-grid/week-panel";
import { useWeekHeaderFocus } from "@/components/ui/dashboard/week-grid/week-panel-header";
import { YourTasksCards } from "@/components/ui/dashboard/your-tasks-cards";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import { isAnswer } from "@/lib/coaching-session-request";
import { useCoachingSessionRequests } from "@/lib/hooks/use-coaching-session-requests";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useAutoSelectSingleRelationship } from "@/lib/hooks/use-auto-select-single-relationship";
import { useForgetRelationshipOutsideOrganization } from "@/lib/hooks/use-forget-relationship-outside-organization";
import { useRequestSession } from "@/lib/hooks/use-request-session";
import { useScheduleSession } from "@/lib/hooks/use-schedule-session";
import { useSessionMoveRequests } from "@/lib/hooks/use-session-move-requests";
import { useSessionRequestsToReview } from "@/lib/hooks/use-session-requests-to-review";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { None, Some } from "@/types/option";

export function DashboardContainer() {
  // The dashboard has no relationship selector, so single-relationship users
  // are auto-selected here for NextSessionCard and GoalsOverviewCard.
  const { currentOrganizationId } = useCurrentOrganization();
  const relationshipList = useCoachingRelationshipList(currentOrganizationId);
  const {
    relationships,
    isLoading: isLoadingRelationships,
    isError: relationshipsError,
    refresh: refreshRelationships,
  } = relationshipList;
  const {
    currentCoachingRelationshipId,
    setCurrentCoachingRelationshipId,
    resetCoachingRelationshipState,
  } = useCurrentCoachingRelationship();
  const currentRelationshipId = currentCoachingRelationshipId ? Some(currentCoachingRelationshipId) : None;
  useForgetRelationshipOutsideOrganization({
    relationships,
    isLoading: isLoadingRelationships,
    isError: !!relationshipsError,
    currentId: currentRelationshipId,
    forget: resetCoachingRelationshipState,
  });
  useAutoSelectSingleRelationship(
    relationships,
    isLoadingRelationships,
    currentCoachingRelationshipId,
    setCurrentCoachingRelationshipId
  );

  const organizationId = currentOrganizationId ? Some(currentOrganizationId) : None;
  const requestList = useCoachingSessionRequests(organizationId, relationships);
  const { requests, shown, now } = requestList;
  const requestSession = useRequestSession({
    requests,
    relationships,
    refreshRelationships,
    currentRelationshipId,
  });
  const headerFocus = useWeekHeaderFocus();
  const moveRequests = useSessionMoveRequests({ organizationId, relationships, now, returnFocus: headerFocus.focus });
  const newSessionOpen = useNewSessionDialogStore((state) => state.open.some);
  const scheduling = newSessionOpen || requestSession.dialog.some;
  const { review, open: openReview } = useSessionRequestsToReview({
    shown,
    now,
    reads: [relationshipList, requestList],
    held: scheduling || moveRequests.reviewing,
    returnFocus: headerFocus.focusRequest,
  });

  const { requestNotice, schedule } = useScheduleSession({
    organizationId,
    relationships,
    asking: requestSession,
    fallbackFocus: headerFocus.focus,
  });
  const openMoveSession = useNewSessionDialogStore((state) => state.openMoveSession);
  const [refreshNextSession, setRefreshNextSession] = useState<(() => void) | null>(() => null);

  // Stable, so the card's onRefreshNeeded effect doesn't refire every render.
  const handleNextSessionRefreshNeeded = useCallback(
    (refreshFn: () => void) => setRefreshNextSession(() => refreshFn),
    [],
  );

  const handleSeriesMutated = useCallback(() => {
    refreshNextSession?.();
  }, [refreshNextSession]);

  return (
    <>
      <TodaysBriefingPanel>
        <NextSessionCard
          onCreateSession={() => schedule(None)}
          onRefreshNeeded={handleNextSessionRefreshNeeded}
        />
        <GoalsOverviewCard />
        <YourTasksCards />
      </TodaysBriefingPanel>

      <div className="mt-8 w-full">
        <WeekPanel
          onReschedule={openMoveSession}
          onSeriesMutated={handleSeriesMutated}
          onSchedule={schedule}
          requestNotice={requestNotice}
          requests={{
            shown,
            headerFocus,
            changeFor: requestSession.changeFor,
            sending: requestSession.sending,
            review,
          }}
        />
      </div>
      {requestSession.dialog.some && <SessionRequestDialog {...requestSession.dialog.val} />}
      {openReview.some && (
        <SessionRequestReviewDialog key={openReview.val.reviewed.request.id} {...openReview.val} now={now} />
      )}
      <SessionMoveRequests {...moveRequests} now={now} held={scheduling || openReview.some} />
      {shown.filter(isAnswer).map((answer) => (
        <SessionRequestAnswer key={answer.request.id} shown={answer} />
      ))}
      <SessionCancellations
        organizationId={organizationId}
        relationships={relationships}
        held={scheduling || openReview.some || moveRequests.reviewing}
      />
    </>
  );
}
