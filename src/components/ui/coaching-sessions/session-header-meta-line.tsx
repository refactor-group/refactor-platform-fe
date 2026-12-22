import type { DateTime } from "ts-luxon";
import {
  headerStateLabel,
  headerTimeText,
  sessionTimeInfo,
  timesShownIn,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { cn } from "@/components/lib/utils";
import { ownPendingRequest, requestToReview } from "@/lib/move-request";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { canScheduleSessionsIn, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import type { Participant } from "@/types/participant";
import { SessionHeaderOwnRequest } from "./session-header-own-request";
import { SessionHeaderProfileSummary } from "./session-header-profile-summary";
import { SessionHeaderReviewRequest } from "./session-header-review-request";
import { SessionHeaderState } from "./session-header-state";
import { SessionHeaderTimeInfo } from "./session-header-time-info";

// Below md the line stacks: pill and state, then time and (i).
const LINE = "mt-2.5 flex flex-col items-start gap-2 text-item text-muted-foreground md:flex-row md:items-center";

interface SessionHeaderMetaLineProps {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  other: Participant;
  otherPresent: boolean;
  state: CountdownState;
  now: DateTime;
  zone: string;
  cancelled: boolean;
  organizationId: Id;
}

export function SessionHeaderMetaLine({
  session,
  relationship,
  other,
  otherPresent,
  state,
  now,
  zone,
  cancelled,
  organizationId,
}: SessionHeaderMetaLineProps) {
  const userId = useAuthStore((s) => s.userId);
  const requestInput = { session, relationship, userId, now, isCancelled: cancelled };
  const own = ownPendingRequest(requestInput);
  const toReview = requestToReview(requestInput);
  const requested = own.some || toReview.some;
  const label = headerStateLabel({ session, state, now, cancelled });
  const time = headerTimeText({ session, state, now, zone, cancelled });
  const info = sessionTimeInfo({ session, now, zone, state, cancelled });

  return (
    <div className={LINE}>
      <div className={cn("flex min-w-0 max-w-full items-center gap-2", requested && "flex-wrap")}>
        <SessionHeaderProfileSummary
          participant={other}
          present={otherPresent}
          now={now}
          zone={zone}
          organizationId={organizationId}
          relationshipId={relationship.id}
        />
        {own.some && <SessionHeaderOwnRequest request={own.val} zone={zone} />}
        {canScheduleSessionsIn(relationship) && (
          <SessionHeaderReviewRequest
            session={session}
            relationship={relationship}
            request={toReview}
            now={now}
            zone={zone}
            isCancelled={cancelled}
          />
        )}
        {!requested && label.some && <SessionHeaderState label={label.val} />}
        {(requested || label.some) && (
          <span
            aria-hidden="true"
            // The longer request line wraps below lg, which would leave the dot on its own.
            className={cn("hidden text-muted-foreground/40", requested ? "lg:inline" : "md:inline")}
          >
            ·
          </span>
        )}
      </div>
      <div className="flex min-h-5 shrink-0 items-center gap-2">
        {time.some && <span className="whitespace-nowrap tabular-nums">{time.val}</span>}
        {info.some && <SessionHeaderTimeInfo info={info.val} zoneNote={timesShownIn(zone)} />}
      </div>
    </div>
  );
}
