import { forwardRef, useLayoutEffect } from "react";
import { CalendarArrowUp, CalendarCheck, CalendarClock, CalendarX, type LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/components/lib/utils";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import type { HeaderRequestKind } from "@/lib/move-request";

interface MarkLook {
  label: string;
  icon: LucideIcon;
  tone: string;
}

const REQUESTED: MarkLook = {
  label: "New time requested",
  icon: CalendarClock,
  tone: "bg-brand-tint text-brand-strong hover:bg-brand-tint-2",
};

const LOOK: Record<HeaderRequestKind, MarkLook> = {
  toReview: REQUESTED,
  waiting: REQUESTED,
  accepted: {
    label: "New time accepted",
    icon: CalendarCheck,
    tone: "bg-positive-tint text-positive hover:bg-positive-wash",
  },
  declined: { label: "New time declined", icon: CalendarX, tone: "bg-fill text-ink-2 hover:bg-fill-hover" },
  moved: { label: "Session moved", icon: CalendarArrowUp, tone: "bg-fill text-ink-2 hover:bg-fill-hover" },
};

// Below md, a 28px circle with a 44px tap area that stops short of the (i) beside it.
const SHAPE =
  "relative h-7 shrink-0 gap-1.5 px-1.5 before:absolute before:-inset-y-2 before:-left-3 before:-right-1 before:content-[''] md:px-2.5 md:before:hidden";

// Beside a state label, the text waits for lg, or the line would overflow.
const TIGHT = "group-data-[tight]/when:md:px-1.5 group-data-[tight]/when:lg:px-2.5";
const TIGHT_LABEL = "group-data-[tight]/when:md:hidden group-data-[tight]/when:lg:inline";

/** The header's mark for a move request: its icon, and from md up its label. */
export const SessionHeaderRequestMark = forwardRef<HTMLButtonElement, ButtonProps & { kind: HeaderRequestKind }>(
  ({ kind, ...props }, ref) => {
    const { mark, focusMenu } = useSessionHeaderControls();
    const { label, icon: Icon, tone } = LOOK[kind];

    useLayoutEffect(() => {
      const button = mark.current;
      return () => {
        if (button && document.activeElement === button) focusMenu();
      };
    }, [mark, focusMenu]);

    return (
      <Button ref={ref} variant={null} size={null} aria-label={label} aria-haspopup="dialog" className={cn(SHAPE, TIGHT, tone)} {...props}>
        <Icon aria-hidden />
        <span className={cn("hidden md:inline", TIGHT_LABEL)}>{label}</span>
      </Button>
    );
  }
);
SessionHeaderRequestMark.displayName = "SessionHeaderRequestMark";
