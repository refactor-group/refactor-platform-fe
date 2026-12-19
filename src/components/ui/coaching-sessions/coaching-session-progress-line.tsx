"use client";

import { cn } from "@/components/lib/utils";
import { Separator } from "@/components/ui/separator";
import type { CountdownState } from "@/lib/coaching-session-countdown";
import { useCoachingSessionCountdown } from "@/lib/contexts/coaching-session-countdown-context";
import { None, Some, type Option } from "@/types/option";

type Fill = { width: string; color: string };

function fillFor(state: CountdownState): Option<Fill> {
  switch (state.kind) {
    case "running":
    case "endedEarly":
      return Some({ width: `${state.elapsed * 100}%`, color: "bg-brand" });
    case "over":
    case "endedOver":
      return Some({ width: "100%", color: "bg-warning" });
    case "upcoming":
    case "held":
    case "idle":
      return None;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

export function CoachingSessionProgressLine({ state }: { state: CountdownState }) {
  const fill = fillFor(state);
  return (
    <div className="relative">
      <Separator />
      {fill.some && (
        <div
          data-countdown-fill
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0 left-0 transition-[width] duration-1000 ease-linear",
            fill.val.color
          )}
          style={{ width: fill.val.width }}
        />
      )}
    </div>
  );
}

export function CoachingSessionProgress() {
  const { state } = useCoachingSessionCountdown();
  return <CoachingSessionProgressLine state={state} />;
}
