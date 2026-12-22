"use client";

import { TriangleAlert } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { focusContent, keepOpenForToasts } from "@/components/ui/step-dialog";
import { cn } from "@/components/lib/utils";
import {
  checkRequestedTime,
  MOVE_REQUEST_CONSEQUENCE,
  MoveRequestAnswer,
  moveToLabel,
  type RequestedTimeCheck,
  type RequestedTimeInput,
  requestedTimeLine,
  reviewTitle,
  sessionTimeText,
} from "@/lib/move-request";
import type { Option } from "@/types/option";

interface MoveRequestReviewDialogProps extends RequestedTimeInput {
  open: boolean;
  requesterFirstName: string;
  sessionTitle: Option<string>;
  current: DateTime;
  note: Option<string>;
  zone: string;
  /** The answer being sent. */
  sending: Option<MoveRequestAnswer>;
  onMove: () => void;
  onPickAnother: () => void;
  onDecline: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** Where whoever schedules answers a request to move a session. The caller sends the answer. */
export function MoveRequestReviewDialog({
  open,
  requesterFirstName,
  sessionTitle,
  current,
  note,
  zone,
  sending,
  onMove,
  onPickAnother,
  onDecline,
  onClose,
  onCloseAutoFocus,
  ...requestedTime
}: MoveRequestReviewDialogProps) {
  const { minutes, now } = requestedTime;
  const requested = requestedTime.requested.setZone(zone);
  const check = checkRequestedTime({ ...requestedTime, requested });
  const passed = check.kind === "passed";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && sending.none) onClose();
      }}
    >
      <DialogContent
        className="max-h-dvh overflow-y-auto outline-none"
        onOpenAutoFocus={focusContent}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={keepOpenForToasts}
        // Radix warns about a missing description unless this is cleared explicitly.
        {...(passed && { "aria-describedby": undefined })}
      >
        <DialogHeader className="min-w-0 px-4 sm:pl-0">
          <DialogTitle className="leading-snug [overflow-wrap:anywhere]">{reviewTitle(requesterFirstName)}</DialogTitle>
          {sessionTitle.some && (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{sessionTitle.val}</p>
          )}
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <TimeCard label="Current" start={current.setZone(zone)} minutes={minutes} />
          <TimeCard label="Requested" start={requested} minutes={minutes} requested />
        </dl>
        <CheckLine check={check} zone={zone} />
        {note.some && (
          <blockquote className="min-w-0 whitespace-pre-wrap rounded-input border px-3 py-2.5 text-sm text-ink-2 [overflow-wrap:anywhere]">
            {note.val}
          </blockquote>
        )}
        {!passed && <DialogDescription>{MOVE_REQUEST_CONSEQUENCE}</DialogDescription>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {!passed && (
            <AnswerButton answer={MoveRequestAnswer.Move} sending={sending} onClick={onMove}>
              {moveToLabel(requested, now)}
            </AnswerButton>
          )}
          <Button variant="secondary" className={ACTION} disabled={sending.some} onClick={onPickAnother}>
            Pick another time…
          </Button>
          <AnswerButton answer={MoveRequestAnswer.Decline} sending={sending} variant="tertiary" onClick={onDecline}>
            Decline
          </AnswerButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ACTION = "min-h-11 modal:min-h-10";

interface AnswerButtonProps extends ButtonProps {
  answer: MoveRequestAnswer;
  sending: Option<MoveRequestAnswer>;
}

function AnswerButton({ answer, sending, children, ...props }: AnswerButtonProps) {
  return (
    <Button className={ACTION} disabled={sending.some} {...props}>
      {sending.some && sending.val === answer && <Spinner aria-hidden />}
      {children}
    </Button>
  );
}

interface TimeCardProps {
  label: string;
  start: DateTime;
  minutes: number;
  requested?: boolean;
}

function TimeCard({ label, start, minutes, requested = false }: TimeCardProps) {
  const { day, time } = sessionTimeText(start, minutes);
  return (
    <div
      className={cn(
        "rounded-xl border px-3.5 py-3 text-sm tabular-nums",
        requested ? "border-brand bg-brand-tint" : "text-muted-foreground"
      )}
    >
      <dt className={cn("text-label font-medium", requested && "text-brand-strong")}>{label}</dt>
      <dd>{day}</dd>
      <dd>{time}</dd>
    </div>
  );
}

function CheckLine({ check, zone }: { check: RequestedTimeCheck; zone: string }) {
  const busy = check.kind === "busy";
  return (
    <p
      role="status"
      className={cn("flex min-w-0 gap-1.5 text-sm tabular-nums", busy ? "text-warning-text" : "text-muted-foreground")}
    >
      {busy && <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{requestedTimeLine(check, zone)}</span>
    </p>
  );
}
