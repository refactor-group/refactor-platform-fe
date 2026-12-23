"use client";

import type { ReactNode, RefObject } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { PopoverContent } from "@/components/ui/popover";
import type { Option } from "@/types/option";
import { RequestNote } from "./request-note";

interface OwnRequestPopoverContentProps {
  label: string;
  text: string;
  note: Option<string>;
  trigger: RefObject<HTMLButtonElement | null>;
  /** Moves focus when the trigger is gone by the time it closes. */
  refocus: () => void;
  /** Its buttons. */
  children: ReactNode;
}

/** What the viewer asked for, and what they can do about it. */
export function OwnRequestPopoverContent({ label, text, note, trigger, refocus, children }: OwnRequestPopoverContentProps) {
  return (
    <PopoverContent
      align="start"
      sideOffset={8}
      collisionPadding={16}
      aria-label={label}
      className="flex max-h-[var(--radix-popover-content-available-height)] flex-col gap-3 overflow-y-auto text-sm"
      onCloseAutoFocus={(event) => {
        if (trigger.current) return;
        event.preventDefault();
        refocus();
      }}
    >
      <p className="tabular-nums [overflow-wrap:anywhere]">{text}</p>
      {note.some && <RequestNote note={note.val} />}
      <div className="flex flex-wrap justify-end gap-2">{children}</div>
    </PopoverContent>
  );
}

export function OwnRequestPopoverButton(props: ButtonProps) {
  return <Button variant="secondary" size="sm" className="min-h-11 modal:min-h-9" {...props} />;
}
