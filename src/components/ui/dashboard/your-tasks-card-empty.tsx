import { CheckDisc } from "@/components/ui/check-disc";
import { BriefingCardLabel } from "@/components/ui/dashboard/briefing-card";
import type { TaskWindow } from "@/lib/briefing-window";
import { cardLabel, emptyLine, emptyTitle } from "@/lib/your-tasks-copy";

interface YourTasksCardEmptyProps {
  window: TaskWindow;
  sessionCount: number;
}

/** Body of the Your tasks card when nothing is due in its window. */
export function YourTasksCardEmpty({ window, sessionCount }: YourTasksCardEmptyProps) {
  const line = emptyLine(window, sessionCount);
  return (
    <>
      <BriefingCardLabel text={cardLabel(window)} />
      <div className="my-auto flex flex-col items-center text-center">
        <CheckDisc size={44} tone="positive" />
        <p className="mt-4 text-subhead">{emptyTitle(window)}</p>
        {line.some && <p className="mt-1.5 text-sm text-muted-foreground">{line.val}</p>}
      </div>
    </>
  );
}
