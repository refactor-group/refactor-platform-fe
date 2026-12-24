import type { WeekItem } from "@/lib/week-grid/week-item";
import { SessionCard, type SessionCardHandlers, type SessionCardProps } from "./session-card";
import { SessionRequestCard, type SessionRequestCardHandlers } from "./session-request-card";

export interface WeekItemHandlers {
  session: SessionCardHandlers;
  request: SessionRequestCardHandlers;
}

interface WeekItemCardProps extends Pick<SessionCardProps, "layout" | "justDragged"> {
  item: WeekItem;
  handlers: WeekItemHandlers;
}

export function WeekItemCard({ item, handlers, layout, justDragged }: WeekItemCardProps) {
  switch (item.kind) {
    case "session":
      return (
        <SessionCard
          view={item}
          dimmed={item.dimmed}
          highlighted={item.highlighted}
          layout={layout}
          justDragged={justDragged}
          {...handlers.session}
        />
      );
    case "request":
      return <SessionRequestCard card={item} layout={layout} {...handlers.request} />;
    default: {
      const _exhaustive: never = item;
      throw new Error(`Unhandled week item: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
