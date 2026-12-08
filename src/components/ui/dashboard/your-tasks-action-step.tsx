"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { DueDatePicker } from "@/components/ui/coaching-sessions/action-card-parts";
import { PlaceholderBar } from "@/components/ui/dashboard/briefing-card";
import { ActionStatusControl } from "@/components/ui/status/action-status-control";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import { isOverdue } from "@/lib/actions-due";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { useGoal } from "@/lib/api/goals";
import type { CurrentBody, CurrentBodyKind } from "@/lib/hooks/use-your-tasks-dialog";
import { otherParticipantInSession, participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { sessionStartIn, weekdayDate } from "@/lib/session-window";
import { isStepDone } from "@/lib/your-tasks-dialog-model";
import {
  actionFieldLabel,
  changeDueLabel,
  dueTodayText,
  fromSessionText,
  overdueText,
  sinceText,
} from "@/lib/your-tasks-copy";
import type { Action } from "@/types/action";
import type { Id, ItemStatus } from "@/types/general";

type ActionBody = Extract<CurrentBody, { kind: CurrentBodyKind.Action }>;

const LINK_CLASS =
  "inline-flex min-w-0 items-center gap-1 rounded-sm text-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2.5 sm:min-h-0">
      <span className="w-[84px] shrink-0 text-label text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
    </div>
  );
}

function RowLink({ href, onClose, children }: { href: string; onClose: () => void; children: ReactNode }) {
  return (
    <Link href={href} onClick={onClose} className={LINK_CLASS}>
      <span className="truncate">{children}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" aria-hidden />
    </Link>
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

interface DueText {
  text: string;
  className: string;
}

function dueTextOf(action: Action, dueBy: DateTime, now: DateTime, done: boolean): DueText {
  if (done) return { text: weekdayDate(dueBy.setZone(now.zone)), className: "text-muted-foreground" };
  if (isOverdue(action, now)) return { text: overdueText(dueBy, now), className: OVERDUE_META_CLASS };
  if (dueBy.setZone(now.zone).hasSame(now, "day")) return { text: dueTodayText, className: OVERDUE_META_CLASS };
  return { text: weekdayDate(dueBy.setZone(now.zone)), className: "text-foreground" };
}

interface DueRowProps {
  action: Action;
  dueBy: DateTime;
  done: boolean;
  timezone: string;
  locale: string;
  onDueDateChange: (date: DateTime) => void;
}

function DueRow({ action, dueBy, done, timezone, locale, onDueDateChange }: DueRowProps) {
  const due = dueTextOf(action, dueBy, DateTime.now().setZone(timezone), done);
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
              className="rounded-sm text-sm text-ink-2 underline underline-offset-4 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {changeDueLabel}
            </button>
          }
        />
      </div>
    </FieldRow>
  );
}

function WithRow({ body, viewerId }: { body: ActionBody; viewerId: Id }) {
  const other = otherParticipantInSession(body.view.session, viewerId);
  if (other.none) return null;
  const person = other.val;
  return (
    <FieldRow label={actionFieldLabel.with}>
      <PersonAvatar userId={person.id} initials={initialsOf(person.first_name, person.last_name)} size={26} />
      <span className="truncate text-sm text-foreground">{participantName(person)}</span>
    </FieldRow>
  );
}

function GoalRow({ goalId, sessionId, onClose }: { goalId: Id; sessionId: Id; onClose: () => void }) {
  const { goal, isLoading, isError } = useGoal(goalId);
  if (isError) return null;
  return (
    <FieldRow label={actionFieldLabel.goal}>
      {isLoading ? (
        <PlaceholderBar className="h-3 w-2/5" />
      ) : (
        <RowLink href={`/coaching-sessions/${sessionId}?panel=goals`} onClose={onClose}>
          {goal.title}
        </RowLink>
      )}
    </FieldRow>
  );
}

function FromRow({ sourceId, timezone, onClose }: { sourceId: Id; timezone: string; onClose: () => void }) {
  const { coachingSession, isLoading, isError } = useCoachingSession(sourceId);
  if (isError) return null;
  return (
    <FieldRow label={actionFieldLabel.from}>
      {isLoading ? (
        <PlaceholderBar className="h-3 w-1/3" />
      ) : (
        <RowLink href={`/coaching-sessions/${sourceId}?panel=actions`} onClose={onClose}>
          {fromSessionText(sessionStartIn(coachingSession.date, timezone))}
        </RowLink>
      )}
    </FieldRow>
  );
}

interface YourTasksActionStepProps {
  body: ActionBody;
  viewerId: Id;
  timezone: string;
  locale: string;
  onClose: () => void;
}

/** An Action due step's body: one card of the action's fields. */
export function YourTasksActionStep({ body, viewerId, timezone, locale, onClose }: YourTasksActionStepProps) {
  const { view, onStatusChange, onDueDateChange } = body;
  if (view.action.none) return null;
  const action = view.action.val;
  return (
    <div className="divide-y divide-hairline rounded-xl border bg-card">
      <StatusRow action={action} timezone={timezone} onStatusChange={onStatusChange} />
      {action.due_by.some && (
        <DueRow
          action={action}
          dueBy={action.due_by.val}
          done={isStepDone(view.state)}
          timezone={timezone}
          locale={locale}
          onDueDateChange={onDueDateChange}
        />
      )}
      <WithRow body={body} viewerId={viewerId} />
      {action.goal_id.some && <GoalRow goalId={action.goal_id.val} sessionId={view.step.sessionId} onClose={onClose} />}
      <FromRow sourceId={action.coaching_session_id} timezone={timezone} onClose={onClose} />
    </div>
  );
}
