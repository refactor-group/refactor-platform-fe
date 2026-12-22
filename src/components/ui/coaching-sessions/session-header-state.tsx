import { cn } from "@/components/lib/utils";
import { HeaderTone, type HeaderStateLabel } from "@/lib/coaching-session-countdown";

const TONE_CLASSES: Record<HeaderTone, string> = {
  [HeaderTone.Accent]: "text-brand",
  [HeaderTone.Warning]: "text-warning-text",
  [HeaderTone.Ink2]: "text-ink-2",
};

export function SessionHeaderState({ label }: { label: HeaderStateLabel }) {
  return (
    <span
      role="timer"
      aria-live="off"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium tabular-nums",
        TONE_CLASSES[label.tone]
      )}
    >
      {label.live && (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-brand animate-live-pulse motion-reduce:animate-none"
        />
      )}
      {label.text}
    </span>
  );
}
