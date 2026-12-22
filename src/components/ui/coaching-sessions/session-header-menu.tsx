"use client";

import { createElement, forwardRef, Fragment, useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/components/lib/utils";
import { DeleteSessionDialog } from "@/components/ui/dashboard/delete-session-dialog";
import { isDestructive, sessionActionIcon, sessionActionTestId } from "@/components/ui/dashboard/session-action-meta";
import { StopRecordingDialog } from "@/components/ui/coaching-sessions/stop-recording-dialog";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useDeleteSessionAction } from "@/lib/hooks/use-delete-session-action";
import { useSessionHeaderNearest } from "@/lib/hooks/use-session-header-nearest";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { otherParticipantOf } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import {
  SessionAction,
  SessionActionGroup,
  headerActionContext,
  sessionActionLabel,
  sessionHeaderActionsFor,
  type SessionActionItem,
} from "@/lib/session-actions";
import { copyCoachingSessionLinkWithToast } from "@/lib/session-link";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import { isRecordingStoppable } from "@/types/meeting-recording";
import { None, Some, type Option } from "@/types/option";

export interface SessionHeaderMenuLoaded {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
}

interface SessionHeaderMenuProps {
  /** None until the session and its relationship have loaded. */
  loaded: Option<SessionHeaderMenuLoaded>;
  controlsRecording: boolean;
}

const TRIGGER_OPEN = "data-[state=open]:bg-brand-tint data-[state=open]:text-brand-strong";
const ROW = "min-h-9 gap-2.5 rounded-input px-2.5 py-1.5 text-item font-medium";
const ICON = "h-[15px] w-[15px] shrink-0 text-ink-2";
const DESTRUCTIVE_ROW = "text-destructive focus:text-destructive focus:bg-destructive/10";

const SEPARATED_GROUPS: ReadonlySet<SessionActionGroup> = new Set([
  SessionActionGroup.Recording,
  SessionActionGroup.Destructive,
]);

/** Session actions that need the list read's copy of the session. */
/** The session as a list read with include=relationship returns it, from what the page already loaded. */
function withRelationship(
  session: CoachingSession,
  { participants, ...relationship }: CoachingRelationshipWithUserNames
): EnrichedCoachingSession {
  return { ...session, relationship, participants: Some(participants), topics: None, viewer_last_viewed_at: None };
}

export function SessionHeaderMenu({ loaded, controlsRecording }: SessionHeaderMenuProps) {
  if (loaded.none) return <MenuTrigger disabled />;
  return <LoadedSessionHeaderMenu {...loaded.val} controlsRecording={controlsRecording} />;
}

const MenuTrigger = forwardRef<HTMLButtonElement, ButtonProps>((props, ref) => (
  <Button ref={ref} variant="secondary" size="icon-sm" className={TRIGGER_OPEN} aria-label="More for this session" {...props}>
    <MoreHorizontal />
  </Button>
));
MenuTrigger.displayName = "MenuTrigger";

function LoadedSessionHeaderMenu({
  session,
  relationship,
  controlsRecording,
}: SessionHeaderMenuLoaded & { controlsRecording: boolean }) {
  const userId = useAuthStore((s) => s.userId);
  const timezone = useUserTimezone();
  const { now } = useCoachingSessionCountdown();
  const isCancelled = useIsCoachingSessionCancelled();
  const { refresh: refreshSession } = useCurrentCoachingSession();
  const { recording, stopRecording } = useMeetingRecording(session.id);
  const nearest = useSessionHeaderNearest(session);
  const openSchedule = useNewSessionDialogStore((s) => s.openSchedule);
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);
  const [stopOpen, setStopOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Opened from a click or menu item, not a dialog trigger, so Radix has nothing to refocus.
  const focusTrigger = (event: Event) => {
    event.preventDefault();
    triggerRef.current?.focus();
  };
  useRefreshWhenScheduleDialogCloses(nearest.refresh);

  const deleteAction = useDeleteSessionAction({
    userTimezone: timezone,
    deleteAndSettle: async () => {
      await CoachingSessionApi.delete(session.id);
      // The read now answers 410, which shows the page's cancelled state in place.
      await refreshSession();
    },
  });

  const context = headerActionContext({
    session,
    relationship,
    now,
    timezone,
    isCancelled,
    laterSessionBooked: nearest.laterSessionBooked,
    recordingStoppable: controlsRecording && !!recording && isRecordingStoppable(recording.status),
  });
  const items = sessionHeaderActionsFor(context);

  const stop = () =>
    stopRecording().catch((err) => {
      console.error("Failed to stop recording:", err);
      toast.error("Couldn't stop recording");
    });

  const enriched = withRelationship(session, relationship);

  const run = (action: SessionAction) => {
    switch (action) {
      case SessionAction.ShareLink:
        void copyCoachingSessionLinkWithToast(session.id);
        return;
      case SessionAction.Reschedule:
        openMoveSession(enriched);
        return;
      case SessionAction.ScheduleNext:
        openSchedule(None, Some(otherParticipantOf(relationship, userId).id));
        return;
      case SessionAction.StopRecording:
        setStopOpen(true);
        return;
      case SessionAction.DeleteSession:
        deleteAction.request(enriched);
        return;
      case SessionAction.OpenSession:
      case SessionAction.ViewSeries:
      case SessionAction.EditSeries:
      case SessionAction.ResendInvite:
      case SessionAction.DeleteSeries:
        return;
      default: {
        const _exhaustive: never = action;
        throw new Error(`Unhandled action: ${_exhaustive}`);
      }
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <MenuTrigger ref={triggerRef} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-[220px] p-1.5">
          {items.map((item, i) => (
            <Fragment key={item.action}>
              {i > 0 && SEPARATED_GROUPS.has(item.group) && items[i - 1].group !== item.group && (
                <DropdownMenuSeparator className="-mx-1.5 bg-hairline" />
              )}
              <SessionHeaderMenuItem
                item={item}
                label={sessionActionLabel(item.action, session, context)}
                onSelect={() => run(item.action)}
              />
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <StopRecordingDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        onCloseAutoFocus={focusTrigger}
        onStop={stop}
      />
      <DeleteSessionDialog {...deleteAction.dialog} onCloseAutoFocus={focusTrigger} />
    </>
  );
}

function SessionHeaderMenuItem({
  item,
  label,
  onSelect,
}: {
  item: SessionActionItem;
  label: string;
  onSelect: () => void;
}) {
  const destructive = isDestructive(item.group);
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      data-testid={sessionActionTestId(item.action)}
      className={cn(ROW, destructive && DESTRUCTIVE_ROW)}
    >
      {createElement(sessionActionIcon(item.action), { className: cn(ICON, destructive && "text-destructive") })}
      {label}
    </DropdownMenuItem>
  );
}

/** A later session booked from the scheduling dialog hides Schedule next without a reload. */
function useRefreshWhenScheduleDialogCloses(refresh: () => void) {
  const dialogOpen = useNewSessionDialogStore((s) => s.open.some);
  const wasOpen = useRef(dialogOpen);
  useEffect(() => {
    if (wasOpen.current && !dialogOpen) refresh();
    wasOpen.current = dialogOpen;
  }, [dialogOpen, refresh]);
}
