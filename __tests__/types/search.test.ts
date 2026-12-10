import { describe, it, expect } from "vitest";
import {
  CONTENT_TYPES,
  DIRECTORY_TYPES,
  SearchHitType,
  TranscriptSuggestionTarget,
  isSearchableQuery,
  parseSearchHit,
  parseSearchResponse,
  splitSnippet,
} from "@/types/search";
import { ItemStatus } from "@/types/general";
import { TopicStatus } from "@/types/coaching-session-topic";

const base = {
  id: "hit-1",
  score: 0.5,
  title: "Weekly planning habit",
  snippet: "Build a <mark>weekly</mark> ritual",
  created_at: "2026-08-14T09:12:00Z",
  updated_at: "2026-09-02T16:40:00Z",
  organization_id: "org-1",
  coaching_relationship_id: "rel-1",
};

describe("parseSearchHit", () => {
  it("parses a coaching session hit", () => {
    const hit = parseSearchHit({
      ...base,
      type: "coaching_session",
      date: "2026-09-01T09:00:00",
    });
    expect(hit.some && hit.val.type === SearchHitType.CoachingSession).toBe(true);
    if (hit.some && hit.val.type === SearchHitType.CoachingSession) {
      expect(hit.val.date).toBe("2026-09-01T09:00:00");
      expect(hit.val.snippet).toEqual({ some: true, none: false, val: base.snippet });
    }
  });

  it("wraps nullable goal fields in Option", () => {
    const hit = parseSearchHit({
      ...base,
      type: "goal",
      status: "InProgress",
      created_in_session_id: null,
      snippet: null,
    });
    expect(hit.some).toBe(true);
    if (hit.some && hit.val.type === SearchHitType.Goal) {
      expect(hit.val.status).toBe(ItemStatus.InProgress);
      expect(hit.val.created_in_session_id.none).toBe(true);
      expect(hit.val.snippet.none).toBe(true);
    }
  });

  it("parses action extras", () => {
    const hit = parseSearchHit({
      ...base,
      type: "action",
      coaching_session_id: "sess-1",
      goal_id: "goal-1",
      status: "NotStarted",
      due_by: null,
      session_date: "2026-09-01T09:00:00",
      session_title: "Weekly sync",
    });
    if (!hit.some || hit.val.type !== SearchHitType.Action) throw new Error("expected action");
    expect(hit.val.coaching_session_id).toEqual({ some: true, none: false, val: "sess-1" });
    expect(hit.val.session_title).toEqual({ some: true, none: false, val: "Weekly sync" });
    expect(hit.val.goal_id).toEqual({ some: true, none: false, val: "goal-1" });
    expect(hit.val.due_by.none).toBe(true);
  });

  it("parses topic status", () => {
    const hit = parseSearchHit({
      ...base,
      type: "topic",
      coaching_session_id: "sess-1",
      status: "Discussed",
    });
    if (!hit.some || hit.val.type !== SearchHitType.Topic) throw new Error("expected topic");
    expect(hit.val.status).toBe(TopicStatus.Discussed);
  });

  it("parses a transcript suggestion hit", () => {
    const hit = parseSearchHit({
      ...base,
      type: "transcript_suggestion",
      target: "action",
      coaching_session_id: "sess-1",
      session_date: "2026-09-01T09:00:00",
      session_title: "Weekly sync",
    });
    if (!hit.some || hit.val.type !== SearchHitType.TranscriptSuggestion) {
      throw new Error("expected transcript suggestion");
    }
    expect(hit.val.target).toBe(TranscriptSuggestionTarget.Action);
    expect(hit.val.coaching_session_id).toEqual({ some: true, none: false, val: "sess-1" });
    expect(hit.val.session_title).toBe("Weekly sync");
  });

  it("parses a hit for every type it asks for", () => {
    // The fields each type needs beyond the base; a new hit type must add its own here.
    const required: Record<SearchHitType, Record<string, string | number | string[]>> = {
      [SearchHitType.CoachingSession]: { date: "2026-09-01T09:00:00" },
      [SearchHitType.Goal]: {},
      [SearchHitType.Action]: {},
      [SearchHitType.Agreement]: {},
      [SearchHitType.Topic]: {},
      [SearchHitType.TranscriptSuggestion]: {
        session_date: "2026-09-01T09:00:00",
        session_title: "Weekly sync",
      },
      [SearchHitType.Transcript]: {
        coaching_session_id: "sess-1",
        session_date: "2026-09-01T09:00:00",
        start_ms: 84200,
      },
      [SearchHitType.User]: { email: "jane@example.com", organization_ids: ["org-1"] },
      [SearchHitType.Organization]: { slug: "acme" },
    };
    const types = Object.values(SearchHitType);
    for (const type of types) {
      expect(parseSearchHit({ ...base, ...required[type], type }).some, type).toBe(true);
    }
    expect([...CONTENT_TYPES, ...DIRECTORY_TYPES]).toHaveLength(types.length);
  });

  it("keeps people and organizations out of the content types", () => {
    expect(DIRECTORY_TYPES).toEqual(["users", "organizations"]);
    expect(CONTENT_TYPES).not.toContain("users");
    expect(CONTENT_TYPES).not.toContain("organizations");
  });

  describe("people and organizations", () => {
    // Neither carries organization_id or coaching_relationship_id, and snippet is always null.
    const directoryBase = {
      id: "dir-1",
      score: 0.95,
      title: "Jane Doe",
      snippet: null,
      created_at: "2026-08-14T09:12:00Z",
      updated_at: "2026-09-02T16:40:00Z",
    };
    const user = {
      ...directoryBase,
      type: "user",
      email: "jane@example.com",
      first_name: "Jane",
      last_name: "Doe",
      display_name: null,
      organization_ids: ["org-1", "org-2"],
    };

    it("parses a user hit", () => {
      const hit = parseSearchHit(user);
      if (!hit.some || hit.val.type !== SearchHitType.User) throw new Error("expected user");
      expect(hit.val.email).toBe("jane@example.com");
      expect(hit.val.organization_ids).toEqual(["org-1", "org-2"]);
      expect(hit.val.snippet.none).toBe(true);
    });

    it("parses a user in no organization, as a super admin can receive", () => {
      const hit = parseSearchHit({ ...user, organization_ids: [] });
      if (!hit.some || hit.val.type !== SearchHitType.User) throw new Error("expected user");
      expect(hit.val.organization_ids).toEqual([]);
    });

    it("doesn't depend on the name fields, which nothing reads", () => {
      const nameless = { ...user, first_name: null, last_name: null, display_name: null };
      expect(parseSearchHit(nameless).some).toBe(true);
    });

    it("throws on a user hit with no email or a malformed organization list", () => {
      expect(() => parseSearchHit({ ...user, email: undefined })).toThrow();
      expect(() => parseSearchHit({ ...user, organization_ids: undefined })).toThrow();
      expect(() => parseSearchHit({ ...user, organization_ids: ["org-1", 2] })).toThrow();
    });

    it("parses an organization hit", () => {
      const hit = parseSearchHit({
        ...directoryBase,
        type: "organization",
        title: "Acme",
        name: "Acme",
        slug: "acme",
      });
      if (!hit.some || hit.val.type !== SearchHitType.Organization) {
        throw new Error("expected organization");
      }
      expect(hit.val.title).toBe("Acme");
      expect(hit.val.slug).toBe("acme");
    });

    it("throws on an organization hit with no slug", () => {
      expect(() => parseSearchHit({ ...directoryBase, type: "organization" })).toThrow();
    });
  });

  it("parses a transcript hit, whose updated_at is always null", () => {
    const hit = parseSearchHit({
      ...base,
      id: "seg-9",
      type: "transcript",
      title: "Career growth",
      updated_at: null,
      transcription_id: "tx-1",
      coaching_session_id: "sess-1",
      session_date: "2026-07-02T13:00:00",
      start_ms: 84200,
      end_ms: 91500,
      speaker_label: "Speaker A",
    });
    if (!hit.some || hit.val.type !== SearchHitType.Transcript) {
      throw new Error("expected transcript");
    }
    expect(hit.val.coaching_session_id).toBe("sess-1");
    expect(hit.val.start_ms).toBe(84200);
  });

  it("still requires updated_at on every other hit type", () => {
    const goal = { ...base, type: "goal", status: "InProgress", created_in_session_id: null };
    expect(parseSearchHit(goal).some).toBe(true);
    expect(() => parseSearchHit({ ...goal, updated_at: null })).toThrow();
  });

  it("throws on a transcript hit with no session or start", () => {
    const transcript = { ...base, type: "transcript", session_date: "2026-07-02T13:00:00" };
    expect(() => parseSearchHit({ ...transcript, start_ms: 84200 })).toThrow();
    expect(() => parseSearchHit({ ...transcript, coaching_session_id: "sess-1" })).toThrow();
  });

  it("returns None for hit types this client does not know", () => {
    expect(parseSearchHit({ ...base, type: "note" }).none).toBe(true);
    expect(parseSearchHit({ ...base, type: "webhook" }).none).toBe(true);
  });

  it("throws on a hit missing required fields", () => {
    expect(() => parseSearchHit({ type: "goal", id: "x" })).toThrow();
    expect(() => parseSearchHit("nope")).toThrow();
  });
});

describe("parseSearchResponse", () => {
  it("drops unknown types and keeps the cursor", () => {
    const response = parseSearchResponse({
      query: "weekly",
      limit: 25,
      hits: [
        { ...base, type: "goal", status: "InProgress", created_in_session_id: null },
        { ...base, id: "u-1", type: "webhook" },
        { ...base, id: "ag-1", type: "agreement", coaching_session_id: "sess-1" },
      ],
      next_cursor: "AT2c",
    });
    expect(response.hits.map((h) => h.type)).toEqual([
      SearchHitType.Goal,
      SearchHitType.Agreement,
    ]);
    expect(response.next_cursor).toEqual({ some: true, none: false, val: "AT2c" });
  });

  it("maps a null cursor to None", () => {
    const response = parseSearchResponse({ query: "x", limit: 25, hits: [], next_cursor: null });
    expect(response.next_cursor.none).toBe(true);
  });

  it("throws when hits is not an array", () => {
    expect(() => parseSearchResponse({ query: "x" })).toThrow();
  });
});

describe("splitSnippet", () => {
  it("splits marks into highlighted segments", () => {
    expect(splitSnippet("Build a <mark>weekly</mark> <mark>plan</mark> ritual")).toEqual([
      { text: "Build a ", highlighted: false },
      { text: "weekly", highlighted: true },
      { text: " ", highlighted: false },
      { text: "plan", highlighted: true },
      { text: " ritual", highlighted: false },
    ]);
  });

  it("returns one plain segment when there are no marks", () => {
    expect(splitSnippet("plain text")).toEqual([{ text: "plain text", highlighted: false }]);
  });

  it("unescapes HTML entities in both plain and highlighted segments", () => {
    expect(splitSnippet("<mark>Plan</mark> Q3 &amp; Q4")).toEqual([
      { text: "Plan", highlighted: true },
      { text: " Q3 & Q4", highlighted: false },
    ]);
    expect(splitSnippet("if a &lt; b then <mark>retry</mark>")).toEqual([
      { text: "if a < b then ", highlighted: false },
      { text: "retry", highlighted: true },
    ]);
    expect(splitSnippet("<mark>a &gt; b</mark>")).toEqual([{ text: "a > b", highlighted: true }]);
  });

  it("unescapes &amp; last so a doubly escaped entity stays literal", () => {
    expect(splitSnippet("&amp;lt;")).toEqual([{ text: "&lt;", highlighted: false }]);
  });
});

describe("isSearchableQuery", () => {
  it("requires two characters after trimming", () => {
    expect(isSearchableQuery(" a ")).toBe(false);
    expect(isSearchableQuery("ab")).toBe(true);
    expect(isSearchableQuery("  ab  ")).toBe(true);
  });
});
