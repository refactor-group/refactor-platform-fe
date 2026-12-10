"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { Sheet, SheetContent } from "@/components/ui/sheet";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/** The phone sheet's shell; the caller renders its own `SheetTitle` and body. */
export function BottomSheet({ open, onClose, children, className }: BottomSheetProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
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
