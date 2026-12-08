import { describe, it, expect } from "vitest";
import { searchHitHref } from "@/lib/utils/search-hit-href";
import { Some, None } from "@/types/option";
import { ItemStatus } from "@/types/general";
import { TopicStatus } from "@/types/coaching-session-topic";
import { SearchHitType, TranscriptSuggestionTarget, type SearchHit } from "@/types/search";

const base = {
  id: "hit-1",
  score: 1,
  title: "t",
  snippet: None,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  organization_id: "org-1",
  coaching_relationship_id: Some("rel-1"),
};

describe("searchHitHref", () => {
  it("links sessions to their page", () => {
    const hit: SearchHit = {
      ...base,
      type: SearchHitType.CoachingSession,
      date: "2026-01-01T00:00:00",
    };
    expect(searchHitHref(hit)).toEqual(Some("/coaching-sessions/hit-1"));
  });

  it("links goals to the goals panel of their creating session, else the dashboard", () => {
    const inSession: SearchHit = {
      ...base,
      type: SearchHitType.Goal,
      status: ItemStatus.InProgress,
      created_in_session_id: Some("sess-1"),
    };
    expect(searchHitHref(inSession)).toEqual(Some("/coaching-sessions/sess-1?panel=goals"));
    expect(searchHitHref({ ...inSession, created_in_session_id: None })).toEqual(
      Some("/dashboard")
    );
  });

  it("links actions to the actions panel with a highlight", () => {
    const hit: SearchHit = {
      ...base,
      type: SearchHitType.Action,
      coaching_session_id: Some("sess-1"),
      goal_id: None,
      status: ItemStatus.NotStarted,
      due_by: None,
      session_date: None,
      session_title: None,
    };
    expect(searchHitHref(hit)).toEqual(
      Some("/coaching-sessions/sess-1?panel=actions&highlight=hit-1")
    );
    expect(searchHitHref({ ...hit, coaching_session_id: None })).toEqual(Some("/actions"));
  });

  it("returns None for agreements and topics without a session", () => {
    const agreement: SearchHit = {
      ...base,
      type: SearchHitType.Agreement,
      coaching_session_id: None,
      session_date: None,
      session_title: None,
    };
    expect(searchHitHref(agreement).none).toBe(true);
    expect(searchHitHref({ ...agreement, coaching_session_id: Some("s") })).toEqual(
      Some("/coaching-sessions/s?panel=agreements")
    );

    const topic: SearchHit = {
      ...base,
      type: SearchHitType.Topic,
      coaching_session_id: Some("s"),
      status: TopicStatus.Open,
    };
    expect(searchHitHref(topic)).toEqual(Some("/coaching-sessions/s"));
  });

  it("links transcript suggestions to their session's actions panel", () => {
    const hit: SearchHit = {
      ...base,
      type: SearchHitType.TranscriptSuggestion,
      target: TranscriptSuggestionTarget.Action,
      coaching_session_id: Some("sess-1"),
      session_date: "2026-01-01T00:00:00",
      session_title: "Weekly sync",
    };
    expect(searchHitHref(hit)).toEqual(
      Some("/coaching-sessions/sess-1?panel=actions&highlight=hit-1")
    );
    expect(searchHitHref({ ...hit, coaching_session_id: None }).none).toBe(true);
  });

  it("links a transcript hit to its segment in the open transcript", () => {
    const hit: SearchHit = {
      ...base,
      id: "seg-9",
      type: SearchHitType.Transcript,
      coaching_session_id: "sess-1",
      session_date: "2026-01-01T00:00:00",
      start_ms: 84200,
    };
    expect(searchHitHref(hit)).toEqual(Some("/coaching-sessions/sess-1?transcript=1&segment=seg-9"));
  });

  describe("people and organizations", () => {
    const directoryBase = {
      id: "dir-1",
      score: 0.95,
      title: "t",
      snippet: None,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    const person = (organization_ids: string[]): SearchHit => ({
      ...directoryBase,
      type: SearchHitType.User,
      email: "jane@example.com",
      organization_ids,
    });

    it("links an organization to its member list", () => {
      const hit: SearchHit = {
        ...directoryBase,
        id: "org-7",
        type: SearchHitType.Organization,
        slug: "acme",
      };
      expect(searchHitHref(hit)).toEqual(Some("/organizations/org-7/members"));
    });

    it("links a person to the current organization's member list when they are in it", () => {
      expect(searchHitHref(person(["org-1", "org-2"]), Some("org-2"))).toEqual(
        Some("/organizations/org-2/members")
      );
    });

    it("links a person to their first organization otherwise", () => {
      expect(searchHitHref(person(["org-1", "org-2"]), Some("org-9"))).toEqual(
        Some("/organizations/org-1/members")
      );
      expect(searchHitHref(person(["org-1", "org-2"]))).toEqual(
        Some("/organizations/org-1/members")
      );
    });

    it("has nowhere to send a person in no organization", () => {
      expect(searchHitHref(person([]), Some("org-1")).none).toBe(true);
    });
  });
});
