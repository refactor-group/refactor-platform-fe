"use client";

import { YourTasksCard } from "@/components/ui/dashboard/your-tasks-card";
import { TaskWindow } from "@/lib/briefing-window";
import { useOnClose } from "@/lib/hooks/use-on-close";
import { useYourTasks } from "@/lib/hooks/use-your-tasks";
import { useYourTasksDialogStore } from "@/lib/providers/your-tasks-dialog-store-provider";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import type { Option } from "@/types/option";

function isHeldBy(open: Option<{ request: YourTasksRequest }>, window: TaskWindow): boolean {
  return open.some && open.val.request.kind === "window" && open.val.request.window === window;
}

/** Today's and this week's task cards; keeps the tasks' 30s clock from re-rendering the dashboard. */
export function YourTasksCards() {
  const { state, refresh } = useYourTasks();
  const open = useYourTasksDialogStore((s) => s.open);
  const openWindow = useYourTasksDialogStore((s) => s.openWindow);
  // So summaries update and finished sessions settle.
  useOnClose(open.some, refresh);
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
