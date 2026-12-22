import type { DateTime } from "ts-luxon";
import {
  headerStateLabel,
  headerTimeText,
  sessionTimeInfo,
  timesShownIn,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import type { Participant } from "@/types/participant";
import { SessionHeaderProfileSummary } from "./session-header-profile-summary";
import { SessionHeaderState } from "./session-header-state";
import { SessionHeaderTimeInfo } from "./session-header-time-info";

// Below md the line stacks: pill and state, then time and (i).
const LINE = "mt-2.5 flex flex-col items-start gap-2 text-item text-muted-foreground md:flex-row md:items-center";

interface SessionHeaderMetaLineProps {
  session: CoachingSession;
  other: Participant;
  otherPresent: boolean;
  state: CountdownState;
  now: DateTime;
  zone: string;
  cancelled: boolean;
  organizationId: Id;
  relationshipId: Id;
}

export function SessionHeaderMetaLine({
  session,
  other,
  otherPresent,
  state,
  now,
  zone,
  cancelled,
  organizationId,
  relationshipId,
}: SessionHeaderMetaLineProps) {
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
          relationshipId={relationshipId}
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
      <div className="flex min-h-5 shrink-0 items-center gap-2">
        {time.some && <span className="whitespace-nowrap tabular-nums">{time.val}</span>}
        {info.some && <SessionHeaderTimeInfo info={info.val} zoneNote={timesShownIn(zone)} />}
      </div>
    </div>
  );
}
