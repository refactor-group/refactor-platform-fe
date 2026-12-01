"use client";

import Link from "next/link";
import { CalendarX2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CancelReason } from "@/lib/api/coaching-session-errors";
import { cancelledSessionMessage } from "@/lib/coaching-session-page-state";

interface CancelledSessionBannerProps {
  reason: CancelReason;
}

/** Sits above a session page that was cancelled while open; the page below is read-only. */
export function CancelledSessionBanner({ reason }: CancelledSessionBannerProps) {
  return (
    <div
      role="status"
      className="mx-4 mb-3 flex flex-col gap-3 rounded-xl bg-fill px-4 py-3 sm:flex-row sm:items-center"
    >
      <div className="flex items-center gap-3">
        <CalendarX2 aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
        <p className="text-sm text-foreground">{cancelledSessionMessage(reason)}</p>
      </div>
      <Button asChild variant="outline" size="sm" className="sm:ml-auto">
        <Link href="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
