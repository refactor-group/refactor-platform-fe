import { describe, expect, it } from "vitest";
import { TaskWindow } from "@/lib/briefing-window";
import { createYourTasksDialogStore } from "@/lib/stores/your-tasks-dialog-store";
import { None, Some } from "@/types/option";
import { createMockEnrichedSession } from "../../test-utils";

describe("yourTasksDialogStore", () => {
  it("starts closed", () => {
    expect(createYourTasksDialogStore().getState().open).toEqual(None);
  });

  it("opens a window request and closes it", () => {
    const store = createYourTasksDialogStore();
    store.getState().openWindow(TaskWindow.Today, Some("action:a1"));
    const open = store.getState().open;
    expect(open.some && open.val.request).toEqual({ kind: "window", window: TaskWindow.Today, start: Some("action:a1") });
    store.getState().close(open.some ? open.val.id : -1);
    expect(store.getState().open).toEqual(None);
  });

  it("stores the session for a session request", () => {
    const store = createYourTasksDialogStore();
    const session = createMockEnrichedSession({ id: "s1" });
    store.getState().openSession(session);
    const open = store.getState().open;
    expect(open.some && open.val.request).toEqual({ kind: "session", session });
  });

  it("gives every open a new id, and ignores a close from an earlier request", () => {
    const store = createYourTasksDialogStore();
    store.getState().openWindow(TaskWindow.Today, None);
    const first = store.getState().open;
    store.getState().openWindow(TaskWindow.ThisWeek, None);
    const second = store.getState().open;
    expect(first.some && second.some && first.val.id !== second.val.id).toBe(true);
    store.getState().close(first.some ? first.val.id : -1);
    expect(store.getState().open).toEqual(second);
  });
});
