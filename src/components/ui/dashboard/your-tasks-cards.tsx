"use client";

import { YourTasksCard } from "@/components/ui/dashboard/your-tasks-card";
import { TaskWindow } from "@/lib/briefing-window";
import { useYourTasks } from "@/lib/hooks/use-your-tasks";
import type { Option } from "@/types/option";

interface YourTasksCardsProps {
  onOpen: (start: Option<string>) => void;
}

/** Today's and this week's task cards; keeps the tasks' 30s clock from re-rendering the dashboard. */
export function YourTasksCards({ onOpen }: YourTasksCardsProps) {
  const { state, refresh } = useYourTasks();
  return (
    <>
      <YourTasksCard window={TaskWindow.Today} state={state} retry={refresh} onOpen={onOpen} held={false} />
      <YourTasksCard window={TaskWindow.ThisWeek} state={state} retry={refresh} onOpen={onOpen} held={false} />
    </>
  );
}
