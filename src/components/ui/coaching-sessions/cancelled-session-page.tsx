"use client";

import { CalendarX2 } from "lucide-react";
import { ErrorPage } from "@/components/ui/errors/error-page";
import type { CancelReason } from "@/lib/api/coaching-session-errors";
import { cancelledSessionMessage } from "@/lib/coaching-session-page-state";

interface CancelledSessionPageProps {
  reason: CancelReason;
}

/** A visit to a session that was already cancelled, with nothing loaded to show read-only. */
export function CancelledSessionPage({ reason }: CancelledSessionPageProps) {
  return (
    <ErrorPage
      icon={CalendarX2}
      iconClassName="bg-fill text-muted-foreground"
      title="This session is no longer scheduled"
      message={cancelledSessionMessage(reason)}
      showBackButton={false}
    />
  );
}
