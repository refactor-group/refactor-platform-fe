import { describe, it, expect, beforeEach } from "vitest";
import { createTimezoneDisplayStore, sanitizeByUser } from "@/lib/stores/timezone-display-store";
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

  it("reads garbage in storage as nothing stored", () => {
    localStorage.setItem("timezone-display", '{"state":{"byUser":"garbage"},"version":1}');
    const store = createTimezoneDisplayStore().getState();
    expect(store.overrideFor("user-a")).toEqual(None);
    expect(store.answeredFor("user-a")).toEqual([]);
  });

  it.each([
    ['{"state":{"byUser":null},"version":1}'],
    ['{"state":{"byUser":{"user-a":{"override":"Europe/Lisbon"}}},"version":1}'],
    ['{"state":{"byUser":{"user-a":{"override":7,"answered":[7]}}},"version":1}'],
  ])("reads malformed storage %s as nothing stored", (stored) => {
    localStorage.setItem("timezone-display", stored);
    const store = createTimezoneDisplayStore().getState();
    expect(store.overrideFor("user-a")).toEqual(None);
    expect(store.answeredFor("user-a")).toEqual([]);
  });

  it("survives storage that is not JSON", () => {
    localStorage.setItem("timezone-display", "not json");
    const store = createTimezoneDisplayStore().getState();
    expect(store.overrideFor("user-a")).toEqual(None);
    expect(store.answeredFor("user-a")).toEqual([]);
  });
});

describe("sanitizeByUser", () => {
  it.each([[null], ["x"], [[]], [42]])("reads %j as no records", (raw) => {
    expect(sanitizeByUser(raw)).toEqual({});
  });

  it("keeps a well-formed record", () => {
    const byUser = { a: { override: LISBON, answered: ["p|q"] } };
    expect(sanitizeByUser(byUser)).toEqual(byUser);
  });

  it("nulls a non-string override and drops non-string answers", () => {
    expect(sanitizeByUser({ a: { override: 5, answered: ["p|q", 7] } })).toEqual({
      a: { override: null, answered: ["p|q"] },
    });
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

  it("nulls an empty override", () => {
    expect(sanitizeByUser({ a: { override: "", answered: [] } })).toEqual({
      a: { override: null, answered: [] },
    });
  });

  it("keeps the good records beside a bad one", () => {
    expect(sanitizeByUser({ a: "x", b: { override: null, answered: [] } })).toEqual({
      b: { override: null, answered: [] },
    });
  });
});
