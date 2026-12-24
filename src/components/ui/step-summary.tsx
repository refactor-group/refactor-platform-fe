"use client";

import { Fragment, type ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import type { Option } from "@/types/option";

/** One choice in a phone sheet's summary, such as the person or the time. */
export interface SummaryPart {
  id: string;
  /** What it is, for screen readers: "When". */
  label: string;
  /** What's chosen, or what still needs choosing. */
  text: string;
  chosen: boolean;
  /** Its step is showing. */
  current: boolean;
  /** Goes to its step. */
  onEdit: Option<() => void>;
}

const PART = "min-w-0 break-words rounded-lg px-1.5 text-left text-sm font-medium tabular-nums";

function Part({ label, text, chosen, current, onEdit }: SummaryPart) {
  const className = cn(PART, chosen ? "text-foreground" : "text-muted-foreground");
  const content = (
    <>
      <span className="sr-only">{label}: </span>
      {text}
    </>
  );
  if (onEdit.none) return <span className={className}>{content}</span>;
  return (
    <button
      type="button"
      aria-current={current ? "step" : undefined}
      onClick={onEdit.val}
      className={cn(
        className,
        "min-h-11 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        current ? "bg-rail-current" : "active:bg-fill"
      )}
    >
      {content}
    </button>
  );
}

/** What's chosen so far, kept at the top of a phone sheet on every step. */
export function StepSummary({ header, lines }: { header?: ReactNode; lines: SummaryPart[][] }) {
  return (
    <div role="group" aria-label="Summary">
      {header}
      <div className={cn("-mx-1.5", header && "mt-1.5")}>
        {lines.map((parts) => (
          <div key={parts[0].id} className="flex flex-wrap items-center gap-x-0.5">
            {parts.map((part, index) => (
              <Fragment key={part.id}>
                {index > 0 && (
                  <span aria-hidden className="text-muted-foreground">
                    ·
                  </span>
                )}
                <Part {...part} />
              </Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
