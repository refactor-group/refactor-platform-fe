"use client";

import { useState } from "react";
import { ChevronDown, Radio, Video } from "lucide-react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import { useTranscription } from "@/lib/api/transcriptions";
import { useInterval } from "@/lib/hooks/use-interval";
import { formatTimestamp } from "@/lib/utils/transcript-format-timestamp";
import {
  MeetingRecordingStatus,
  isRecordingTerminal,
} from "@/types/meeting-recording";
import { TranscriptionStatus } from "@/types/transcription";
import type { Id } from "@/types/general";
import { type Option, Some, None } from "@/types/option";

interface JoinMeetingButtonProps {
  sessionId: Id | null;
  meetingUrl: string | undefined;
  /** Starts and stops the recording bot (coach or colleague); a coachee only opens the Meet URL. */
  controlsRecording: boolean;
}

export function JoinMeetingButton({
  sessionId,
  meetingUrl,
  controlsRecording,
}: JoinMeetingButtonProps) {
  const { recording, startRecording, stopRecording } =
    useMeetingRecording(sessionId);
  const { transcription } = useTranscription(sessionId);
  // Failed transcriptions hold no content worth confirming over; any
  // other lifecycle state implies the coach is about to overwrite real
  // (or in-progress) data and should be prompted.
  const hasExistingTranscription =
    !!transcription && transcription.status !== TranscriptionStatus.Failed;

  if (!meetingUrl || !sessionId) {
    return <DisabledButton />;
  }

  const openMeeting = () =>
    window.open(meetingUrl, "_blank", "noopener,noreferrer");

  const status = recording?.status;
  const isLive =
    status === MeetingRecordingStatus.InMeeting ||
    status === MeetingRecordingStatus.Recording;
  const liveStartedAt: Option<string> =
    isLive && recording?.started_at ? Some(recording.started_at) : None;

  // Coachee: plain single-click camera icon in every state. Dot conveys
  // "the coach started a recording" passively; we don't restructure the
  // coachee's join affordance around lifecycle they don't own.
  if (!controlsRecording) {
    return <CoacheeIdleButton onJoin={openMeeting} showRecordingDot={isLive} />;
  }

  const isIdle = !status || isRecordingTerminal(status);

  if (isIdle) {
    const handleJoinWithTranscription = () => {
      // Synchronous window.open avoids pop-up blockers; the recording
      // cache updates once the start resolves.
      openMeeting();
      void startRecording(meetingUrl).mapErr((err) => {
        console.error("Failed to start recording:", err);
        toast.error("Couldn't start transcription");
      });
    };
    return (
      <CoachIdleDropdownButton
        onJoinWithTranscription={handleJoinWithTranscription}
        onJoinWithoutTranscription={openMeeting}
        hasExistingTranscription={hasExistingTranscription}
      />
    );
  }

  return (
    <ActiveDropdownButton
      onOpenMeeting={openMeeting}
      showRecordingDot={isLive}
      startedAt={liveStartedAt}
      // Stoppable until the bot leaves, so a recording stuck before the
      // meeting can still be cleared.
      onStop={
        status !== MeetingRecordingStatus.Processing
          ? () =>
              stopRecording().catch((err) => {
                console.error("Failed to stop recording:", err);
                toast.error("Couldn't stop recording");
              })
          : undefined
      }
    />
  );
}

function RecordingDot() {
  return (
    <span
      aria-hidden="true"
      data-testid="join-meeting-recording-dot"
      className="absolute top-1 right-1 h-2 w-2 rounded-full bg-red-500 motion-safe:animate-pulse"
    />
  );
}

// Duration recomputed from started_at each tick — never accumulate
// locally (backgrounded tabs throttle accumulators).
function ElapsedTimeLabel({ startedAt }: { startedAt: Option<string> }) {
  const [, setTick] = useState(0);
  // Pause the interval when there's nothing to count — re-renders
  // wouldn't change the rendered output anyway.
  useInterval(() => setTick((t) => t + 1), startedAt.some ? 1000 : null);

  return (
    <DropdownMenuLabel
      data-testid="join-meeting-elapsed-label"
      className="flex items-center gap-1.5 text-red-700 dark:text-red-300"
    >
      <Radio
        aria-hidden="true"
        className="h-3.5 w-3.5 motion-safe:animate-pulse"
        fill="currentColor"
      />
      <span>Recording</span>
      {startedAt.some && (
        <span className="ml-auto tabular-nums text-xs opacity-80">
          {formatTimestamp(
            Math.max(0, Date.now() - new Date(startedAt.val).getTime())
          )}
        </span>
      )}
    </DropdownMenuLabel>
  );
}

// ── Sub-views ─────────────────────────────────────────────────────────

function DisabledButton() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span>
            <Button
              variant="ghost"
              size="icon"
              disabled
              className="h-10 w-10"
              aria-label="Join meeting"
            >
              <Video className="!h-6 !w-6 text-muted-foreground opacity-50" />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p>Set up a Google Meet link in Settings → Integrations</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface CoachIdleDropdownButtonProps {
  onJoinWithTranscription: () => void;
  onJoinWithoutTranscription: () => void;
  /** When true, "Join with transcription" prompts for replacement confirmation. */
  hasExistingTranscription: boolean;
}

function CoachIdleDropdownButton({
  onJoinWithTranscription,
  onJoinWithoutTranscription,
  hasExistingTranscription,
}: CoachIdleDropdownButtonProps) {
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  const handleJoinWithTranscriptionSelect = () => {
    if (hasExistingTranscription) {
      setConfirmReplaceOpen(true);
      return;
    }
    onJoinWithTranscription();
  };

  return (
    <>
      <DropdownMenu>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-10 px-2 gap-0.5"
                  aria-label="Join meeting"
                >
                  <Video className="!h-6 !w-6" />
                  <ChevronDown className="!h-3 !w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>
              <p>Join Meeting</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem
            onSelect={handleJoinWithTranscriptionSelect}
            className="flex-col items-start gap-0.5"
          >
            <span className="font-medium">Join with transcription</span>
            <span className="text-xs text-muted-foreground">
              The meeting will be recorded and transcribed.
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={onJoinWithoutTranscription}
            className="flex-col items-start gap-0.5"
          >
            <span className="font-medium">Join without transcription</span>
            <span className="text-xs text-muted-foreground">
              The meeting will not be recorded or transcribed.
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={confirmReplaceOpen}
        onOpenChange={setConfirmReplaceOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace existing transcription?</AlertDialogTitle>
            <AlertDialogDescription>
              This coaching session already has a transcription. Joining with
              transcription again will start a new recording and replace the
              existing transcript. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep existing transcript</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReplaceOpen(false);
                // Synchronous user gesture from this click — window.open
                // inside onJoinWithTranscription still bypasses pop-up
                // blockers because we're inside the confirm handler.
                onJoinWithTranscription();
              }}
            >
              Replace transcription
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface ActiveDropdownButtonProps {
  onOpenMeeting: () => void;
  showRecordingDot: boolean;
  /** When Some, dropdown leads with a live "Recording · m:ss" label. */
  startedAt: Option<string>;
  /** When set, dropdown exposes "Stop transcription"; otherwise just "Open meeting". */
  onStop: (() => void) | undefined;
}

function ActiveDropdownButton({
  onOpenMeeting,
  showRecordingDot,
  startedAt,
  onStop,
}: ActiveDropdownButtonProps) {
  const [stopOpen, setStopOpen] = useState(false);
  const canStop = !!onStop;

  return (
    <>
      <DropdownMenu>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="relative h-10 px-2 gap-0.5"
                  aria-label="Join meeting"
                >
                  <Video className="!h-6 !w-6" />
                  <ChevronDown className="!h-3 !w-3 opacity-70" />
                  {showRecordingDot && <RecordingDot />}
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>
              <p>Join Meeting</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <DropdownMenuContent align="end" className="w-64">
          {showRecordingDot && (
            <>
              <ElapsedTimeLabel startedAt={startedAt} />
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            onSelect={onOpenMeeting}
            className="flex-col items-start gap-0.5"
          >
            <span className="font-medium">Open meeting</span>
            <span className="text-xs text-muted-foreground">
              Reopen the meeting in a new tab.
            </span>
          </DropdownMenuItem>
          {canStop && (
            <DropdownMenuItem
              onSelect={() => setStopOpen(true)}
              className="flex-col items-start gap-0.5"
            >
              <span className="font-medium">Stop recording</span>
              <span className="text-xs text-muted-foreground">
                What&apos;s been recorded won&apos;t be transcribed.
              </span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={stopOpen} onOpenChange={setStopOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop recording?</AlertDialogTitle>
            <AlertDialogDescription>
              The bot will leave the meeting, and nothing recorded so far will
              be transcribed. You can start a new transcription afterward.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep recording</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setStopOpen(false);
                onStop?.();
              }}
            >
              Stop recording
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface CoacheeIdleButtonProps {
  onJoin: () => void;
  showRecordingDot: boolean;
}

function CoacheeIdleButton({ onJoin, showRecordingDot }: CoacheeIdleButtonProps) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative h-10 w-10"
            aria-label="Join meeting"
            onClick={onJoin}
          >
            <Video className="!h-6 !w-6" />
            {showRecordingDot && <RecordingDot />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>Join Meeting</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
