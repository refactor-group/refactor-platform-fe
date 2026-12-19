import { prefersReducedMotion } from "@/lib/utils/motion";

/** A collapsible search field: a button at rest, a pill (or overlay below md) when open. */
export type SearchFieldState =
  | { kind: "collapsed"; returnFocus: boolean }
  | { kind: "collapsing"; returnFocus: boolean }
  | { kind: "expanded" };

export const COLLAPSED: SearchFieldState = { kind: "collapsed", returnFocus: false };

// Slightly longer than the width transition, in case transitionend never fires.
export const COLLAPSE_FALLBACK_MS = 260;

// From md up the field is an inline pill; below it, an overlay.
export const isInlineField = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(min-width: 768px)").matches;

// The width animation only runs on the inline pill, and not under reduced motion.
export const canAnimateCollapse = (): boolean => isInlineField() && !prefersReducedMotion();

export const openField = (): SearchFieldState => ({ kind: "expanded" });

export const reopenField = (state: SearchFieldState): SearchFieldState =>
  state.kind === "collapsing" ? openField() : state;

export const collapseTo = (returnFocus: boolean): SearchFieldState => ({
  kind: canAnimateCollapse() ? "collapsing" : "collapsed",
  returnFocus,
});

export const finishCollapse = (state: SearchFieldState): SearchFieldState =>
  state.kind === "collapsing" ? { kind: "collapsed", returnFocus: state.returnFocus } : state;

/** Escape clears a query first, and collapses an empty field. */
export const afterEscape = (
  state: SearchFieldState,
  hasQuery: boolean
): { state: SearchFieldState; clearQuery: boolean } =>
  hasQuery ? { state, clearQuery: true } : { state: collapseTo(true), clearQuery: false };

/** Focus left the field: the next state, and whether its results should close. */
export function afterBlur(
  state: SearchFieldState,
  hasQuery: boolean,
  inline: boolean
): { state: SearchFieldState; closeResults: boolean } {
  switch (state.kind) {
    case "collapsed":
      return { state, closeResults: false };
    // Focus went elsewhere, so don't pull it back when the collapse finishes.
    case "collapsing":
      return { state: { ...state, returnFocus: false }, closeResults: false };
    // The inline pill keeps showing the query; the overlay would hide what's beneath.
    case "expanded":
      return {
        state: hasQuery && inline ? state : collapseTo(false),
        closeResults: true,
      };
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled search field state: ${_exhaustive}`);
    }
  }
}
