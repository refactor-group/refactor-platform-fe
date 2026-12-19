import { describe, it, expect, beforeEach } from "vitest";
import { createUiPreferencesStore } from "@/lib/stores/ui-preferences-state-store";
import { MembersView } from "@/lib/members-list/view";

const persisted = () => JSON.parse(localStorage.getItem("ui-preferences-store") ?? "null");

describe("ui preferences: members view", () => {
  beforeEach(() => localStorage.clear());

  it("starts with no stored view", () => {
    expect(createUiPreferencesStore().getState().membersView).toEqual({});
  });

  it("sets and reads a view per user, and persists it", () => {
    const store = createUiPreferencesStore();
    store.getState().setMembersView("user-a", MembersView.AllPeople);
    store.getState().setMembersView("user-b", MembersView.Relationship);
    expect(store.getState().membersView).toEqual({
      "user-a": MembersView.AllPeople,
      "user-b": MembersView.Relationship,
    });
    expect(persisted().state.membersView).toEqual({ "user-a": "all-people", "user-b": "relationship" });
    expect(createUiPreferencesStore().getState().membersView["user-a"]).toBe(MembersView.AllPeople);
  });

  it("defaults the field when older stored preferences lack it", () => {
    localStorage.setItem(
      "ui-preferences-store",
      JSON.stringify({ state: { viewedTranscripts: { s1: "t1" } }, version: 1 })
    );
    const state = createUiPreferencesStore().getState();
    expect(state.viewedTranscripts).toEqual({ s1: "t1" });
    expect(state.membersView).toEqual({});
  });
});
