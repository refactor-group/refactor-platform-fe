"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import type { Option } from "@/types/option";

/** The control that opens the sheet, which gets focus back when it closes. */
interface BottomSheetTrigger {
  element: ReactNode;
  onOpen: () => void;
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  trigger: Option<BottomSheetTrigger>;
  className?: string;
}

/** The phone sheet's shell; the caller renders its own `SheetTitle` and body. */
export function BottomSheet({ open, onClose, children, trigger, className }: BottomSheetProps) {
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
    else if (trigger.some) trigger.val.onOpen();
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger.some && <SheetTrigger asChild>{trigger.val.element}</SheetTrigger>}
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
