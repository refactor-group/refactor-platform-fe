"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { DueDatePicker } from "@/components/ui/coaching-sessions/action-card-parts";
import { PlaceholderBar } from "@/components/ui/dashboard/briefing-card";
import { ActionStatusControl } from "@/components/ui/status/action-status-control";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isOverdue } from "@/lib/actions-due";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { useGoal } from "@/lib/api/goals";
import { sessionStartIn, weekdayDate } from "@/lib/session-window";
import { personOf } from "@/lib/your-tasks-dialog-model";
import {
  actionFieldLabel,
  changeDueLabel,
  dueTodayText,
  fromSessionText,
  fromSessionTooltip,
  overdueText,
  sinceText,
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
  timezone: string;
  onStatusChange: (status: ItemStatus) => void;
}

function StatusRow({ action, timezone, onStatusChange }: StatusRowProps) {
  return (
    <FieldRow label={actionFieldLabel.status}>
      <ActionStatusControl status={action.status} onStatusChange={onStatusChange} />
      <span className="truncate text-sm tabular-nums text-muted-foreground">
        {sinceText(action.status_changed_at.setZone(timezone))}
      </span>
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

function WithRow({ session, viewerId }: { session: EnrichedCoachingSession; viewerId: Id }) {
  const person = personOf(session, viewerId);
  if (person.none) return null;
  const { userId, initials, fullName } = person.val;
  return (
    <FieldRow label={actionFieldLabel.with}>
      <PersonAvatar userId={userId} initials={initials} size={26} />
      <span className="truncate text-sm text-foreground">{fullName}</span>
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

interface YourTasksActionStepProps {
  action: Action;
  session: EnrichedCoachingSession;
  done: boolean;
  /** In the user's zone. */
  now: DateTime;
  onStatusChange: (status: ItemStatus) => void;
  onDueDateChange: (date: DateTime) => void;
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
  now,
  onStatusChange,
  onDueDateChange,
  viewerId,
  timezone,
  locale,
  onClose,
}: YourTasksActionStepProps) {
  return (
    <div className="divide-y divide-hairline rounded-xl border bg-card">
      <StatusRow action={action} timezone={timezone} onStatusChange={onStatusChange} />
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
      <WithRow session={session} viewerId={viewerId} />
      {action.goal_id.some && <GoalRow goalId={action.goal_id.val} sessionId={session.id} onClose={onClose} />}
      <FromRow sourceId={action.coaching_session_id} timezone={timezone} onClose={onClose} />
    </div>
  );
}
