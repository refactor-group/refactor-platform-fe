"use client";

import { useEffect } from "react";
import { YourTasksCard } from "@/components/ui/dashboard/your-tasks-card";
import { TaskWindow } from "@/lib/briefing-window";
import { usePrevious } from "@/lib/hooks/use-previous";
import { useYourTasks } from "@/lib/hooks/use-your-tasks";
import { useYourTasksDialogStore } from "@/lib/providers/your-tasks-dialog-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import type { Option } from "@/types/option";

function isHeldBy(open: Option<{ request: YourTasksRequest }>, window: TaskWindow): boolean {
  return open.some && open.val.request.kind === "window" && open.val.request.window === window;
}

/** Refreshes once when the dialog closes, so summaries update and finished sessions settle. */
function useRefreshOnClose(isOpen: boolean, refresh: () => void) {
  const wasOpen = usePrevious(isOpen);
  useEffect(() => {
    if (wasOpen && !isOpen) refresh();
  }, [wasOpen, isOpen, refresh]);
}

/** Today's and this week's task cards; keeps the tasks' 30s clock from re-rendering the dashboard. */
export function YourTasksCards() {
  const { state, refresh } = useYourTasks();
  const open = useYourTasksDialogStore((s) => s.open);
  const openWindow = useYourTasksDialogStore((s) => s.openWindow);
  useRefreshOnClose(open.some, refresh);
  return (
    <>
      {[TaskWindow.Today, TaskWindow.ThisWeek].map((window) => (
        <YourTasksCard
          key={window}
          window={window}
          state={state}
          retry={refresh}
          onOpen={(start) => openWindow(window, start)}
          held={isHeldBy(open, window)}
        />
      ))}
    </>
  );
}
