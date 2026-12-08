"use client";

import { YourTasksActionStep } from "@/components/ui/dashboard/your-tasks-action-step";
import { YourTasksPrepareStep } from "@/components/ui/dashboard/your-tasks-prepare-step";
import { PersonHeader } from "@/components/ui/person-header";
import { MobileFooterLayout, StepDialog, StepDialogHeight, StepDialogVariant } from "@/components/ui/step-dialog";
import {
  type CurrentBody,
  CurrentBodyKind,
  type RailHeader,
  RailHeaderKind,
  useYourTasksDialog,
} from "@/lib/hooks/use-your-tasks-dialog";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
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
  current: CurrentBody;
  viewerId: Id;
  timezone: string;
  locale: string;
  onClose: () => void;
}

function StepBody({ current, viewerId, timezone, locale, onClose }: StepBodyProps) {
  switch (current.kind) {
    case CurrentBodyKind.Prepare:
      return <YourTasksPrepareStep body={current} viewerId={viewerId} onClose={onClose} />;
    case CurrentBodyKind.Action:
      return <YourTasksActionStep body={current} viewerId={viewerId} timezone={timezone} locale={locale} onClose={onClose} />;
    default: {
      const _exhaustive: never = current;
      throw new Error(`Unhandled step body: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** The Your tasks work-through dialog: one step per task. */
export function YourTasksDialog({ request, onClose, locale }: YourTasksDialogProps) {
  const model = useYourTasksDialog(request, onClose);
  const viewerId = useAuthStore((state) => state.userId);
  const timezone = useUserTimezone();
  if (model.none) return null;
  const m = model.val;
  return (
    <StepDialog
      open
      onClose={onClose}
      title={m.title}
      height={StepDialogHeight.Standard}
      variant={StepDialogVariant.Steps}
      mobileFooter={MobileFooterLayout.Stepper}
      closeLast
      focusKey={m.focusKey}
      titleClamp={m.titleClamp}
      railHeader={<YourTasksRailHeader header={m.railHeader} />}
      rail={m.rail}
      stepTitle={m.stepTitle}
      stepSubline={m.stepSubline}
      lead={m.lead}
      position={m.position}
      onPrev={m.onPrev}
      onNext={m.onNext}
    >
      <StepBody
        key={m.focusKey}
        current={m.current}
        viewerId={viewerId}
        timezone={timezone}
        locale={locale}
        onClose={onClose}
      />
    </StepDialog>
  );
}
