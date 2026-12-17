import { cn } from "@/components/lib/utils";
import { countdownLabel, type CountdownState } from "@/lib/coaching-session-countdown";

export function CoachingSessionCountdown({ state }: { state: CountdownState }) {
  const label = countdownLabel(state);
  if (label.none) return null;

  const isLive = state.kind === "running" || state.kind === "over";

  return (
    <span
      role="timer"
      aria-live="off"
      className={cn(
        "inline-flex items-center gap-1.5 tabular-nums",
        (state.kind === "over" || state.kind === "endedOver") && "text-warning-text"
      )}
    >
      {isLive && (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand animate-live-pulse" />
      )}
      {label.val}
    </span>
  );
}
