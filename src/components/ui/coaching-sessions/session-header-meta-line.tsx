import type { DateTime } from "ts-luxon";
import {
  headerStateLabel,
  headerTimeText,
  sessionTimeInfo,
  timesShownIn,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { headerRequest, moveRequestAvailability } from "@/lib/move-request";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { canScheduleSessionsIn, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None } from "@/types/option";
import type { Participant } from "@/types/participant";
import { SessionHeaderOwnRequest } from "./session-header-own-request";
import { SessionHeaderProfileSummary } from "./session-header-profile-summary";
import { SessionHeaderReviewRequest } from "./session-header-review-request";
import { SessionHeaderState } from "./session-header-state";
import { SessionHeaderTimeInfo } from "./session-header-time-info";

// Below md the line stacks: pill and state, then time, request mark and (i).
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
  const current = headerRequest(requestInput);
  const label = headerStateLabel({ session, state, now, cancelled });
  const time = headerTimeText({ session, state, now, zone, cancelled });
  const info = sessionTimeInfo({ session, now, zone, state, cancelled });

  return (
    <div className={LINE}>
      <div className="flex min-w-0 max-w-full items-center gap-2">
        <SessionHeaderProfileSummary
          participant={other}
          present={otherPresent}
          now={now}
          zone={zone}
          organizationId={organizationId}
          relationshipId={relationship.id}
        />
        {label.some && (
          <>
            <SessionHeaderState label={label.val} />
            <span aria-hidden="true" className="hidden text-muted-foreground/40 md:inline">
              ·
            </span>
          </>
        )}
      </div>
      <div data-tight={label.some || undefined} className="group/when flex min-h-5 shrink-0 items-center gap-2">
        {time.some && <span className="whitespace-nowrap tabular-nums">{time.val}</span>}
        {canScheduleSessionsIn(relationship) && (
          <SessionHeaderReviewRequest
            session={session}
            relationship={relationship}
            request={current.some && current.val.kind === "toReview" ? current : None}
            now={now}
            zone={zone}
            isCancelled={cancelled}
          />
        )}
        {current.some && current.val.kind !== "toReview" && (
          <SessionHeaderOwnRequest
            current={current.val}
            zone={zone}
            canRequest={moveRequestAvailability(requestInput).kind === "open"}
          />
        )}
        {info.some && <SessionHeaderTimeInfo info={info.val} zoneNote={timesShownIn(zone)} />}
      </div>
    </div>
  );
}
