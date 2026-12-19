import { describe, it, expect, vi, afterEach } from "vitest";
import {
  COLLAPSED,
  afterBlur,
  afterEscape,
  canAnimateCollapse,
  collapseTo,
  finishCollapse,
  isInlineField,
  openField,
  reopenField,
  type SearchFieldState,
} from "@/lib/search-field-state";

const mockMedia = ({ wide, reducedMotion }: { wide: boolean; reducedMotion: boolean }) => {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reducedMotion : wide,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

const EXPANDED: SearchFieldState = { kind: "expanded" };
const collapsing = (returnFocus: boolean): SearchFieldState => ({ kind: "collapsing", returnFocus });
const collapsed = (returnFocus: boolean): SearchFieldState => ({ kind: "collapsed", returnFocus });

describe("search field state", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("starts collapsed without returning focus", () => {
    expect(COLLAPSED).toEqual(collapsed(false));
  });

  it("opens expanded", () => {
    expect(openField()).toEqual(EXPANDED);
  });

  describe("isInlineField and canAnimateCollapse", () => {
    it("is false without matchMedia", () => {
      expect(isInlineField()).toBe(false);
      expect(canAnimateCollapse()).toBe(false);
    });

    it("is inline from md up", () => {
      mockMedia({ wide: true, reducedMotion: false });
      expect(isInlineField()).toBe(true);
      expect(window.matchMedia).toHaveBeenCalledWith("(min-width: 768px)");
      expect(canAnimateCollapse()).toBe(true);
    });

    it("doesn't animate under reduced motion", () => {
      mockMedia({ wide: true, reducedMotion: true });
      expect(canAnimateCollapse()).toBe(false);
    });

    it("doesn't animate the overlay", () => {
      mockMedia({ wide: false, reducedMotion: false });
      expect(isInlineField()).toBe(false);
      expect(canAnimateCollapse()).toBe(false);
    });
  });

  describe("reopenField", () => {
    it("reopens a collapsing field", () => {
      expect(reopenField(collapsing(true))).toEqual(EXPANDED);
    });

    it("leaves an expanded field alone", () => {
      expect(reopenField(EXPANDED)).toBe(EXPANDED);
    });

    it("leaves a collapsed field alone", () => {
      const state = collapsed(true);
      expect(reopenField(state)).toBe(state);
    });
  });

  describe("collapseTo", () => {
    it("animates on the inline pill", () => {
      mockMedia({ wide: true, reducedMotion: false });
      expect(collapseTo(true)).toEqual(collapsing(true));
    });

    it("collapses at once when it can't animate", () => {
      mockMedia({ wide: false, reducedMotion: false });
      expect(collapseTo(false)).toEqual(collapsed(false));
    });
  });

  describe("finishCollapse", () => {
    it("finishes a collapse, keeping returnFocus", () => {
      expect(finishCollapse(collapsing(true))).toEqual(collapsed(true));
      expect(finishCollapse(collapsing(false))).toEqual(collapsed(false));
    });

    it("leaves other states alone", () => {
      expect(finishCollapse(EXPANDED)).toBe(EXPANDED);
      const state = collapsed(false);
      expect(finishCollapse(state)).toBe(state);
    });
  });

  describe("afterEscape", () => {
    it("clears a query and stays", () => {
      expect(afterEscape(EXPANDED, true)).toEqual({ state: EXPANDED, clearQuery: true });
    });

    it("collapses an empty field, returning focus", () => {
      mockMedia({ wide: true, reducedMotion: false });
      expect(afterEscape(EXPANDED, false)).toEqual({
        state: collapsing(true),
        clearQuery: false,
      });
    });

    it("collapses at once when it can't animate", () => {
      expect(afterEscape(EXPANDED, false)).toEqual({
        state: collapsed(true),
        clearQuery: false,
      });
    });
  });

  describe("afterBlur", () => {
    describe.each([true, false])("with query %s", (hasQuery) => {
      describe.each([true, false])("inline %s", (inline) => {
        it("leaves a collapsed field alone", () => {
          const state = collapsed(false);
          expect(afterBlur(state, hasQuery, inline)).toEqual({ state, closeResults: false });
        });

        it("stops a collapse from pulling focus back", () => {
          expect(afterBlur(collapsing(true), hasQuery, inline)).toEqual({
            state: collapsing(false),
            closeResults: false,
          });
        });
      });
    });

    it("keeps the inline pill open with its query, closing results", () => {
      expect(afterBlur(EXPANDED, true, true)).toEqual({ state: EXPANDED, closeResults: true });
    });

    it.each([
      { hasQuery: true, inline: false },
      { hasQuery: false, inline: true },
      { hasQuery: false, inline: false },
    ])("collapses without returning focus (query $hasQuery, inline $inline)", ({ hasQuery, inline }) => {
      mockMedia({ wide: true, reducedMotion: false });
      expect(afterBlur(EXPANDED, hasQuery, inline)).toEqual({
        state: collapsing(false),
        closeResults: true,
      });
    });
  });
});
