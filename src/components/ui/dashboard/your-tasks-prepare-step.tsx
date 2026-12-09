"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TopicSectionContent } from "@/components/ui/coaching-sessions/topic-section-content";
import { PlaceholderBar } from "@/components/ui/dashboard/briefing-card";
import { CardError } from "@/components/ui/errors/card-error";
import { useCoachingSessionTopicList } from "@/lib/api/coaching-session-topics";
import type { CurrentBody, CurrentBodyKind } from "@/lib/hooks/use-your-tasks-dialog";
import { otherParticipantInSession, participantName, participantOf } from "@/lib/participants";
import { viewedAnchorOf } from "@/lib/session-readiness";
import { getSessionParticipantInfo } from "@/lib/utils/session";
import { emptyTopicsText, openSessionLabel, topicsLoadErrorTitle } from "@/lib/your-tasks-copy";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { CoachingSessionTopic } from "@/types/coaching-session-topic";
import type { Id } from "@/types/general";
import { Some } from "@/types/option";

type PrepareBody = Extract<CurrentBody, { kind: CurrentBodyKind.Prepare }>;

const PLACEHOLDER_ROWS = 3;

function TopicRowPlaceholder() {
  return (
    <div data-testid="topic-row-placeholder" className="flex items-center gap-2 rounded-xl border bg-card px-3 py-3">
      <PlaceholderBar className="h-6 w-6 shrink-0 rounded-full" />
      <PlaceholderBar className="h-3 w-3/5" />
    </div>
  );
}

function TopicsLoading() {
  return (
    <div aria-busy="true" className="space-y-2">
      {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
        <TopicRowPlaceholder key={i} />
      ))}
    </div>
  );
}

function TopicsError({ retry }: { retry: () => void }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <CardError title={topicsLoadErrorTitle} retry={Some(retry)} />
    </div>
  );
}

/** TopicSectionContent's contract: an unknown author resolves to "". */
function authorNameIn({ participants }: EnrichedCoachingSession) {
  return (userId: Id): string => {
    if (participants.none) return "";
    const found = participantOf({ participants: participants.val }, userId);
    return found.some ? participantName(found.val) : "";
  };
}

interface TopicListProps {
  body: PrepareBody;
  topics: CoachingSessionTopic[];
  viewerId: Id;
}

function TopicList({ body, topics, viewerId }: TopicListProps) {
  const { session } = body.view;
  const other = otherParticipantInSession(session, viewerId);
  const info = getSessionParticipantInfo(session, viewerId);
  return (
    <TopicSectionContent
      topics={topics}
      viewerId={viewerId}
      lifecycle={false}
      emptyText={other.some ? emptyTopicsText(other.val.first_name) : undefined}
      draft={body.draft}
      onCreate={body.onCreate}
      onEdit={body.onEdit}
      onDelete={body.onDelete}
      onReorder={body.onReorder}
      canDeleteAny={info !== null && info.canSchedule}
      resolveAuthorName={authorNameIn(session)}
      viewedAnchor={viewedAnchorOf(session)}
      rowClassName="min-h-12 sm:min-h-0"
    />
  );
}

function OpenSessionLink({ sessionId, onClose }: { sessionId: Id; onClose: () => void }) {
  return (
    <Button asChild variant="tertiary" className="h-auto px-0 py-1">
      <Link href={`/coaching-sessions/${sessionId}`} onClick={onClose}>
        {openSessionLabel}
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

interface YourTasksPrepareStepProps {
  body: PrepareBody;
  viewerId: Id;
  onClose: () => void;
}

/** A Prepare step's body: the session's topics, editable, then a link to the session. */
export function YourTasksPrepareStep({ body, viewerId, onClose }: YourTasksPrepareStepProps) {
  const sessionId = body.view.step.session.id;
  const { topics, isLoading, isError, refresh } = useCoachingSessionTopicList(sessionId);
  return (
    <div className="space-y-3">
      {isError ? (
        <TopicsError retry={refresh} />
      ) : isLoading ? (
        <TopicsLoading />
      ) : (
        <TopicList body={body} topics={topics} viewerId={viewerId} />
      )}
      <OpenSessionLink sessionId={sessionId} onClose={onClose} />
    </div>
  );
}
