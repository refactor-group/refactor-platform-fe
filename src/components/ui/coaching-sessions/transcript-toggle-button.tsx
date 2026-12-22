"use client";

import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { TranscriptStatusIndicator } from "@/components/ui/coaching-sessions/transcript-status-indicator";
import { cn } from "@/components/lib/utils";
import { IndicatorStatus } from "@/lib/utils/transcript-indicator-status";

/**
 * Sits in the coaching session header beside the ⋯ menu and Join.
 * Toggles the transcript panel's visibility and carries a small status
 * indicator (red pulsing / solid green / amber !) that reflects the
 * current recording and transcription state.
 */
interface TranscriptToggleButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  /** Status indicator to render on top of the icon. Defaults to None. */
  indicatorStatus?: IndicatorStatus;
  /** Additional tooltip context appended to the default "Show/Hide transcript" label. */
  indicatorTooltip?: string;
  disabled?: boolean;
}

export function TranscriptToggleButton({
  isOpen,
  onToggle,
  indicatorStatus = IndicatorStatus.None,
  indicatorTooltip,
  disabled = false,
}: TranscriptToggleButtonProps) {
  const baseLabel = isOpen ? "Hide transcript" : "Show transcript";
  const tooltipText = indicatorTooltip
    ? `${baseLabel} · ${indicatorTooltip}`
    : baseLabel;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="secondary"
            size="icon-sm"
            className={cn("relative", isOpen && "bg-brand-tint hover:bg-brand-tint")}
            onClick={onToggle}
            disabled={disabled}
            aria-label={baseLabel}
            aria-pressed={isOpen}
          >
            <FileText className={isOpen ? "text-brand-strong" : "text-foreground"} />
            <TranscriptStatusIndicator
              status={indicatorStatus}
              className="absolute top-1 right-1"
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>{tooltipText}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
