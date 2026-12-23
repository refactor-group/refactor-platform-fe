"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { focusContent, keepOpenForToasts } from "@/components/ui/step-dialog";
import { cn } from "@/components/lib/utils";
import { timeRange } from "@/lib/coaching-session-countdown";
import type { RequestedTimeCheck } from "@/lib/move-request";
import { DECLINE_NOTE_LIMIT, RequestAction, typedNote } from "@/lib/request-sending";
import { weekdayDate } from "@/lib/session-window";
import type { Option } from "@/types/option";
import { RequestNote } from "./request-note";
import { RequestNoteField } from "./request-note-field";

interface RequestTime {
  label: string;
  start: DateTime;
  minutes: number;
  /** The time being asked for. */
  requested: boolean;
}

export interface RequestReviewDialogProps {
  open: boolean;
  title: string;
  subtitle: Option<string>;
  times: RequestTime[];
  check: RequestedTimeCheck;
  acceptLabel: string;
  requesterFirstName: string;
  note: Option<string>;
  /** The answer being sent. */
  sending: Option<RequestAction>;
  onAccept: () => void;
  onPickAnother: () => void;
  onDecline: (note: Option<string>) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** Where whoever schedules answers a request. The caller sends the answer. */
export function RequestReviewDialog({
  open,
  title,
  subtitle,
  times,
  check,
  acceptLabel,
  requesterFirstName,
  note,
  sending,
  onAccept,
  onPickAnother,
  onDecline,
  onClose,
  onCloseAutoFocus,
}: RequestReviewDialogProps) {
  const [declining, setDeclining] = useState(false);
  const [message, setMessage] = useState("");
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
        aria-describedby={undefined}
      >
        <DialogHeader className="min-w-0 px-4 sm:pl-0">
          <DialogTitle className="leading-snug [overflow-wrap:anywhere]">{title}</DialogTitle>
          {subtitle.some && (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{subtitle.val}</p>
          )}
        </DialogHeader>
        <dl className={cn("grid grid-cols-1 gap-2.5", times.length > 1 && "sm:grid-cols-2")}>
          {times.map((time) => (
            <TimeCard key={time.label} {...time} />
          ))}
        </dl>
        {declining ? (
          <>
            <RequestNoteField
              label={`Message to ${requesterFirstName} (optional)`}
              value={message}
              maxLength={DECLINE_NOTE_LIMIT}
              onChange={setMessage}
              readOnly={sending.some}
              autoFocus
            />
            <DialogFooter className={ACTIONS}>
              <Button
                variant="tertiary"
                className={ACTION}
                disabled={sending.some}
                onClick={() => setDeclining(false)}
              >
                Back
              </Button>
              <AnswerButton
                answer={RequestAction.Decline}
                sending={sending}
                onClick={() => onDecline(typedNote(message))}
              >
                Decline request
              </AnswerButton>
            </DialogFooter>
          </>
        ) : (
          <>
            <CheckLine busy={check.kind === "busy"} line={check.line} />
            {note.some && <RequestNote note={note.val} />}
            <DialogFooter className={ACTIONS}>
              <Button
                variant="tertiary"
                className={ACTION}
                disabled={sending.some}
                onClick={() => setDeclining(true)}
              >
                Decline…
              </Button>
              <Button variant="secondary" className={ACTION} disabled={sending.some} onClick={onPickAnother}>
                Pick another time…
              </Button>
              {check.kind !== "passed" && (
                <AnswerButton answer={RequestAction.Accept} sending={sending} onClick={onAccept}>
                  {acceptLabel}
                </AnswerButton>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ACTIONS = "gap-2 sm:flex-wrap sm:space-x-0";
const ACTION = "min-h-11 modal:min-h-10";

interface AnswerButtonProps extends ButtonProps {
  answer: RequestAction;
  sending: Option<RequestAction>;
}

function AnswerButton({ answer, sending, children, ...props }: AnswerButtonProps) {
  return (
    <Button className={ACTION} disabled={sending.some} {...props}>
      {sending.some && sending.val === answer && <Spinner aria-hidden />}
      {children}
    </Button>
  );
}

function TimeCard({ label, start, minutes, requested }: RequestTime) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3.5 py-3 text-sm tabular-nums",
        requested ? "border-brand bg-brand-tint" : "text-muted-foreground"
      )}
    >
      <dt className={cn("text-label font-medium", requested && "text-brand-strong")}>{label}</dt>
      <dd>{weekdayDate(start)}</dd>
      <dd>{timeRange(start, start.plus({ minutes }))}</dd>
    </div>
  );
}

function CheckLine({ busy, line }: { busy: boolean; line: string }) {
  return (
    <p
      role="status"
      className={cn("flex min-w-0 gap-1.5 text-sm tabular-nums", busy ? "text-warning-text" : "text-muted-foreground")}
    >
      {busy && <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
    </p>
  );
}
