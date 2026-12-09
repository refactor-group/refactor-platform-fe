"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { AssigneePickerPopover, DueDatePicker, resolveAssignees } from "@/components/ui/coaching-sessions/action-card-parts";
import { NonMemberIdsProvider } from "@/components/ui/coaching-sessions/non-member-ids-context";
import { PlaceholderBar } from "@/components/ui/dashboard/briefing-card";
import { Pill } from "@/components/ui/pill";
import { ActionStatusControl } from "@/components/ui/status/action-status-control";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isOverdue } from "@/lib/actions-due";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { useGoal } from "@/lib/api/goals";
import { Seat, nonMemberIds, participantName, seatParticipant } from "@/lib/participants";
import { sessionStartIn, weekdayDate } from "@/lib/session-window";
import { firstNamesOf } from "@/lib/your-tasks-dialog-model";
import {
  actionFieldLabel,
  assigneesText,
  changeDueLabel,
  changedLabel,
  dueTodayText,
  fromSessionText,
  fromSessionTooltip,
  overdueText,
  statusDurationText,
} from "@/lib/your-tasks-copy";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL_COLUMN = "w-[84px]";

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2.5 sm:min-h-0">
      <span className={`${LABEL_COLUMN} shrink-0 text-label text-muted-foreground`}>{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
    </div>
  );
}

interface LinkRowProps {
  label: string;
  href: string;
  /** None while loading. */
  text: Option<string>;
  placeholderWidth: string;
  tooltip: Option<string>;
  onClose: () => void;
}

function WithTooltip({ tooltip, children }: { tooltip: Option<string>; children: ReactNode }) {
  if (tooltip.none) return children;
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent>{tooltip.val}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function LinkRow({ label, href, text, placeholderWidth, tooltip, onClose }: LinkRowProps) {
  return (
    <FieldRow label={label}>
      {text.none ? (
        <PlaceholderBar className={`h-3 ${placeholderWidth}`} />
      ) : (
        <WithTooltip tooltip={tooltip}>
          <Link
            href={href}
            onClick={onClose}
            className={`inline-flex min-w-0 items-center gap-1 rounded-sm text-sm text-foreground underline-offset-4 hover:underline ${FOCUS_RING}`}
          >
            <span className="truncate">{text.val}</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" aria-hidden />
          </Link>
        </WithTooltip>
      )}
    </FieldRow>
  );
}

interface StatusRowProps {
  action: Action;
  now: DateTime;
  onStatusChange: (status: ItemStatus) => void;
}

function SupportingText({ children }: { children: ReactNode }) {
  return <span className="truncate text-sm tabular-nums text-muted-foreground">{children}</span>;
}

function StatusRow({ action, now, onStatusChange }: StatusRowProps) {
  return (
    <FieldRow label={actionFieldLabel.status}>
      <ActionStatusControl status={action.status} onStatusChange={onStatusChange} />
      <SupportingText>{statusDurationText(action.status_changed_at, now)}</SupportingText>
    </FieldRow>
  );
}

function dueTextOf(action: Action, dueBy: DateTime, now: DateTime, done: boolean): { text: string; className: string } {
  const due = dueBy.setZone(now.zone);
  if (done) return { text: weekdayDate(due), className: "text-muted-foreground" };
  if (isOverdue(action, now)) return { text: overdueText(dueBy, now), className: OVERDUE_META_CLASS };
  if (due.hasSame(now, "day")) return { text: dueTodayText, className: OVERDUE_META_CLASS };
  return { text: weekdayDate(due), className: "text-foreground" };
}

interface DueRowProps {
  action: Action;
  dueBy: DateTime;
  done: boolean;
  now: DateTime;
  locale: string;
  onDueDateChange: (date: DateTime) => void;
}

function DueRow({ action, dueBy, done, now, locale, onDueDateChange }: DueRowProps) {
  const due = dueTextOf(action, dueBy, now, done);
  return (
    <FieldRow label={actionFieldLabel.due}>
      <span className={cn("truncate text-sm tabular-nums", due.className)}>{due.text}</span>
      <div className="ml-auto shrink-0">
        <DueDatePicker
          value={dueBy}
          onChange={onDueDateChange}
          locale={locale}
          trigger={
            <button
              type="button"
              className={`rounded-sm text-sm text-ink-2 underline underline-offset-4 transition-colors duration-150 hover:text-foreground ${FOCUS_RING}`}
            >
              {changeDueLabel}
            </button>
          }
        />
      </div>
    </FieldRow>
  );
}

interface AssigneesRowProps {
  action: Action;
  session: EnrichedCoachingSession;
  viewerId: Id;
  onAssigneesChange: (assigneeIds: Id[]) => void;
}

function AssigneesRow({ action, session, viewerId, onAssigneesChange }: AssigneesRowProps) {
  const { relationship, participants } = session;
  if (!relationship || participants.none) return null;
  const rel = { ...relationship, participants: participants.val };
  const coach = seatParticipant(rel, Seat.Coach);
  const coachee = seatParticipant(rel, Seat.Coachee);
  const assigneeIds = action.assignee_ids ?? [];
  const { allAssignees, resolvedAssignees } = resolveAssignees(
    assigneeIds,
    coach.id,
    participantName(coach),
    coachee.id,
    participantName(coachee)
  );
  const toggle = (id: Id) =>
    onAssigneesChange(assigneeIds.includes(id) ? assigneeIds.filter((a) => a !== id) : [...assigneeIds, id]);
  const names = assigneesText(
    assigneeIds.includes(viewerId),
    firstNamesOf(session, assigneeIds.filter((id) => id !== viewerId))
  );
  return (
    <FieldRow label={actionFieldLabel.assignedTo}>
      <TooltipProvider delayDuration={300}>
        <NonMemberIdsProvider ids={nonMemberIds(rel)}>
          <AssigneePickerPopover
            allAssignees={allAssignees}
            resolvedAssignees={resolvedAssignees}
            assigneeIds={assigneeIds}
            onToggle={toggle}
          />
        </NonMemberIdsProvider>
      </TooltipProvider>
      {names.some && <SupportingText>{names.val}</SupportingText>}
    </FieldRow>
  );
}

function GoalRow({ goalId, sessionId, onClose }: { goalId: Id; sessionId: Id; onClose: () => void }) {
  const { goal, isLoading, isError } = useGoal(goalId);
  if (isError) return null;
  return (
    <LinkRow
      label={actionFieldLabel.goal}
      href={`/coaching-sessions/${sessionId}?panel=goals`}
      text={isLoading ? None : Some(goal.title)}
      placeholderWidth="w-2/5"
      tooltip={None}
      onClose={onClose}
    />
  );
}

function FromRow({ sourceId, timezone, onClose }: { sourceId: Id; timezone: string; onClose: () => void }) {
  const { coachingSession, isLoading, isError } = useCoachingSession(sourceId);
  if (isError) return null;
  return (
    <LinkRow
      label={actionFieldLabel.from}
      href={`/coaching-sessions/${sourceId}?panel=actions`}
      text={isLoading ? None : Some(fromSessionText(sessionStartIn(coachingSession.date, timezone)))}
      placeholderWidth="w-1/3"
      tooltip={Some(fromSessionTooltip)}
      onClose={onClose}
    />
  );
}

/** The action changed since the viewer reviewed it. */
export function ChangedPill() {
  return <Pill className="bg-brand-tint text-brand-strong">{changedLabel}</Pill>;
}

interface YourTasksActionStepProps {
  action: Action;
  session: EnrichedCoachingSession;
  done: boolean;
  changed: boolean;
  /** In the user's zone. */
  now: DateTime;
  onStatusChange: (status: ItemStatus) => void;
  onDueDateChange: (date: DateTime) => void;
  onAssigneesChange: (assigneeIds: Id[]) => void;
  viewerId: Id;
  timezone: string;
  locale: string;
  onClose: () => void;
}

/** An Action due step's body: one card of the action's fields. */
export function YourTasksActionStep({
  action,
  session,
  done,
  changed,
  now,
  onStatusChange,
  onDueDateChange,
  onAssigneesChange,
  viewerId,
  timezone,
  locale,
  onClose,
}: YourTasksActionStepProps) {
  return (
    <>
      {/* TODO: move beside the subline once StepDialog takes a subline adornment (PR #604). */}
      {changed && (
        <div className="mb-3">
          <ChangedPill />
        </div>
      )}
      <div className="divide-y divide-hairline rounded-xl border bg-card">
        <StatusRow action={action} now={now} onStatusChange={onStatusChange} />
        {action.due_by.some && (
          <DueRow
            action={action}
            dueBy={action.due_by.val}
            done={done}
            now={now}
            locale={locale}
            onDueDateChange={onDueDateChange}
          />
        )}
        <AssigneesRow action={action} session={session} viewerId={viewerId} onAssigneesChange={onAssigneesChange} />
        {action.goal_id.some && <GoalRow goalId={action.goal_id.val} sessionId={session.id} onClose={onClose} />}
        <FromRow sourceId={action.coaching_session_id} timezone={timezone} onClose={onClose} />
      </div>
    </>
  );
}
