"use client";

import { AppliesToStep } from "@/components/ui/new-session/applies-to-step";
import { RepeatStep } from "@/components/ui/new-session/repeat-step";
import { ResolveStep } from "@/components/ui/new-session/resolve-step";
import { RescheduleSummary } from "@/components/ui/new-session/reschedule-summary";
import { ScheduleSummary } from "@/components/ui/new-session/schedule-summary";
import { WhenStep } from "@/components/ui/new-session/when-step";
import { WhoStep } from "@/components/ui/new-session/who-step";
import { PersonHeader } from "@/components/ui/person-header";
import { flatRail, StepDialog, StepDialogHeight, StepDialogVariant } from "@/components/ui/step-dialog";
import { useNewSessionDialog } from "@/lib/hooks/use-new-session-dialog";
import { NO_SERIES, type SeriesLoad, useLoadedSeries } from "@/lib/hooks/use-schedule-data";
import type { FixedPersonModel, NewSessionDialogModel } from "@/lib/new-session-dialog-model";
import { StepKind } from "@/lib/scheduling";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";
import type { ReactNode } from "react";

interface StepContent {
  title: string;
  subline?: string;
  body: ReactNode;
}

function stepContent(model: NewSessionDialogModel): StepContent {
  switch (model.step) {
    case StepKind.Who:
      return { title: "Who this session is with", body: <WhoStep {...model.who} /> };
    case StepKind.When:
      return { title: "When", body: <WhenStep {...model.when} /> };
    case StepKind.Repeat:
      return { title: "Repeat", body: <RepeatStep {...model.repeat} /> };
    case StepKind.Resolve:
      return model.resolve.some
        ? { title: "Resolve overlap", subline: model.resolve.val.subline, body: <ResolveStep {...model.resolve.val} /> }
        : { title: "Resolve overlap", body: null };
    case StepKind.AppliesTo: {
      const { subline } = model.appliesTo;
      return {
        title: "Applies to",
        subline: subline.some ? subline.val : undefined,
        body: <AppliesToStep {...model.appliesTo} />,
      };
    }
    default: {
      const _exhaustive: never = model.step;
      throw new Error(`Unhandled step: ${_exhaustive}`);
    }
  }
}

interface NewSessionDialogProps {
  request: NewSessionRequest;
  onClose: () => void;
}

export function NewSessionDialog({ request, onClose }: NewSessionDialogProps) {
  const seriesId = request.kind === "move" ? request.session.coaching_session_series_id : None;
  return seriesId.some ? (
    <SeriesSessionDialog seriesId={seriesId.val} request={request} onClose={onClose} />
  ) : (
    <NewSessionDialogView request={request} series={NO_SERIES} onClose={onClose} />
  );
}

/** Mounted only for a session in a series, so a one-off never fetches one. */
function SeriesSessionDialog({ seriesId, ...props }: NewSessionDialogProps & { seriesId: Id }) {
  const series = useLoadedSeries(seriesId);
  return <NewSessionDialogView {...props} series={series} />;
}

function railFooter({ summary, moves }: NewSessionDialogModel) {
  if (summary.some) return <ScheduleSummary {...summary.val} />;
  if (moves.some) return <RescheduleSummary moves={moves.val} />;
  return undefined;
}

function FixedPersonHeader({ detail, requested, ...person }: FixedPersonModel) {
  const trailing = requested.some
    ? Some(<span className="w-full truncate font-medium text-brand-strong">{requested.val}</span>)
    : None;
  return <PersonHeader {...person} detail={Some(detail)} trailing={trailing} />;
}

/** What opened it may be gone by the time the dialog closes, so its own way back is used. */
function closeFocus(request: NewSessionRequest) {
  const own = request.kind === "answer" ? Some(request) : request.kind === "schedule" ? request.ask : None;
  if (own.none) return undefined;
  return (event: Event) => {
    event.preventDefault();
    own.val.returnFocus();
  };
}

function NewSessionDialogView({
  request,
  series,
  onClose,
}: NewSessionDialogProps & { series: SeriesLoad }) {
  const model = useNewSessionDialog(request, series, onClose);
  const content = stepContent(model);
  return (
    <StepDialog
      open
      onClose={onClose}
      onCloseAutoFocus={closeFocus(request)}
      title={model.title}
      swappedIn={request.kind === "schedule" && request.ask.some && request.ask.val.resumed}
      height={StepDialogHeight.Tall}
      variant={StepDialogVariant.Steps}
      railHeader={model.fixedPerson.some ? <FixedPersonHeader {...model.fixedPerson.val} /> : undefined}
      rail={flatRail(model.rail)}
      railFooter={railFooter(model)}
      sheetSummary={model.sheetSummary}
      stepTitle={content.title}
      stepSubline={content.subline}
      lead={model.lead}
      position={model.position}
      onPrev={model.onPrev}
      onNext={model.onNext}
    >
      {content.body}
    </StepDialog>
  );
}
