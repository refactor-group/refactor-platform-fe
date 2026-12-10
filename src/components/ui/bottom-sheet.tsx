"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

/** The control that opens the sheet, which gets focus back when it closes. */
export interface BottomSheetTrigger {
  element: ReactNode;
  onOpen: () => void;
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  trigger?: BottomSheetTrigger;
  className?: string;
}

/** The phone sheet's shell; the caller renders its own `SheetTitle` and body. */
export function BottomSheet({ open, onClose, children, trigger, className }: BottomSheetProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? trigger?.onOpen() : onClose())}>
      {trigger && <SheetTrigger asChild>{trigger.element}</SheetTrigger>}
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className={cn("flex max-h-[85vh] flex-col gap-0 rounded-t-card p-0", className)}
      >
        <div aria-hidden className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" />
        {children}
      </SheetContent>
    </Sheet>
  );
}
