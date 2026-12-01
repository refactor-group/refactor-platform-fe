import { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";
import {
  TRANSCRIPT_OPEN,
  TRANSCRIPT_PARAM,
  TRANSCRIPT_SEGMENT_PARAM,
} from "@/types/coaching-session-layout";
import { type Option, Some, None } from "@/types/option";
import { SearchHitType, type SearchHit } from "@/types/search";

const sessionHref = (sessionId: string, params: Record<string, string> = {}): string => {
  const query = new URLSearchParams(params).toString();
  const path = `/coaching-sessions/${sessionId}`;
  return query ? `${path}?${query}` : path;
};

/**
 * Resolves the page a search hit should open. `None` when the hit has no
 * reachable location in this app, so the caller can render it inert.
 */
export function searchHitHref(hit: SearchHit): Option<string> {
  switch (hit.type) {
    case SearchHitType.CoachingSession:
      return Some(sessionHref(hit.id));
    case SearchHitType.Goal:
      // Goals have no page of their own; the dashboard's goals card is the
      // fallback when the goal was created outside a session.
      return hit.created_in_session_id.some
        ? Some(sessionHref(hit.created_in_session_id.val, { panel: PanelSection.Goals }))
        : Some("/dashboard");
    case SearchHitType.Action:
      return hit.coaching_session_id.some
        ? Some(
            sessionHref(hit.coaching_session_id.val, {
              panel: PanelSection.Actions,
              highlight: hit.id,
            })
          )
        : Some("/actions");
    case SearchHitType.Agreement:
      return hit.coaching_session_id.some
        ? Some(sessionHref(hit.coaching_session_id.val, { panel: PanelSection.Agreements }))
        : None;
    case SearchHitType.Topic:
      return hit.coaching_session_id.some
        ? Some(sessionHref(hit.coaching_session_id.val))
        : None;
    case SearchHitType.TranscriptSuggestion:
      // Pending suggestions live in the actions panel's "New" tab; the
      // highlight selects that tab and scrolls to the card.
      return hit.coaching_session_id.some
        ? Some(
            sessionHref(hit.coaching_session_id.val, {
              panel: PanelSection.Actions,
              highlight: hit.id,
            })
          )
        : None;
    case SearchHitType.Transcript:
      // A transcript hit's id is its segment's id.
      return Some(
        sessionHref(hit.coaching_session_id, {
          [TRANSCRIPT_PARAM]: TRANSCRIPT_OPEN,
          [TRANSCRIPT_SEGMENT_PARAM]: hit.id,
        })
      );
    default: {
      const _exhaustive: never = hit;
      throw new Error(`Unhandled search hit type: ${_exhaustive}`);
    }
  }
}
