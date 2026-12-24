"use client";

import { CalendarX2 } from "lucide-react";
import { useSWRConfig } from "swr";
import {
  CoachingSessionCancellationApi,
  isCancellationListKey,
  useCoachingSessionCancellationList,
} from "@/lib/api/coaching-session-cancellations";
import { cancellationMessage } from "@/lib/coaching-session-cancellation";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { participantOf } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

interface SessionCancellationsProps {
  organizationId: Option<Id>;
  /** The organization's, which the messages wait for. */
  relationships: CoachingRelationshipWithUserNames[];
  /** A dialog is open, so the messages wait. */
  held: boolean;
}

/** The dashboard's messages about sessions someone else canceled, each until the viewer says OK. */
export function SessionCancellations({ organizationId, relationships, held }: SessionCancellationsProps) {
  const { cancellations } = useCoachingSessionCancellationList(useAuthStore((s) => s.userId), organizationId);
  const { mutate } = useSWRConfig();

  const markSeen = (id: Id) =>
    void CoachingSessionCancellationApi.markSeen(id).match(
      // Writing a list discards a read already on its way, so it's read again too.
      () => void mutate<CoachingSessionCancellation[]>(isCancellationListKey, (list) => list?.filter((c) => c.id !== id)),
      (error) => console.error("Failed to mark a cancellation seen:", error)
    );
  const cancelerOf = ({ coaching_relationship_id, cancelled_by_user_id }: CoachingSessionCancellation) => {
    const relationship = relationships.find((r) => r.id === coaching_relationship_id);
    const person = relationship ? participantOf(relationship, cancelled_by_user_id) : None;
    return person.some ? Some(person.val.first_name) : None;
  };

  // Not isLoading, which comes and goes while a failing read is retried.
  if (relationships.length === 0) return null;
  return cancellations.map((cancellation) => (
    <CancellationMessage
      key={cancellation.id}
      cancellation={cancellation}
      canceler={cancelerOf(cancellation)}
      held={held}
      onSeen={() => markSeen(cancellation.id)}
    />
  ));
}

interface CancellationMessageProps {
  cancellation: CoachingSessionCancellation;
  canceler: Option<string>;
  held: boolean;
  onSeen: () => void;
}

function CancellationMessage({ cancellation, canceler, held, onSeen }: CancellationMessageProps) {
  useRequestMessage({
    message: Some(cancellationMessage(cancellation, canceler, useUserTimezone())),
    icon: CalendarX2,
    action: { label: "OK", onClick: onSeen },
    held,
  });
  return null;
}
