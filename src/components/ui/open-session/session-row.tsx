import { ChevronRight } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import type { MenuSession } from "@/components/ui/open-session/types";
import { listDate } from "@/lib/session-window";
import type { Id } from "@/types/general";

export const ROW_BASE =
  "flex w-full items-center gap-2.5 rounded-input text-left transition-colors duration-150 focus-visible:outline-none focus-visible:bg-fill";

export function RowChevron() {
  return (
    <ChevronRight
      aria-hidden
      data-slot="row-chevron"
      className="h-[13px] w-[13px] shrink-0 text-faint"
    />
  );
}

function CurrentChip() {
  return (
    <span className="rounded-full border border-brand-border bg-card px-[7px] py-0.5 text-tiny text-brand">
      Current
    </span>
  );
}

function LiveDot() {
  return (
    <span
      aria-hidden
      className="h-1.5 w-1.5 rounded-full bg-brand animate-live-pulse"
    />
  );
}

function ListSubline({ session, isFuture }: { session: MenuSession; isFuture: boolean }) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-xs",
        session.liveness === "none" ? "text-muted-foreground" : "text-brand"
      )}
    >
      {session.liveness === "live" && <LiveDot />}
      {isFuture ? "Upcoming" : "Previous"}
    </span>
  );
}

interface SessionRowProps {
  session: MenuSession;
  isCurrent: boolean;
  now: DateTime;
  onSelect: (id: Id) => void;
}

/** The list rows' fixed date column, shared with their loading placeholders. */
export const LIST_DATE_COLUMN = "w-[92px] shrink-0";

export function SessionRow({ session, isCurrent, now, onSelect }: SessionRowProps) {
  const isFuture = session.start.toMillis() >= now.toMillis();
  return (
    <button
      type="button"
      aria-current={isCurrent ? "true" : undefined}
      onClick={() => onSelect(session.id)}
      className={cn(
        ROW_BASE,
        "min-h-11 px-2.5 py-[5px] hover:bg-well",
        isFuture && "opacity-75",
        isCurrent && "bg-brand-tint"
      )}
    >
      <span className={cn(LIST_DATE_COLUMN, "text-label tabular-nums text-muted-foreground")}>
        {listDate(session.start)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-item font-medium">{session.title}</span>
        <ListSubline session={session} isFuture={isFuture} />
      </span>
      {isCurrent ? <CurrentChip /> : <RowChevron />}
    </button>
  );
}
