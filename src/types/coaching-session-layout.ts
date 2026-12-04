/**
 * Layout state for the coaching session page.
 *
 * The page has three panels — Goals, Transcript, Notes. `FocusedPanel`
 * models a single-winner focus mode: at most one panel can be maximized
 * at a time, which lets callers treat the three maximized-state
 * combinations as a single union instead of juggling independent
 * booleans.
 *
 * Goals collapsed/expanded starts from a default derived from the other
 * state fields (see `defaultGoalsCollapsed` in `use-coaching-session-layout`)
 * but is user-overridable — clicking the rail expands Goals even while
 * the transcript is open.
 */
export enum FocusedPanel {
  None = "none",
  Notes = "notes",
  Transcript = "transcript",
}

/** The session page's query param that shows the transcript, and the value that turns it on. */
export const TRANSCRIPT_PARAM = "transcript";
export const TRANSCRIPT_OPEN = "1";
/** Query param naming a transcript segment to jump to; the page drops it once read. */
export const TRANSCRIPT_SEGMENT_PARAM = "segment";
/** Query param and value that open the session at its suggested actions; read once, then dropped. */
export const REVIEW_PARAM = "review";
export const REVIEW_SUGGESTIONS = "suggestions";

export function isFocusedPanel(value: string): value is FocusedPanel {
  return (
    value === FocusedPanel.None ||
    value === FocusedPanel.Notes ||
    value === FocusedPanel.Transcript
  );
}
