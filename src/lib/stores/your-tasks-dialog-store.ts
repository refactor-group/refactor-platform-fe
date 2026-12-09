import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { TaskWindow } from "@/lib/briefing-window";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Option, None, Some } from "@/types/option";

export type YourTasksRequest =
  | { kind: "window"; window: TaskWindow; start: Option<string> }
  | { kind: "session"; session: EnrichedCoachingSession };

interface YourTasksDialogState {
  /** `id` changes on every open so the dialog remounts with fresh state. */
  open: Option<{ id: number; request: YourTasksRequest }>;
}

interface YourTasksDialogActions {
  /** `start` is the task id to open on. */
  openWindow: (window: TaskWindow, start: Option<string>) => void;
  openSession: (session: EnrichedCoachingSession) => void;
  /** Closes request `id` only, so a late save from an earlier dialog can't close a newer one. */
  close: (id: number) => void;
}

export type YourTasksDialogStore = YourTasksDialogState & YourTasksDialogActions;

export const createYourTasksDialogStore = () => {
  let opens = 0;
  return create<YourTasksDialogStore>()(
    devtools((set, get) => {
      const openWith = (request: YourTasksRequest) => {
        opens += 1;
        set({ open: Some({ id: opens, request }) });
      };
      return {
        open: None,
        openWindow: (window, start) => openWith({ kind: "window", window, start }),
        openSession: (session) => openWith({ kind: "session", session }),
        close: (id) => {
          const { open } = get();
          if (open.some && open.val.id === id) set({ open: None });
        },
      };
    })
  );
};
