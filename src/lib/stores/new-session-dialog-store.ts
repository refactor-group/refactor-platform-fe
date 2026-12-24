import type { DateTime } from "ts-luxon";
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { RequestableCoach } from "@/lib/coaching-session-request";
import { MoveScope } from "@/lib/scheduling";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";

/** A coachee's request for a new session, which scheduling here settles. */
interface AskedSession {
  asked: CoachingSessionRequest;
  requester: Participant;
  /** Runs once the dialog closes. */
  returnFocus: () => void;
}

/** The coaches someone who also schedules can ask instead. */
interface CoachesToAsk {
  organizationId: Id;
  coaches: RequestableCoach[];
  /** Opens the request that takes this dialog's place. */
  onAsk: (relationshipId: Id) => void;
  /** Back from that request. */
  resumed: boolean;
  /** Runs once the dialog closes. */
  returnFocus: () => void;
}

export type NewSessionRequest =
  | { kind: "schedule"; date: Option<DateTime>; person: Option<Id>; ask: Option<CoachesToAsk> }
  | { kind: "move"; session: EnrichedCoachingSession; scope: MoveScope; target: Option<DateTime> }
  | ({ kind: "answer" } & AskedSession);

interface NewSessionDialogState {
  /** `id` changes on every open so the dialog remounts with fresh state. */
  open: Option<{ id: number; request: NewSessionRequest }>;
}

interface NewSessionDialogActions {
  /** `person` opens with that person picked. */
  openSchedule: (date: Option<DateTime>, person: Option<Id>, ask?: Option<CoachesToAsk>) => void;
  /** `target` is a dropped start, which opens straight on resolving its overlap. */
  openMoveSession: (session: EnrichedCoachingSession, scope?: MoveScope, target?: Option<DateTime>) => void;
  openForSessionRequest: (asked: AskedSession) => void;
  /** Closes request `id` only, so a late save from an earlier dialog can't close a newer one. */
  close: (id: number) => void;
}

export type NewSessionDialogStore = NewSessionDialogState & NewSessionDialogActions;

export const createNewSessionDialogStore = () => {
  let opens = 0;
  return create<NewSessionDialogStore>()(
    devtools((set, get) => {
      const openWith = (request: NewSessionRequest) => {
        opens += 1;
        set({ open: Some({ id: opens, request }) });
      };
      return {
        open: None,
        openSchedule: (date, person, ask = None) => openWith({ kind: "schedule", date, person, ask }),
        openMoveSession: (session, scope = MoveScope.This, target = None) =>
          openWith({ kind: "move", session, scope, target }),
        openForSessionRequest: (asked) => openWith({ kind: "answer", ...asked }),
        close: (id) => {
          const { open } = get();
          if (open.some && open.val.id === id) set({ open: None });
        },
      };
    })
  );
};
