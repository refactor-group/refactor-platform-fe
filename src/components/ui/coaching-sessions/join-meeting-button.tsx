"use client";

import { useRef, useState } from "react";
import { Video } from "lucide-react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ReplaceTranscriptionDialog } from "@/components/ui/coaching-sessions/replace-transcription-dialog";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import { useTranscription } from "@/lib/api/transcriptions";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import {
  COACH_ADDS_MEETING_LINK,
  JoinAvailability,
  JoinIntent,
  existingTranscript,
  isRecordingLive,
  isRejoin,
  joinAvailability,
  joinIntent,
  joinLabel,
  safeMeetingUrl,
} from "@/lib/join-meeting";
import type { CoachingSession } from "@/types/coaching-session";
import { RelationshipRole } from "@/types/relationship-role";
import { None, Some, type Option } from "@/types/option";

const PILL = "h-11 md:h-10";

interface JoinMeetingButtonProps {
  /** None until the session and its relationship have loaded. */
  session: Option<CoachingSession>;
  /** Starts and stops the recording bot (coach or colleague); a coachee only opens the meeting. */
  controlsRecording: boolean;
  /** None until the relationship has loaded. */
  viewerRole: Option<RelationshipRole>;
}

export function JoinMeetingButton({ session, controlsRecording, viewerRole }: JoinMeetingButtonProps) {
  const sessionId = session.some ? session.val.id : null;
  const { recording, startRecording } = useMeetingRecording(sessionId);
  const transcriptRead = useTranscription(sessionId);
  const cancelled = useIsCoachingSessionCancelled();
  const { state, now } = useCoachingSessionCountdown();
  const [joined, setJoined] = useState(false);
  const [startInFlight, setStartInFlight] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const joinRef = useRef<HTMLButtonElement>(null);
  // Opened from a click or menu item, not a dialog trigger, so Radix has nothing to refocus.
  const focusJoin = (event: Event) => {
    event.preventDefault();
    joinRef.current?.focus();
  };

  if (session.none) {
    return <LoadingJoinButton label={joinLabel(None)} />;
  }

  const timing = session.val;
  const status = recording ? Some(recording.status) : None;
  const label = joinLabel(timing.provider ? Some(timing.provider) : None);
  const availability = joinAvailability({
    session: timing,
    state,
    now,
    cancelled,
    recordingLive: isRecordingLive(status),
  });
  switch (availability) {
    case JoinAvailability.Hidden:
      return null;
    case JoinAvailability.Ended:
      return <DisabledJoinButton label={label} reason="This session has ended" />;
    case JoinAvailability.Active:
      break;
    default: {
      const _exhaustive: never = availability;
      throw new Error(`Unhandled join availability: ${_exhaustive}`);
    }
  }

  const checked = timing.meeting_url ? safeMeetingUrl(timing.meeting_url) : None;
  if (checked.none) {
    if (viewerRole.none) return <LoadingJoinButton label={label} />;
    const reason =
      viewerRole.val === RelationshipRole.Coachee
        ? COACH_ADDS_MEETING_LINK
        : "Set up a Google Meet link in Settings → Integrations";
    return <DisabledJoinButton label={label} reason={reason} />;
  }
  const meetingUrl = checked.val;

  const openMeeting = () => {
    window.open(meetingUrl, "_blank", "noopener,noreferrer");
    setJoined(true);
  };

  // The meeting opens first, inside the click, so pop-up blockers stay quiet.
  const openAndRecord = () => {
    openMeeting();
    setStartInFlight(true);
    void startRecording(meetingUrl)
      .mapErr((err) => {
        console.error("Failed to start recording:", err);
        toast.error("Couldn't start transcription");
      })
      .then(() => setStartInFlight(false));
  };

  const handleClick = () => {
    const intent = joinIntent({
      controlsRecording,
      recordingStatus: status,
      existing: existingTranscript(transcriptRead),
      startInFlight,
    });
    switch (intent) {
      case JoinIntent.OpenOnly:
        openMeeting();
        return;
      case JoinIntent.OpenAndRecord:
        openAndRecord();
        return;
      case JoinIntent.ConfirmReplace:
        setConfirmReplace(true);
        return;
      default: {
        const _exhaustive: never = intent;
        throw new Error(`Unhandled join intent: ${_exhaustive}`);
      }
    }
  };

  const rejoin = isRejoin({ joined, state, session: timing, now });

  return (
    <>
      <Button ref={joinRef} className={PILL} variant={rejoin ? "secondary" : "default"} onClick={handleClick}>
        <Video />
        {rejoin ? "Rejoin" : label}
      </Button>
      <ReplaceTranscriptionDialog
        open={confirmReplace}
        onOpenChange={setConfirmReplace}
        onCloseAutoFocus={focusJoin}
        onJoinOnly={openMeeting}
        onReplace={openAndRecord}
      />
    </>
  );
}

function LoadingJoinButton({ label }: { label: string }) {
  return (
    <Button className={PILL} disabled>
      <Video />
      {label}
    </Button>
  );
}

/** A span takes the hover and focus a disabled button can't. */
function DisabledJoinButton({ label, reason }: { label: string; reason: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>
            <Button className={PILL} disabled>
              <Video />
              {label}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p>{reason}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
