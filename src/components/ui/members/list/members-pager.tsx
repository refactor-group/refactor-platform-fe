"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { pageWindow, type PageSlot } from "@/lib/name-range-pages";
import { None, Some, type Option } from "@/types/option";

interface MembersPagerProps {
  labels: string[];
  current: number;
  rangeLabel: string;
  onPage: (index: number) => void;
}

enum Step {
  Previous = "previous",
  Next = "next",
}

const PILL = "inline-flex h-8 min-w-8 items-center justify-center rounded-full text-[13px] font-medium tabular-nums";
const HOVER = "transition-colors duration-150 hover:bg-well hover:text-foreground";

/** The All people footer: the range on the left, arrows around the page slots on the right. */
export function MembersPager({ labels, current, rangeLabel, onPage }: MembersPagerProps) {
  const last = labels.length - 1;
  const arrows = useRef<Record<Step, HTMLButtonElement | null>>({ [Step.Previous]: null, [Step.Next]: null });
  const steppedTo = useRef<Option<Step>>(None);

  // An arrow disabled at an end drops focus; hand it to the other arrow.
  useEffect(() => {
    const step = steppedTo.current;
    steppedTo.current = None;
    if (step.none) return;
    if (step.val === Step.Previous && current === 0) arrows.current[Step.Next]?.focus();
    if (step.val === Step.Next && current === last) arrows.current[Step.Previous]?.focus();
  }, [current, last]);

  const stepBy = (step: Step) => {
    steppedTo.current = Some(step);
    onPage(step === Step.Previous ? current - 1 : current + 1);
  };

  // Below sm the arrows hold the ends and the current page sits over the range between them.
  return (
    <nav aria-label="Pages" className="flex items-center gap-0.5 border-t border-hairline px-3 pb-1.5 pt-2.5">
      <div className="order-2 flex min-w-0 flex-1 flex-col items-center sm:order-none sm:items-start sm:pr-3">
        <span className="text-[13px] font-medium tabular-nums text-foreground sm:hidden">
          {labels[current]} · {current + 1} of {labels.length}
        </span>
        <span aria-live="polite" className="whitespace-nowrap text-label tabular-nums text-muted-foreground">
          {rangeLabel}
        </span>
      </div>
      <ArrowButton
        ref={(el) => {
          arrows.current[Step.Previous] = el;
        }}
        step={Step.Previous}
        disabled={current === 0}
        onClick={() => stepBy(Step.Previous)}
        className="order-1 sm:order-none"
      />
      <ul className="hidden items-center gap-0.5 sm:flex">
        {pageWindow(current, labels.length).map((slot, position) => (
          <Slot key={slotKey(slot, position)} slot={slot} labels={labels} current={current} onPage={onPage} />
        ))}
      </ul>
      <ArrowButton
        ref={(el) => {
          arrows.current[Step.Next] = el;
        }}
        step={Step.Next}
        disabled={current === last}
        onClick={() => stepBy(Step.Next)}
        className="order-3 sm:order-none"
      />
    </nav>
  );
}

// Keyed by page index, so the clicked button survives the window shifting and keeps focus.
const slotKey = (slot: PageSlot, position: number) => (slot.kind === "page" ? `page-${slot.index}` : `gap-${position}`);

interface SlotProps {
  slot: PageSlot;
  labels: string[];
  current: number;
  onPage: (index: number) => void;
}

function Slot({ slot, labels, current, onPage }: SlotProps) {
  switch (slot.kind) {
    case "gap":
      return (
        <li aria-hidden className={cn(PILL, "text-muted-foreground")}>
          …
        </li>
      );
    case "page": {
      const isCurrent = slot.index === current;
      return (
        <li>
          <button
            type="button"
            aria-label={`Page ${labels[slot.index]}`}
            aria-current={isCurrent ? "page" : undefined}
            onClick={() => onPage(slot.index)}
            className={cn(
              PILL,
              "whitespace-nowrap px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isCurrent ? "bg-fill text-foreground" : cn("text-muted-foreground", HOVER)
            )}
          >
            {labels[slot.index]}
          </button>
        </li>
      );
    }
    default: {
      const _exhaustive: never = slot;
      throw new Error(`Unhandled page slot: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

interface ArrowButtonProps {
  ref: (el: HTMLButtonElement | null) => void;
  step: Step;
  disabled: boolean;
  onClick: () => void;
  className: string;
}

function ArrowButton({ ref, step, disabled, onClick, className }: ArrowButtonProps) {
  const Icon = step === Step.Previous ? ChevronLeft : ChevronRight;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={step === Step.Previous ? "Previous page" : "Next page"}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 sm:h-8 sm:w-8",
        HOVER,
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-disabled-icon",
        className
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
