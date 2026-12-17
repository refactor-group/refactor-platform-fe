"use client";

import { PlaceholderBar } from "@/components/ui/dashboard/briefing-card";
import { ChangedPill, YourTasksActionStep } from "@/components/ui/dashboard/your-tasks-action-step";
import { YourTasksPrepareStep } from "@/components/ui/dashboard/your-tasks-prepare-step";
import { PersonHeader } from "@/components/ui/person-header";
import { JoinedTimezoneLabel } from "@/components/ui/timezone/timezone-label";
import { useOverrideZoneLabel } from "@/lib/hooks/use-override-zone-label";
import { MobileFooterLayout, StepDialog, StepDialogHeight, StepDialogVariant, flatRail } from "@/components/ui/step-dialog";
import { type YourTasksDialogModel, useYourTasksDialog } from "@/lib/hooks/use-your-tasks-dialog";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { TaskKind } from "@/lib/your-tasks";
import { goneLine } from "@/lib/your-tasks-copy";
import { type RailHeader, RailHeaderKind, dialogTitle } from "@/lib/your-tasks-dialog-model";
import { isStepDone, shownAction, StepStateKind } from "@/lib/your-tasks-dialog-state";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";

interface YourTasksDialogProps {
  request: YourTasksRequest;
  onClose: () => void;
  locale: string;
}

function YourTasksRailHeader({ header }: { header: RailHeader }) {
  const zone = useOverrideZoneLabel();
  const label = zone.some ? Some(<JoinedTimezoneLabel text={zone.val} />) : None;
  switch (header.kind) {
    case RailHeaderKind.Text:
      return (
        <p className="text-xs tabular-nums text-muted-foreground">
          <span aria-live="polite">{header.text}</span>
          {label.some && label.val}
        </p>
      );
    case RailHeaderKind.Person: {
      const { userId, initials, fullName, detail } = header;
      return (
        <PersonHeader userId={userId} initials={initials} fullName={fullName} detail={Some(detail)} trailing={label} />
      );
    }
    default: {
      const _exhaustive: never = header;
      throw new Error(`Unhandled rail header: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

interface StepBodyProps {
  model: YourTasksDialogModel;
  viewerId: Id;
  timezone: string;
  locale: string;
}

function StepBody({ model, viewerId, timezone, locale }: StepBodyProps) {
  const { view } = model;
  if (view.state.kind === StepStateKind.Gone) return <p className="text-sm text-muted-foreground">{goneLine}</p>;
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return (
        <YourTasksPrepareStep
          session={view.session}
          draft={model.draft}
          addDisabled={view.state.kind === StepStateKind.Saving}
          edits={model.topicEdits}
          viewerId={viewerId}
        />
      );
    case TaskKind.ActionDue:
      if (view.action.none) return null;
      return (
        <YourTasksActionStep
          action={shownAction(view.action.val, view.state)}
          session={view.session}
          done={isStepDone(view.state)}
          now={model.dueNow}
          onStatusChange={model.onStatusChange}
          onDueDateChange={model.onDueDateChange}
          onAssigneesChange={model.onAssigneesChange}
          viewerId={viewerId}
          timezone={timezone}
          locale={locale}
        />
      );
    default: {
      const _exhaustive: never = view.step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function LoadingRailHeader() {
  return (
    <div className="flex items-center gap-3">
      <PlaceholderBar className="h-9 w-9 shrink-0 rounded-full" />
      <div className="flex-1 space-y-2">
        <PlaceholderBar className="h-3 w-3/5" />
        <PlaceholderBar className="h-2.5 w-2/5" />
      </div>
    </div>
  );
}

function LoadingBody() {
  return (
    <div data-testid="your-tasks-dialog-placeholder" aria-busy="true" className="space-y-2">
      <PlaceholderBar className="h-12 w-full rounded-xl" />
      <PlaceholderBar className="h-12 w-full rounded-xl" />
    </div>
  );
}

const SHELL = {
  open: true,
  height: StepDialogHeight.Standard,
  variant: StepDialogVariant.Steps,
  mobileFooter: MobileFooterLayout.Stepper,
  closeLast: true,
} as const;

const LOADING_STEP = {
  rail: flatRail([]),
  stepTitle: "",
  lead: { kind: "none" },
  position: { index: 0, total: 0 },
  onPrev: None,
  onNext: None,
} as const;

/** The Your tasks work-through dialog: one step per task. */
export function YourTasksDialog({ request, onClose, locale }: YourTasksDialogProps) {
  const model = useYourTasksDialog(request, onClose);
  const viewerId = useAuthStore((state) => state.userId);
  const timezone = useUserTimezone();
  if (model.none) {
    if (request.kind !== "session") return null;
    return (
      <StepDialog {...SHELL} onClose={onClose} title={dialogTitle(request)} railHeader={<LoadingRailHeader />} {...LOADING_STEP}>
        <LoadingBody />
      </StepDialog>
    );
  }
  const { dialog, railHeader } = model.val;
  return (
    <StepDialog
      {...SHELL}
      onClose={onClose}
      railHeader={<YourTasksRailHeader header={railHeader} />}
      {...dialog}
      sublineAdornment={model.val.view.changed && <ChangedPill />}
    >
      <StepBody key={dialog.focusKey} model={model.val} viewerId={viewerId} timezone={timezone} locale={locale} />
    </StepDialog>
  );
}
