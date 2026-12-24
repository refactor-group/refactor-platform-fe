import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { createNewSessionDialogStore } from "@/lib/stores/new-session-dialog-store";
import { None, Some } from "@/types/option";

const AUG_20 = DateTime.fromISO("2026-08-20T00:00", { zone: "America/Chicago" });

describe("newSessionDialogStore", () => {
  it("starts closed", () => {
    const store = createNewSessionDialogStore();
    expect(store.getState().open).toEqual(None);
  });

  it("opens a schedule request and closes it", () => {
    const store = createNewSessionDialogStore();
    store.getState().openSchedule(Some(AUG_20), None);
    const open = store.getState().open;
    expect(open.some && open.val.request).toEqual({ kind: "schedule", date: Some(AUG_20), person: None, ask: None });
    store.getState().close(open.some ? open.val.id : -1);
    expect(store.getState().open).toEqual(None);
  });

  it("carries a person to preselect", () => {
    const store = createNewSessionDialogStore();
    store.getState().openSchedule(None, Some("sara"));
    const open = store.getState().open;
    expect(open.some && open.val.request).toEqual({ kind: "schedule", date: None, person: Some("sara"), ask: None });
  });

  it("gives every open a new id, so the dialog remounts fresh", () => {
    const store = createNewSessionDialogStore();
    store.getState().openSchedule(None, None);
    const first = store.getState().open;
    store.getState().close(first.some ? first.val.id : -1);
    store.getState().openSchedule(None, None);
    const second = store.getState().open;
    expect(first.some && second.some && first.val.id !== second.val.id).toBe(true);
  });

  it("ignores a close from an earlier request, so a late save can't close a newer dialog", () => {
    const store = createNewSessionDialogStore();
    store.getState().openSchedule(None, None);
    const first = store.getState().open;
    store.getState().openSchedule(Some(AUG_20), None);
    const second = store.getState().open;
    store.getState().close(first.some ? first.val.id : -1);
    expect(store.getState().open).toEqual(second);
  });
});
