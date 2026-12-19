import type { ReactNode, Ref } from "react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { CardError } from "@/components/ui/errors/card-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  columnLabel,
  columnVisibility,
  MEMBER_COLUMNS,
  MEMBER_GRID_SPACING,
} from "@/components/ui/members/list/member-columns";
import { ROW_RULE } from "@/components/ui/members/list/member-row";
import { MembersView } from "@/lib/members-list/view";
import type { NoMatchCopy } from "@/lib/members-list/copy";
import { type Option, Some } from "@/types/option";

export type MembersPanelState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "noMatch"; copy: NoMatchCopy }
  | { kind: "ready" };

interface MembersListPanelProps {
  state: MembersPanelState;
  view: MembersView;
  onRetry: () => void;
  /** Clears the search and the role filter. */
  onClearFilters: () => void;
  /** The view's body, shown when ready. */
  children: ReactNode;
  /** Shown under a ready body, above the panel's bottom edge. */
  footer: Option<ReactNode>;
  ref: Ref<HTMLDivElement>;
}

type PanelBodyProps = Omit<MembersListPanelProps, "footer" | "ref">;

// scroll-mt clears the sticky app header when paging scrolls the panel into view.
export function MembersListPanel({ footer, ref, ...body }: MembersListPanelProps) {
  return (
    <div ref={ref} className="scroll-mt-20 rounded-card border bg-card px-3 pb-1.5 pt-4">
      <PanelBody {...body} />
      {body.state.kind === "ready" && footer.some && footer.val}
    </div>
  );
}

function PanelBody({ state, view, onRetry, onClearFilters, children }: PanelBodyProps) {
  switch (state.kind) {
    case "loading":
      return (
        <>
          <ColumnHeader view={view} accessible={false} />
          <LoadingRows />
        </>
      );
    case "failed":
      return (
        <div className="flex min-h-[200px] flex-col px-3 pb-3.5 pt-2">
          <CardError title="Members did not load." retry={Some(onRetry)} />
        </div>
      );
    case "noMatch":
      return <NoMatch copy={state.copy} onClear={onClearFilters} />;
    case "ready":
      return <ViewFrame view={view}>{children}</ViewFrame>;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled members panel state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** All people is a table; By relationship is nested lists, its column header only visual (D5). */
function ViewFrame({ view, children }: { view: MembersView; children: ReactNode }) {
  switch (view) {
    case MembersView.AllPeople:
      return (
        <div role="table" aria-label="Members">
          <ColumnHeader view={view} accessible />
          {children}
        </div>
      );
    case MembersView.Relationship:
      return (
        <div>
          <ColumnHeader view={view} accessible={false} />
          {children}
        </div>
      );
    default: {
      const _exhaustive: never = view;
      throw new Error(`Unhandled members view: ${_exhaustive}`);
    }
  }
}

interface ColumnHeaderProps {
  view: MembersView;
  /** A table's header row; otherwise hidden from assistive tech. */
  accessible: boolean;
}

// Pinned under the 56px app header; no ancestor may set overflow, or it stops pinning. Folded rows need none.
function ColumnHeader({ view, accessible }: ColumnHeaderProps) {
  const { columns, grid, personHeaderInset } = MEMBER_COLUMNS[view];
  return (
    <div role={accessible ? "rowgroup" : undefined} aria-hidden={accessible ? undefined : true} className="sticky top-14 z-10 hidden bg-card md:block">
      <div
        role={accessible ? "row" : undefined}
        className={cn("grid pb-2 text-label font-medium text-muted-foreground", grid, MEMBER_GRID_SPACING)}
      >
        {columns.map((column, index) => (
          <span
            key={column}
            role={accessible ? "columnheader" : undefined}
            className={cn(columnVisibility(column), "min-w-0", index === 0 && personHeaderInset)}
          >
            {columnLabel(column)}
          </span>
        ))}
      </div>
    </div>
  );
}

function LoadingRows() {
  return (
    <div role="status" aria-label="Loading members">
      {[0, 1, 2, 3, 4].map((n) => (
        <div key={n} className={cn("flex min-h-[60px] items-center", ROW_RULE, MEMBER_GRID_SPACING)}>
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-[100px] rounded-full" />
            <Skeleton className="mt-2 h-2.5 w-[150px] rounded-full" />
          </div>
          <div className="hidden w-[274px] shrink-0 gap-3.5 md:flex">
            <Skeleton className="h-3 w-[60px] rounded-full" />
            <span className="w-9" />
            <Skeleton className="h-3 w-[110px] rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function NoMatch({ copy, onClear }: { copy: NoMatchCopy; onClear: () => void }) {
  return (
    <div className="flex min-h-[200px] flex-col items-center justify-center gap-1.5 p-6 text-center">
      <p className="text-sm font-medium text-foreground">{copy.title}</p>
      <p className="text-item text-muted-foreground">{copy.hint}</p>
      <Button variant="secondary" size="sm" className="mt-2.5" onClick={onClear}>
        {copy.clearLabel}
      </Button>
    </div>
  );
}
