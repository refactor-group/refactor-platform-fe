import type { DateTime } from "ts-luxon";
import type { RequestSession } from "@/lib/hooks/use-request-session";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { canScheduleInAny, type CoachingRelationship } from "@/types/coaching-relationship";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

interface ScheduleSessionInput {
  organizationId: Option<Id>;
  /** The organization's, once loaded. */
  relationships: CoachingRelationship[];
  asking: Pick<RequestSession, "coaches" | "open" | "openPicked">;
  /** Where focus goes when whatever opened the dialog is gone. */
  fallbackFocus: () => void;
}

interface ScheduleSession {
  /** The shortest notice any of their coaches needs, for someone who can only ask. */
  requestNotice: Option<number>;
  schedule: (day: Option<DateTime>) => void;
}

function focusBack(fallback: () => void): () => void {
  const opener = document.activeElement;
  // Safari doesn't focus a clicked button, and moving focus then would scroll the page.
  if (!(opener instanceof HTMLElement) || opener === document.body) return () => {};
  return () => (opener.isConnected ? opener.focus() : fallback());
}

/** What Schedule session opens: a request for someone who can only ask, New session for everyone else. */
export function useScheduleSession(input: ScheduleSessionInput): ScheduleSession {
  const { organizationId, relationships, asking, fallbackFocus } = input;
  const { coaches, open, openPicked } = asking;
  const openSchedule = useNewSessionDialogStore((state) => state.openSchedule);
  const onlyAsks = coaches.length > 0 && !canScheduleInAny(relationships);

  const schedule = (day: Option<DateTime>) => {
    if (onlyAsks) return open(day);
    if (organizationId.none) return openSchedule(day, None);
    const returnFocus = focusBack(fallbackFocus);
    const pickPerson = (resumed: boolean) =>
      openSchedule(
        day,
        None,
        Some({
          organizationId: organizationId.val,
          resumed,
          returnFocus,
          onAsk: (relationshipId) => openPicked({ relationshipId, day, returnFocus, onBack: () => pickPerson(true) }),
        })
      );
    pickPerson(false);
  };

  return {
    requestNotice: onlyAsks ? Some(Math.min(...coaches.map((c) => c.noticeHours))) : None,
    schedule,
  };
}
