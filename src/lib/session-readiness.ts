import type { EnrichedCoachingSession } from "@/types/coaching-session";
import {
  isTopicNew,
  resolveLastViewedAnchor,
  type LastViewedAnchor,
} from "@/types/coaching-session-topic";
import type { Id } from "@/types/general";

export enum PreparationKind {
  Set = "set",
  Review = "review",
  Ready = "ready",
}

export type Preparation =
  | { kind: PreparationKind.Set }
  | { kind: PreparationKind.Review; newCount: number }
  | { kind: PreparationKind.Ready };

/** The session's anchor for "new since I last viewed it". */
export function viewedAnchorOf(session: EnrichedCoachingSession): LastViewedAnchor {
  return resolveLastViewedAnchor(session.viewer_last_viewed_at);
}

/** How prepared the viewer is for this session. */
export function preparationOf(session: EnrichedCoachingSession, viewerId: Id): Preparation {
  const topics = session.topics.some ? session.topics.val : [];
  if (topics.length === 0) return { kind: PreparationKind.Set };
  const anchor = viewedAnchorOf(session);
  const newCount = topics.filter((topic) => isTopicNew(topic, viewerId, anchor)).length;
  return newCount > 0 ? { kind: PreparationKind.Review, newCount } : { kind: PreparationKind.Ready };
}
