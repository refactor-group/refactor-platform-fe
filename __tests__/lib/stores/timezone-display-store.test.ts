import { describe, it, expect, beforeEach } from "vitest";
import { answeredIn, createTimezoneDisplayStore, overrideIn, sanitizeByUser } from "@/lib/stores/timezone-display-store";
import { None, Some } from "@/types/option";

const LISBON = "Europe/Lisbon";
const PAIR = "America/Chicago|Europe/Lisbon";

const persisted = () => JSON.parse(localStorage.getItem("timezone-display") ?? "null");

describe("timezone display store", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("sets, reads, persists and clears an override by user", () => {
    const store = createTimezoneDisplayStore();
    store.getState().setOverride("user-a", LISBON);
    store.getState().markAnswered("user-a", PAIR);
    expect(overrideIn(store.getState().byUser, "user-a")).toEqual(Some(LISBON));
    expect(persisted()).toEqual({
      state: { byUser: { "user-a": { override: LISBON, answered: [PAIR] } } },
      version: 1,
    });

    store.getState().clearOverride("user-a");
    expect(overrideIn(store.getState().byUser, "user-a")).toEqual(None);
    expect(persisted()).toEqual({
      state: { byUser: { "user-a": { override: null, answered: [PAIR] } } },
      version: 1,
    });
  });

  it("stores an answered pair once", () => {
    const store = createTimezoneDisplayStore();
    store.getState().markAnswered("user-a", PAIR);
    store.getState().markAnswered("user-a", PAIR);
    expect(answeredIn(store.getState().byUser, "user-a")).toEqual([PAIR]);
  });

  it("keeps two people apart", () => {
    const store = createTimezoneDisplayStore();
    store.getState().setOverride("user-a", LISBON);
    store.getState().markAnswered("user-a", PAIR);

    expect(overrideIn(store.getState().byUser, "user-b")).toEqual(None);
    expect(answeredIn(store.getState().byUser, "user-b")).toEqual([]);
    expect(overrideIn(store.getState().byUser, "user-a")).toEqual(Some(LISBON));
  });

  it("reads back what an earlier store persisted", () => {
    createTimezoneDisplayStore().getState().setOverride("user-a", LISBON);
    expect(overrideIn(createTimezoneDisplayStore().getState().byUser, "user-a")).toEqual(Some(LISBON));
  });

  it.each([
    ["a malformed record", '{"state":{"byUser":{"user-a":{"override":"Europe/Lisbon"}}},"version":1}'],
    ["storage that is not JSON", "not json"],
  ])("reads %s as nothing stored", (_label, stored) => {
    localStorage.setItem("timezone-display", stored);
    const store = createTimezoneDisplayStore().getState();
    expect(overrideIn(store.byUser, "user-a")).toEqual(None);
    expect(answeredIn(store.byUser, "user-a")).toEqual([]);
  });
});

describe("sanitizeByUser", () => {
  it.each([[null], ["x"], [[]], [42]])("reads %j as no records", (raw) => {
    expect(sanitizeByUser(raw)).toEqual({});
  });

  it.each([
    ["a non-string override, dropping non-string answers", { override: 5, answered: ["p|q", 7] }, ["p|q"]],
    ["an empty override", { override: "", answered: [] }, []],
  ])("nulls %s", (_label, record, answered) => {
    expect(sanitizeByUser({ a: record })).toEqual({ a: { override: null, answered } });
  });

  it.each([[{ a: { override: LISBON } }], [{ a: null }], [{ a: "x" }]])("drops the record in %j", (raw) => {
    expect(sanitizeByUser(raw)).toEqual({});
  });

  it("never lets a stored __proto__ key replace the prototype", () => {
    const result = sanitizeByUser(
      JSON.parse('{"__proto__":{"override":"Europe/Lisbon","answered":[]},"u1":{"override":null,"answered":[]}}')
    );
    expect(Object.keys(result)).toEqual(["u1"]);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  it("keeps the good records beside a bad one", () => {
    expect(sanitizeByUser({ a: "x", b: { override: null, answered: [] } })).toEqual({
      b: { override: null, answered: [] },
    });
  });
});
