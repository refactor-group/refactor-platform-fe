"use client";

import { ChangedPill, YourTasksActionStep } from "@/components/ui/dashboard/your-tasks-action-step";
import { YourTasksPrepareStep } from "@/components/ui/dashboard/your-tasks-prepare-step";
import { PersonHeader } from "@/components/ui/person-header";
import { MobileFooterLayout, StepDialog, StepDialogHeight, StepDialogVariant } from "@/components/ui/step-dialog";
import { type YourTasksDialogModel, useYourTasksDialog } from "@/lib/hooks/use-your-tasks-dialog";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { TaskKind } from "@/lib/your-tasks";
import { goneLine } from "@/lib/your-tasks-copy";
import { type RailHeader, RailHeaderKind } from "@/lib/your-tasks-dialog-model";
import { isStepDone, StepStateKind } from "@/lib/your-tasks-dialog-state";
import type { Id } from "@/types/general";
import { Some } from "@/types/option";

interface YourTasksDialogProps {
  request: YourTasksRequest;
  onClose: () => void;
  locale: string;
}

function YourTasksRailHeader({ header }: { header: RailHeader }) {
  switch (header.kind) {
    case RailHeaderKind.Text:
      return (
        <p aria-live="polite" className="text-xs tabular-nums text-muted-foreground">
          {header.text}
        </p>
      );
    case RailHeaderKind.Person: {
      const { userId, initials, fullName, detail } = header;
      return <PersonHeader userId={userId} initials={initials} fullName={fullName} detail={Some(detail)} />;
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
  onClose: () => void;
}

function StepBody({ model, viewerId, timezone, locale, onClose }: StepBodyProps) {
  const { view } = model;
  if (view.state.kind === StepStateKind.Gone) return <p className="text-sm text-muted-foreground">{goneLine}</p>;
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return (
        <YourTasksPrepareStep
          session={view.session}
          draft={model.draft}
          edits={model.topicEdits}
          viewerId={viewerId}
          onClose={onClose}
        />
      );
    case TaskKind.ActionDue:
      if (view.action.none) return null;
      return (
        <YourTasksActionStep
          action={view.action.val}
          session={view.session}
          done={isStepDone(view.state)}
          now={model.now}
          onStatusChange={model.onStatusChange}
          onDueDateChange={model.onDueDateChange}
          onAssigneesChange={model.onAssigneesChange}
          viewerId={viewerId}
          timezone={timezone}
          locale={locale}
          onClose={onClose}
        />
      );
    default: {
      const _exhaustive: never = view.step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** The Your tasks work-through dialog: one step per task. */
export function YourTasksDialog({ request, onClose, locale }: YourTasksDialogProps) {
  const model = useYourTasksDialog(request, onClose);
  const viewerId = useAuthStore((state) => state.userId);
  const timezone = useUserTimezone();
  if (model.none) return null;
  const { dialog, railHeader } = model.val;
  return (
    <StepDialog
      open
      onClose={onClose}
      height={StepDialogHeight.Standard}
      variant={StepDialogVariant.Steps}
      mobileFooter={MobileFooterLayout.Stepper}
      closeLast
      railHeader={<YourTasksRailHeader header={railHeader} />}
      {...dialog}
      sublineAdornment={model.val.view.changed && <ChangedPill />}
    >
      <StepBody key={dialog.focusKey} model={model.val} viewerId={viewerId} timezone={timezone} locale={locale} onClose={onClose} />
    </StepDialog>
  );
}
