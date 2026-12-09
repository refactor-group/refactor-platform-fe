import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { CheckDisc } from "@/components/ui/check-disc";
import { ROW_BASE, RowChevron } from "@/components/ui/open-session/session-row";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import type { TaskWindow } from "@/lib/briefing-window";
import { otherParticipantInSession } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { sessionStartIn } from "@/lib/session-window";
import type { TaskSessionRow } from "@/lib/your-tasks";
import { rowSummaryParts, rowTime, settledSummary, settledTag, type SummaryPart } from "@/lib/your-tasks-copy";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";
import type { Participant } from "@/types/participant";

const ROW_CLASS = cn(ROW_BASE, "rounded-xl border px-3 py-2.5");

interface YourTasksSessionRowProps {
  row: TaskSessionRow;
  window: TaskWindow;
  viewerId: Id;
  timezone: string;
  settled: boolean;
  onOpen: (taskId: string) => void;
}

function Leading({ person, settled }: { person: Option<Participant>; settled: boolean }) {
  if (settled) return <CheckDisc size={28} tone="positive" />;
  if (person.none) return null;
  return (
    <PersonAvatar
      userId={person.val.id}
      initials={initialsOf(person.val.first_name, person.val.last_name)}
      size={28}
      className="shrink-0"
    />
  );
}

const SEPARATOR = "\u00a0· ";

function NameLine({ person, time, settled }: { person: Option<Participant>; time: string; settled: boolean }) {
  return (
    <span className="flex min-w-0 text-item">
      {person.some && (
        <span className={cn("min-w-0 truncate font-medium", settled && "text-positive")}>{person.val.first_name}</span>
      )}
      {/* sr-only, not hidden, so phones still read the time once */}
      <span className="sr-only shrink-0 text-muted-foreground sm:not-sr-only sm:whitespace-nowrap">
        {person.some && SEPARATOR}
        {time}
      </span>
    </span>
  );
}

function Summary({ time, parts }: { time: string; parts: SummaryPart[] }) {
  const items = [
    { text: time, urgent: false, continues: false, phoneOnly: true },
    ...parts.map((part) => ({ ...part, phoneOnly: false })),
  ];
  return (
    <span className="block text-xs text-muted-foreground sm:truncate">
      {items.map((item, i) => (
        <span key={item.text} className={cn(item.phoneOnly && "sm:hidden")} aria-hidden={item.phoneOnly || undefined}>
          <span className={cn("whitespace-nowrap", item.urgent && OVERDUE_META_CLASS)}>{item.text}</span>
          {i < items.length - 1 && (items[i + 1].continues ? " " : SEPARATOR)}
        </span>
      ))}
    </span>
  );
}

function RowBody({ row, window, viewerId, timezone, settled }: Omit<YourTasksSessionRowProps, "onOpen">) {
  const person = otherParticipantInSession(row.session, viewerId);
  const time = rowTime(window, sessionStartIn(row.session.date, timezone));
  const parts = settled ? [{ text: settledSummary, urgent: false, continues: false }] : rowSummaryParts(row);
  return (
    <>
      <Leading person={person} settled={settled} />
      <span className="min-w-0 flex-1">
        <NameLine person={person} time={time} settled={settled} />
        <Summary time={time} parts={parts} />
      </span>
      {settled ? (
        <span className="shrink-0 text-xs font-medium text-positive">{settledTag}</span>
      ) : (
        <span className="hidden sm:inline-flex">
          <RowChevron />
        </span>
      )}
    </>
  );
}

/** One session's tasks on the Your tasks card. A settled row is finished and no longer opens. */
export function YourTasksSessionRow(props: YourTasksSessionRowProps) {
  const { row, settled, onOpen } = props;
  if (settled) {
    return (
      <div className={cn(ROW_CLASS, "bg-positive-wash animate-row-settle motion-reduce:animate-none")}>
        <RowBody {...props} />
      </div>
    );
  }
  return (
    <button type="button" className={cn(ROW_CLASS, "hover:bg-well")} onClick={() => onOpen(row.firstTaskId)}>
      <RowBody {...props} />
    </button>
  );
}
