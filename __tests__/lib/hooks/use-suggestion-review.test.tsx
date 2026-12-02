// The review hook behind accept, dismiss and restore, and the toast copy for
// each failure.

import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ok, err } from "neverthrow";
import { DateTime } from "ts-luxon";
import { toast } from "@/lib/toast";
import {
  useSuggestionReview,
  suggestionFailureMessage,
} from "@/lib/hooks/use-suggestion-review";
import { TranscriptSuggestionApi } from "@/lib/api/transcript-suggestions";
import {
  AcceptAs,
  DueSource,
  type Acceptance,
  type ActionEdits,
  type ActionSuggestion,
} from "@/types/transcript-suggestion";
import { Some, None } from "@/types/option";
import { createMockAction } from "../../test-utils";
import { createMockActionSuggestion } from "../../factories/action-suggestion.factory";

vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("@/lib/api/transcript-suggestions", () => ({
  TranscriptSuggestionApi: {
    accept: vi.fn(),
    dismiss: vi.fn(),
    restore: vi.fn(),
  },
}));

const suggestion: ActionSuggestion = createMockActionSuggestion({
  coaching_session_id: "s-1",
  quote: "q",
  default_due: { at: DateTime.now(), source: Some(DueSource.NextSession) },
});

const edits: ActionEdits = {
  body: "Edited",
  due_by: None,
  assignee_ids: ["coachee-1"],
  goal_id: None,
};

const asAction: Acceptance = { as: AcceptAs.Action, edits: Some(edits) };
const unedited: Acceptance = { as: AcceptAs.Action, edits: None };

function setup() {
  const refreshSuggestions = vi.fn();
  const refreshActions = vi.fn();
  const refreshAgreements = vi.fn();
  const { result } = renderHook(() =>
    useSuggestionReview({
      coachingSessionId: "s-1",
      refreshSuggestions,
      refreshActions,
      refreshAgreements,
      nameOf: () => None,
    })
  );
  return { result, refreshSuggestions, refreshActions, refreshAgreements };
}

describe("useSuggestionReview", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts, refreshes suggestions and actions, and returns the new action", async () => {
    const created = { type: AcceptAs.Action, action: createMockAction({ id: "act-new" }) } as const;
    vi.mocked(TranscriptSuggestionApi.accept).mockResolvedValue(ok(created));
    const { result, refreshSuggestions, refreshActions, refreshAgreements } = setup();

    let accepted;
    await act(async () => {
      accepted = await result.current.accept(suggestion, asAction);
    });

    expect(TranscriptSuggestionApi.accept).toHaveBeenCalledWith("s-1", "sug-1", asAction);
    expect(accepted).toEqual(Some(created));
    expect(refreshSuggestions).toHaveBeenCalled();
    expect(refreshActions).toHaveBeenCalled();
    expect(refreshAgreements).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("accepts as an agreement, refreshes suggestions and agreements, and says where it went", async () => {
    const created = {
      type: AcceptAs.Agreement,
      agreement: {
        id: "agr-1",
        coaching_session_id: "s-1",
        body: "We agree",
        user_id: "coach-1",
        created_at: DateTime.now(),
        updated_at: DateTime.now(),
      },
    } as const;
    vi.mocked(TranscriptSuggestionApi.accept).mockResolvedValue(ok(created));
    const { result, refreshSuggestions, refreshActions, refreshAgreements } = setup();
    const acceptance: Acceptance = { as: AcceptAs.Agreement, body: None };

    let accepted;
    await act(async () => {
      accepted = await result.current.accept(suggestion, acceptance);
    });

    expect(TranscriptSuggestionApi.accept).toHaveBeenCalledWith("s-1", "sug-1", acceptance);
    expect(accepted).toEqual(Some(created));
    expect(refreshSuggestions).toHaveBeenCalled();
    expect(refreshAgreements).toHaveBeenCalled();
    expect(refreshActions).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Added to agreements");
  });

  it("refreshes every list it could touch when the accept's reply can't be read", async () => {
    vi.mocked(TranscriptSuggestionApi.accept).mockResolvedValue(err({ kind: "unreadable_reply" }));
    const { result, refreshSuggestions, refreshActions, refreshAgreements } = setup();

    let accepted;
    await act(async () => {
      accepted = await result.current.accept(suggestion, unedited);
    });

    expect(accepted).toEqual(None);
    expect(toast.error).toHaveBeenCalledWith("Couldn't confirm that went through · Showing the latest");
    expect(refreshSuggestions).toHaveBeenCalled();
    expect(refreshActions).toHaveBeenCalled();
    expect(refreshAgreements).toHaveBeenCalled();
  });

  it("toasts and refreshes when the suggestion was already handled", async () => {
    vi.mocked(TranscriptSuggestionApi.accept).mockResolvedValue(err({ kind: "no_longer_pending" }));
    const { result, refreshSuggestions, refreshActions } = setup();

    let accepted;
    await act(async () => {
      accepted = await result.current.accept(suggestion, unedited);
    });

    expect(accepted).toEqual(None);
    expect(toast.error).toHaveBeenCalledWith("Someone already handled this suggestion");
    expect(refreshSuggestions).toHaveBeenCalled();
    expect(refreshActions).not.toHaveBeenCalled();
  });

  it("dismisses and refreshes suggestions", async () => {
    vi.mocked(TranscriptSuggestionApi.dismiss).mockResolvedValue(ok(undefined));
    const { result, refreshSuggestions } = setup();

    let dismissed;
    await act(async () => {
      dismissed = await result.current.dismiss(suggestion);
    });

    expect(TranscriptSuggestionApi.dismiss).toHaveBeenCalledWith("s-1", "sug-1");
    expect(dismissed).toBe(true);
    expect(refreshSuggestions).toHaveBeenCalled();
  });

  it("reports a forbidden dismiss", async () => {
    vi.mocked(TranscriptSuggestionApi.dismiss).mockResolvedValue(err({ kind: "forbidden" }));
    const { result } = setup();

    let dismissed;
    await act(async () => {
      dismissed = await result.current.dismiss(suggestion);
    });

    expect(dismissed).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Only your coach can change this suggestion");
  });

  it("words a failed accept with edits", async () => {
    vi.mocked(TranscriptSuggestionApi.accept).mockResolvedValue(err({ kind: "invalid" }));
    const { result } = setup();

    let accepted;
    await act(async () => {
      accepted = await result.current.accept(suggestion, asAction);
    });

    expect(accepted).toEqual(None);
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't accept the suggestion · Check it and try again"
    );
  });

  it("no longer offers a separate save", () => {
    const { result } = setup();
    expect("save" in result.current).toBe(false);
  });
});

describe("suggestionFailureMessage", () => {
  it("words every failure", () => {
    expect(suggestionFailureMessage("accept", { kind: "no_longer_pending" })).toBe(
      "Someone already handled this suggestion"
    );
    expect(suggestionFailureMessage("accept", { kind: "forbidden" })).toBe(
      "Only your coach can change this suggestion"
    );
    expect(suggestionFailureMessage("dismiss", { kind: "not_found" })).toBe(
      "This suggestion is no longer available"
    );
    expect(suggestionFailureMessage("accept", { kind: "invalid" })).toBe(
      "Couldn't accept the suggestion · Check it and try again"
    );
    expect(suggestionFailureMessage("accept", { kind: "network" })).toBe(
      "Couldn't accept the suggestion · Check your connection and try again"
    );
    expect(suggestionFailureMessage("dismiss", { kind: "unexpected", status: Some(500) })).toBe(
      "Couldn't dismiss the suggestion"
    );
  });
});
