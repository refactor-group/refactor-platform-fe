import { describe, it, expect, beforeEach } from "vitest";
import { createTimezoneDisplayStore } from "@/lib/stores/timezone-display-store";
import { None, Some } from "@/types/option";

const LISBON = "Europe/Lisbon";
const PAIR = "America/Chicago|Europe/Lisbon";

const persisted = () => JSON.parse(localStorage.getItem("timezone-display") ?? "null");

describe("timezone display store", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reads an unknown user as no override and nothing answered", () => {
    const store = createTimezoneDisplayStore().getState();
    expect(store.overrideFor("nobody")).toEqual(None);
    expect(store.answeredFor("nobody")).toEqual([]);
  });

  it("sets, reads and clears an override", () => {
    const store = createTimezoneDisplayStore();
    store.getState().setOverride("user-a", LISBON);
    expect(store.getState().overrideFor("user-a")).toEqual(Some(LISBON));

    store.getState().clearOverride("user-a");
    expect(store.getState().overrideFor("user-a")).toEqual(None);
  });

  it("stores an answered pair once", () => {
    const store = createTimezoneDisplayStore();
    store.getState().markAnswered("user-a", PAIR);
    store.getState().markAnswered("user-a", PAIR);
    expect(store.getState().answeredFor("user-a")).toEqual([PAIR]);
  });

  it("keeps two people apart", () => {
    const store = createTimezoneDisplayStore();
    store.getState().setOverride("user-a", LISBON);
    store.getState().markAnswered("user-a", PAIR);

    expect(store.getState().overrideFor("user-b")).toEqual(None);
    expect(store.getState().answeredFor("user-b")).toEqual([]);
    expect(store.getState().overrideFor("user-a")).toEqual(Some(LISBON));
  });

  it("persists by user, with a null override after a clear", () => {
    const store = createTimezoneDisplayStore();
    store.getState().setOverride("user-a", LISBON);
    store.getState().markAnswered("user-a", PAIR);
    expect(persisted()).toEqual({
      state: { byUser: { "user-a": { override: LISBON, answered: [PAIR] } } },
      version: 1,
    });

    store.getState().clearOverride("user-a");
    expect(persisted()).toEqual({
      state: { byUser: { "user-a": { override: null, answered: [PAIR] } } },
      version: 1,
    });
  });

  it("reads back what an earlier store persisted", () => {
    createTimezoneDisplayStore().getState().setOverride("user-a", LISBON);
    expect(createTimezoneDisplayStore().getState().overrideFor("user-a")).toEqual(Some(LISBON));
  });
});
