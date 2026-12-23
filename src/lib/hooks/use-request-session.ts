"use client";

import { type ComponentProps, useEffect, useState } from "react";
import type { DateTime } from "ts-luxon";
import type { SessionRequestDialog } from "@/components/ui/coaching-sessions/session-request-dialog";
import { CoachingSessionRequestApi } from "@/lib/api/coaching-session-requests";
import { openRequests, type RequestableCoach, requestableCoaches } from "@/lib/coaching-session-request";
import { useNow } from "@/lib/hooks/use-now";
import { draftOf, type RequestDraft } from "@/lib/hooks/use-request-dialog";
import { useSendCoachingSessionRequest } from "@/lib/hooks/use-send-coaching-session-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { NO_LONGER_OPEN } from "@/lib/move-request";
import { participantName } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { RequestAction } from "@/lib/request-sending";
import { toSessionDate } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { SessionRequestOffer } from "@/lib/week-grid/empty-day-offer";
import { canScheduleInAny, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import {
  type CoachingSessionRequest,
  CoachingSessionRequestFailure,
  type NewCoachingSessionRequest,
} from "@/types/coaching-session-request";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

interface RequestSessionInput {
  /** The organization's. */
  requests: CoachingSessionRequest[];
  /** The organization's, once loaded. */
  relationships: CoachingRelationshipWithUserNames[];
  refreshRelationships: () => unknown;
  currentRelationshipId: Option<Id>;
}

/** Opens the dialog on a request. `returnFocus` runs once it closes. */
export type ChangeRequest = (returnFocus: () => void) => void;

interface RequestSession {
  /** None when there's nobody to ask, or that isn't known yet. */
  offer: Option<SessionRequestOffer>;
  /** None while it's closed. */
  dialog: Option<ComponentProps<typeof SessionRequestDialog>>;
  /** None when that coach can't be asked any more. */
  changeFor: (request: CoachingSessionRequest) => Option<ChangeRequest>;
  /** Until the refetch lands, the list may still hold a request that was just replaced. */
  sending: boolean;
}

interface OpenDialog {
  relationshipId: Id;
  day: Option<DateTime>;
  /** The request the dialog says it replaces. */
  replacing: Option<Id>;
  /** Set when it was opened to change `replacing`. */
  change: Option<{ draft: RequestDraft; returnFocus: () => void }>;
}

const idOf = (request: Option<CoachingSessionRequest>): Option<Id> =>
  request.some ? Some(request.val.id) : None;

function requestBody({ start, note }: RequestDraft, replaces: Option<Id>): NewCoachingSessionRequest {
  return {
    requested_start: toSessionDate(start),
    ...(note.some && { note: note.val }),
    ...(replaces.some && { replaces_request_id: replaces.val }),
  };
}

/** A change starts from what was asked, and stays with its coach. */
function openedAs({ change }: OpenDialog, coaches: RequestableCoach[], chosen: RequestableCoach) {
  if (change.none) return { coaches, existing: None };
  const { draft, returnFocus } = change.val;
  return {
    coaches: [chosen],
    existing: Some(draft),
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      returnFocus();
    },
  };
}

/** A coachee's way to ask for a new session: who they can ask, and the dialog that sends it. */
export function useRequestSession(input: RequestSessionInput): RequestSession {
  const { requests, relationships, refreshRelationships, currentRelationshipId } = input;
  const userId = useAuthStore((s) => s.userId);
  const now = useNow(30_000);
  const zone = useUserTimezone();
  const coaches = requestableCoaches(relationships, userId);
  const [open, setOpen] = useState<Option<OpenDialog>>(None);
  // The list still holds the request the last one replaced until its refetch lands.
  const [replaced, setReplaced] = useState<Option<Id>>(None);
  const [interrupted, setInterrupted] = useState<Option<string>>(None);
  const close = () => setOpen(None);

  const chosen = coaches.find((c) => open.some && c.relationshipId === open.val.relationshipId);
  const { sending, send } = useSendCoachingSessionRequest({
    nameOf: () => (chosen ? Some(participantName(chosen.coach)) : None),
    refresh: useRefreshCoachingSessions(),
    onClose: close,
    onRefused: (reason) => {
      if (reason === CoachingSessionRequestFailure.InsideNoticePeriod) void refreshRelationships();
    },
  });

  const ownRequestTo = (relationshipId: Id): Option<CoachingSessionRequest> => {
    const own = openRequests(requests, now).filter(
      (r) =>
        r.requester_id === userId &&
        r.coaching_relationship_id === relationshipId &&
        !(replaced.some && r.id === replaced.val)
    );
    const current = own.find((r) => open.some && open.val.replacing.some && r.id === open.val.replacing.val) ?? own[0];
    return current ? Some(current) : None;
  };
  const replaces = chosen ? ownRequestTo(chosen.relationshipId) : None;

  if (open.some && !chosen) close();
  // While a request is on its way, a live update may well be its own result.
  if (open.some && chosen && sending.none) {
    const { replacing } = open.val;
    const current = idOf(replaces);
    if (replacing.none && current.some) setOpen(Some({ ...open.val, replacing: current }));
    if (replacing.some && (current.none || current.val !== replacing.val)) {
      close();
      setInterrupted(Some(NO_LONGER_OPEN));
    }
  }
  useEffect(() => {
    if (interrupted.some) toast(interrupted.val);
  }, [interrupted]);

  const openFor = (day: Option<DateTime>) => {
    const current = coaches.find((c) => currentRelationshipId.some && c.relationshipId === currentRelationshipId.val);
    const { relationshipId } = current ?? coaches[0];
    setOpen(Some({ relationshipId, day, replacing: None, change: None }));
  };

  const changeFor = (request: CoachingSessionRequest): Option<ChangeRequest> => {
    const { id, coaching_relationship_id: relationshipId } = request;
    if (!coaches.some((c) => c.relationshipId === relationshipId)) return None;
    return Some((returnFocus) =>
      setOpen(
        Some({ relationshipId, day: None, replacing: Some(id), change: Some({ draft: draftOf(request, zone), returnFocus }) })
      )
    );
  };

  return {
    offer:
      coaches.length > 0
        ? Some({
            onRequest: openFor,
            noticeHours: Math.min(...coaches.map((c) => c.noticeHours)),
            onEmptyDays: !canScheduleInAny(relationships),
          })
        : None,
    dialog:
      open.some && chosen
        ? Some({
            ...openedAs(open.val, coaches, chosen),
            chosen,
            day: open.val.day,
            replaces,
            submitting: sending.some,
            onCoachChange: (relationshipId) => setOpen(Some({ ...open.val, relationshipId, replacing: None })),
            onSend: (draft) =>
              send(
                RequestAction.Create,
                () => CoachingSessionRequestApi.create(chosen.relationshipId, requestBody(draft, idOf(replaces))),
                () => {
                  setReplaced(idOf(replaces));
                  toast.success("Request sent");
                }
              ),
            onClose: close,
          })
        : None,
    changeFor,
    sending: sending.some,
  };
}
