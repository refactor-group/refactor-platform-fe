"use client";

import {
  type ComponentProps,
  createElement,
  forwardRef,
  Fragment,
  type ReactNode,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Info, MoreHorizontal } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InfoPopoverContent } from "@/components/ui/info-popover-content";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/components/lib/utils";
import { DeleteSessionDialog } from "@/components/ui/dashboard/delete-session-dialog";
import { isDestructive, sessionActionIcon, sessionActionTestId } from "@/components/ui/dashboard/session-action-meta";
import { MoveRequestDialog } from "@/components/ui/coaching-sessions/move-request-dialog";
import { StopRecordingDialog } from "@/components/ui/coaching-sessions/stop-recording-dialog";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useDeleteSessionAction } from "@/lib/hooks/use-delete-session-action";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useOnClose } from "@/lib/hooks/use-on-close";
import { useRequestNewTime } from "@/lib/hooks/use-request-new-time";
import { useSessionHeaderNearest } from "@/lib/hooks/use-session-header-nearest";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { MOVE_REQUEST_TITLE, moveRequestTooLateText } from "@/lib/move-request";
import { otherParticipantOf } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import {
  SessionAction,
  SessionActionGroup,
  headerActionContext,
  sessionActionLabel,
  sessionHeaderActionsFor,
  sessionRemovalFor,
  type SessionActionContext,
  type SessionActionItem,
} from "@/lib/session-actions";
import { copyCoachingSessionLinkWithToast } from "@/lib/session-link";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSession, withRelationship } from "@/types/coaching-session";
import { isRecordingStoppable } from "@/types/meeting-recording";
import { None, Some, unwrapOr, type Option } from "@/types/option";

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
const SHEET_ROW =
  "flex min-h-12 w-full items-center gap-2.5 rounded-input px-2.5 text-left text-item font-medium outline-none transition-colors hover:bg-well focus-visible:bg-well";
const SHEET_DESTRUCTIVE_ROW = "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10";

const TOO_LATE_ROW = "min-w-0 flex-1 whitespace-nowrap pr-1 text-faint focus:text-faint";
const INFO_LABEL = `About ${MOVE_REQUEST_TITLE}`;

const SEPARATED_GROUPS: ReadonlySet<SessionActionGroup> = new Set([
  SessionActionGroup.Recording,
  SessionActionGroup.Destructive,
]);

interface MenuRow {
  item: SessionActionItem;
  label: string;
  /** A divider goes above it. */
  separated: boolean;
  /** Why it can't be chosen; None when it can. */
  tooLate: Option<string>;
}

function tooLateFor(action: SessionAction, { moveRequest }: SessionActionContext): Option<string> {
  return action === SessionAction.RequestNewTime && moveRequest.kind === "tooLate"
    ? Some(moveRequestTooLateText(moveRequest))
    : None;
}

interface MenuViewProps {
  rows: MenuRow[];
  onChoose: (row: MenuRow) => void;
  trigger: ReactNode;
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
  const { state, now } = useCoachingSessionCountdown();
  const isCancelled = useIsCoachingSessionCancelled();
  const { refresh: refreshSession } = useCurrentCoachingSession();
  const { recording, stopRecording } = useMeetingRecording(session.id);
  const nearest = useSessionHeaderNearest(session);
  const openSchedule = useNewSessionDialogStore((s) => s.openSchedule);
  const openMoveSession = useNewSessionDialogStore((s) => s.openMoveSession);
  const [stopOpen, setStopOpen] = useState(false);
  const { menu: triggerRef, requestNewTime: requestFromMark, focusMark } = useSessionHeaderControls();
  const openedFromMark = useRef(false);
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  // Opened from a click or menu item, not a dialog trigger, so Radix has nothing to refocus.
  const focusTrigger = (event: Event) => {
    event.preventDefault();
    triggerRef.current?.focus();
  };
  // A later session booked from the scheduling dialog hides Schedule next without a reload.
  useOnClose(useNewSessionDialogStore((s) => s.open.some), nearest.refresh);

  const deleteAction = useDeleteSessionAction({
    userTimezone: timezone,
    deleteAndSettle: async () => {
      await CoachingSessionApi.delete(session.id);
      // The read now answers 410, which shows the page's cancelled state in place.
      await refreshSession();
    },
  });

  const requestNewTime = useRequestNewTime({ session, relationship, now, isCancelled });

  const openRequest = (fromMark: boolean) => {
    openedFromMark.current = fromMark;
    requestNewTime.request();
  };
  useImperativeHandle(requestFromMark, () => () => openRequest(true));

  const context = headerActionContext({
    session,
    relationship,
    state,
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
        deleteAction.request(enriched, sessionRemovalFor(context.isLocked));
        return;
      case SessionAction.RequestNewTime:
        openRequest(false);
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

  const rows: MenuRow[] = items.map((item, i) => ({
    item,
    label: sessionActionLabel(item.action, session, context),
    separated: i > 0 && SEPARATED_GROUPS.has(item.group) && items[i - 1].group !== item.group,
    tooLate: tooLateFor(item.action, context),
  }));
  const view: MenuViewProps = {
    rows,
    onChoose: (row) => run(row.item.action),
    trigger: <MenuTrigger ref={triggerRef} />,
  };

  return (
    <>
      {desktop ? <MenuDropdown {...view} /> : <MenuSheet {...view} />}
      <StopRecordingDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        onCloseAutoFocus={focusTrigger}
        onStop={stop}
      />
      <DeleteSessionDialog {...deleteAction.dialog} onCloseAutoFocus={focusTrigger} />
      {requestNewTime.dialog.some && (
        <MoveRequestDialog
          {...requestNewTime.dialog.val}
          onCloseAutoFocus={(event) => {
            focusTrigger(event);
            if (openedFromMark.current) focusMark();
          }}
        />
      )}
    </>
  );
}

function MenuDropdown({ rows, onChoose, trigger }: MenuViewProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[220px] p-1.5">
        {rows.map((row) => (
          <Fragment key={row.item.action}>
            {row.separated && <DropdownMenuSeparator className="-mx-1.5 bg-hairline" />}
            {row.tooLate.some ? (
              <TooLateMenuItems row={row} info={row.tooLate.val} />
            ) : (
              <SessionHeaderMenuItem row={row} onSelect={() => onChoose(row)} />
            )}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuSheet({ rows, onChoose, trigger }: MenuViewProps) {
  const [open, setOpen] = useState(false);
  const choose = (row: MenuRow) => {
    setOpen(false);
    onChoose(row);
  };
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} trigger={Some({ element: trigger, onOpen: () => setOpen(true) })}>
      <SheetTitle className="sr-only">More for this session</SheetTitle>
      <div className="overflow-y-auto px-2.5 pb-4 pt-3">
        {rows.map((row) => (
          <Fragment key={row.item.action}>
            {row.separated && <div aria-hidden className="mx-1 my-1 h-px bg-hairline" />}
            {row.tooLate.some ? (
              <TooLateSheetRow row={row} info={row.tooLate.val} />
            ) : (
              <SheetMenuRow row={row} onClick={() => choose(row)} />
            )}
          </Fragment>
        ))}
      </div>
    </BottomSheet>
  );
}

function SheetMenuRow({ row, className, ...props }: { row: MenuRow } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-testid={sessionActionTestId(row.item.action)}
      className={cn(SHEET_ROW, isDestructive(row.item.group) && SHEET_DESTRUCTIVE_ROW, className)}
      {...props}
    >
      <RowContent row={row} />
    </button>
  );
}

function TooLateSheetRow({ row, info }: { row: MenuRow; info: string }) {
  const [explained, setExplained] = useState(false);
  const infoId = useId();
  return (
    <>
      <div className="flex items-center">
        <SheetMenuRow row={row} aria-disabled className="min-w-0 flex-1 text-faint hover:bg-transparent" />
        <button
          type="button"
          aria-label={INFO_LABEL}
          aria-expanded={explained}
          aria-controls={infoId}
          onClick={() => setExplained((shown) => !shown)}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink-2 outline-none transition-colors hover:bg-fill focus-visible:bg-fill"
        >
          <Info aria-hidden className="h-4 w-4" />
        </button>
      </div>
      <p id={infoId} hidden={!explained} className="px-2.5 pb-2 text-sm text-muted-foreground">
        {info}
      </p>
    </>
  );
}

function RowContent({ row: { item, label, tooLate } }: { row: MenuRow }) {
  const icon = createElement(sessionActionIcon(item.action), {
    className: cn(ICON, isDestructive(item.group) && "text-destructive", tooLate.some && "text-faint"),
  });
  return (
    <>
      {icon}
      {label}
    </>
  );
}

function SessionHeaderMenuItem({ row, className, ...props }: { row: MenuRow } & ComponentProps<typeof DropdownMenuItem>) {
  return (
    <DropdownMenuItem
      data-testid={sessionActionTestId(row.item.action)}
      className={cn(ROW, isDestructive(row.item.group) && DESTRUCTIVE_ROW, className)}
      {...props}
    >
      <RowContent row={row} />
    </DropdownMenuItem>
  );
}

const keepMenuOpen = (event: Event) => event.preventDefault();

/** Hovering the menu moves focus to it, which would otherwise close the popover. */
function ignoreFocusInMenu(event: Event) {
  if (event.target instanceof Element && event.target.closest('[role="menu"]')) event.preventDefault();
}

/** Two menu items side by side, so the arrow keys reach both; a button can't sit inside an item. */
function TooLateMenuItems({ row, info }: { row: MenuRow; info: string }) {
  return (
    <div role="none" className="flex items-center">
      {/* Radix's own `disabled` would take it out of the arrow keys' path. */}
      <SessionHeaderMenuItem row={row} aria-disabled onSelect={keepMenuOpen} className={TOO_LATE_ROW} />
      <Popover>
        <PopoverTrigger asChild>
          <DropdownMenuItem
            aria-label={INFO_LABEL}
            onSelect={keepMenuOpen}
            className="h-8 w-8 shrink-0 justify-center rounded-full p-0 text-ink-2"
          >
            <Info aria-hidden className="h-4 w-4" />
          </DropdownMenuItem>
        </PopoverTrigger>
        <InfoPopoverContent
          title={MOVE_REQUEST_TITLE}
          info={info}
          align="end"
          sideOffset={8}
          onFocusOutside={ignoreFocusInMenu}
        />
      </Popover>
    </div>
  );
}
