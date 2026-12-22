"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { focusContent, keepOpenForToasts } from "@/components/ui/step-dialog";
import { cn } from "@/components/lib/utils";
import { timeRange } from "@/lib/coaching-session-countdown";
import {
  checkRequestedTime,
  DECLINE_NOTE_LIMIT,
  MoveRequestAction,
  moveToLabel,
  type RequestedTimeInput,
  typedNote,
} from "@/lib/move-request";
import { weekdayDate } from "@/lib/session-window";
import type { Option } from "@/types/option";
import { MoveRequestNote } from "./move-request-note";
import { MoveRequestNoteField } from "./move-request-note-field";

interface MoveRequestReviewDialogProps extends RequestedTimeInput {
  open: boolean;
  requesterFirstName: string;
  sessionTitle: Option<string>;
  current: DateTime;
  note: Option<string>;
  zone: string;
  /** The answer being sent. */
  sending: Option<MoveRequestAction>;
  onMove: () => void;
  onPickAnother: () => void;
  onDecline: (note: Option<string>) => void;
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
  const [declining, setDeclining] = useState(false);
  const [message, setMessage] = useState("");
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
        {...((passed || declining) && { "aria-describedby": undefined })}
      >
        <DialogHeader className="min-w-0 px-4 sm:pl-0">
          <DialogTitle className="leading-snug [overflow-wrap:anywhere]">
            {requesterFirstName} asked for a new time
          </DialogTitle>
          {sessionTitle.some && (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{sessionTitle.val}</p>
          )}
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <TimeCard label="Current" start={current.setZone(zone)} minutes={minutes} />
          <TimeCard label="Requested" start={requested} minutes={minutes} requested />
        </dl>
        {declining ? (
          <>
            <MoveRequestNoteField
              label={`Message to ${requesterFirstName} (optional)`}
              value={message}
              maxLength={DECLINE_NOTE_LIMIT}
              onChange={setMessage}
              readOnly={sending.some}
              autoFocus
            />
            <div className={ACTIONS}>
              <AnswerButton
                answer={MoveRequestAction.Decline}
                sending={sending}
                onClick={() => onDecline(typedNote(message))}
              >
                Decline request
              </AnswerButton>
              <Button
                variant="tertiary"
                className={ACTION}
                disabled={sending.some}
                onClick={() => setDeclining(false)}
              >
                Back
              </Button>
            </div>
          </>
        ) : (
          <>
            <CheckLine busy={check.kind === "busy"} line={check.line} />
            {note.some && <MoveRequestNote note={note.val} />}
            {!passed && (
              <DialogDescription>Moves this session only and sends the new invite.</DialogDescription>
            )}
            <div className={ACTIONS}>
              {!passed && (
                <AnswerButton answer={MoveRequestAction.Accept} sending={sending} onClick={onMove}>
                  {moveToLabel(requested, now)}
                </AnswerButton>
              )}
              <Button variant="secondary" className={ACTION} disabled={sending.some} onClick={onPickAnother}>
                Pick another time…
              </Button>
              <Button
                variant="tertiary"
                className={ACTION}
                disabled={sending.some}
                onClick={() => setDeclining(true)}
              >
                Decline
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ACTIONS = "flex flex-col gap-2 sm:flex-row sm:flex-wrap";
const ACTION = "min-h-11 modal:min-h-10";

interface AnswerButtonProps extends ButtonProps {
  answer: MoveRequestAction;
  sending: Option<MoveRequestAction>;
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
