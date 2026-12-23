"use client";

import { type ComponentProps, useEffect, useState } from "react";
import type { DateTime } from "ts-luxon";
import type { SessionRequestDialog } from "@/components/ui/coaching-sessions/session-request-dialog";
import { CoachingSessionRequestApi, useCoachingSessionRequestList } from "@/lib/api/coaching-session-requests";
import { openRequests, requestableCoaches } from "@/lib/coaching-session-request";
import { useNow } from "@/lib/hooks/use-now";
import type { RequestDraft } from "@/lib/hooks/use-request-dialog";
import { useSendCoachingSessionRequest } from "@/lib/hooks/use-send-coaching-session-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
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
  organizationId: Option<Id>;
  /** The organization's, once loaded. */
  relationships: CoachingRelationshipWithUserNames[];
  refreshRelationships: () => unknown;
  currentRelationshipId: Option<Id>;
}

interface RequestSession {
  /** None when there's nobody to ask, or that isn't known yet. */
  offer: Option<SessionRequestOffer>;
  /** None while it's closed. */
  dialog: Option<ComponentProps<typeof SessionRequestDialog>>;
}

interface OpenDialog {
  relationshipId: Id;
  day: Option<DateTime>;
  /** The request the dialog says it replaces. */
  replacing: Option<Id>;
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

/** A coachee's way to ask for a new session: who they can ask, and the dialog that sends it. */
export function useRequestSession(input: RequestSessionInput): RequestSession {
  const { organizationId, relationships, refreshRelationships, currentRelationshipId } = input;
  const userId = useAuthStore((s) => s.userId);
  const now = useNow(30_000);
  const coaches = requestableCoaches(relationships, userId);
  const { requests } = useCoachingSessionRequestList(
    coaches.length > 0 && organizationId.some ? Some({ userId, organizationId: organizationId.val }) : None
  );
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
    const own = openRequests(requests, now).find(
      (r) =>
        r.requester_id === userId &&
        r.coaching_relationship_id === relationshipId &&
        !(replaced.some && r.id === replaced.val)
    );
    return own ? Some(own) : None;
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
    setOpen(Some({ relationshipId, day, replacing: None }));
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
            coaches,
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
  };
}
