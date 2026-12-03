"use client";

import { type ReactNode, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/lib/utils";
import { PersonCarousel } from "@/components/ui/open-session/person-carousel";
import { SessionDotStrip } from "@/components/ui/open-session/session-dot-strip";
import { LIST_DATE_COLUMN, SessionRow } from "@/components/ui/open-session/session-row";
import { TodayBlock } from "@/components/ui/open-session/today-block";
import type { MenuPerson, MenuSession } from "@/components/ui/open-session/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type OpenSessionMenuModel,
  type LoadedPersonSessions,
  useOpenSessionMenu,
} from "@/lib/hooks/use-open-session-menu";
import { shortDate } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

type OpenSession = (session: MenuSession, person: MenuPerson) => void;

function openedMessage(session: MenuSession, person: MenuPerson): string {
  return `Opened ${person.firstName} · ${shortDate(session.start)} · ${session.title}`;
}

function TriggerPill() {
  return (
    <PopoverTrigger asChild>
      <Button
        variant="secondary"
        size="sm"
        aria-label="Open session menu"
        className="px-2.5 data-[state=open]:bg-brand-tint sm:px-3.5"
      >
        <Video />
        <span className="hidden sm:inline">Open session</span>
        <ChevronDown />
      </Button>
    </PopoverTrigger>
  );
}

function LoadingRows() {
  return (
    <div aria-busy="true" aria-label="Loading sessions">
      {[0, 1, 2].map((n) => (
        <div key={n} className="flex min-h-11 items-center gap-2.5 px-2.5 py-[5px]">
          <span className={LIST_DATE_COLUMN}>
            <Skeleton className="h-3.5 w-[72px]" />
          </span>
          <Skeleton className="h-3.5 flex-1" />
        </div>
      ))}
    </div>
  );
}

function ErrorRow({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-2 px-2.5 text-sm text-muted-foreground">
      {message}
      <Button variant="link" className="h-auto p-0 text-sm" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

function EmptyRow({ person }: { person: MenuPerson }) {
  return (
    <p className="flex min-h-11 items-center px-2.5 text-sm text-muted-foreground">
      No sessions with {person.firstName} yet
    </p>
  );
}

function findIn(state: LoadedPersonSessions, id: Id): Option<MenuSession> {
  const found = [...state.list, ...state.groups.flatMap((g) => g.sessions)].find((s) => s.id === id);
  return found ? Some(found) : None;
}

interface LoadedSectionProps {
  state: LoadedPersonSessions;
  current: OpenSessionMenuModel["current"];
  now: OpenSessionMenuModel["now"];
  onOpen: OpenSession;
}

function LoadedSection({ state, current, now, onOpen }: LoadedSectionProps) {
  const select = (id: Id) => {
    const session = findIn(state, id);
    if (session.some) onOpen(session.val, state.person);
  };
  if (state.list.length === 0 && state.groups.length === 0) {
    return <EmptyRow person={state.person} />;
  }
  return (
    <>
      <SessionDotStrip
        personName={state.person.fullName}
        groups={state.groups}
        kindOf={state.kindOf}
        onSelect={select}
      />
      {state.list.map((session) => (
        <SessionRow
          key={session.id}
          variant="list"
          session={session}
          isCurrent={current.some && current.val === session.id}
          now={now}
          onSelect={select}
        />
      ))}
    </>
  );
}

interface SessionListProps extends LoadedSectionProps {
  busy: boolean;
}

/**
 * The same element whether loaded or loading the next person, so the swap
 * keeps the DOM. A quick load swaps lists cleanly; a slow one dims the old
 * list after a beat (the delay applies only on the way into busy).
 */
function SessionList({ busy, ...props }: SessionListProps) {
  return (
    <Section>
      <div
        aria-busy={busy}
        aria-label={busy ? "Loading sessions" : undefined}
        inert={busy}
        className={cn("transition-opacity duration-200", busy && "opacity-50 delay-300")}
      >
        <LoadedSection {...props} />
      </div>
    </Section>
  );
}

function PersonSection({ menu, onOpen }: { menu: OpenSessionMenuModel; onOpen: OpenSession }) {
  const { sessions } = menu;
  const list = { current: menu.current, now: menu.now, onOpen };
  switch (sessions.kind) {
    case "no-people":
      return null;
    case "loading":
      return sessions.previous.some ? (
        <SessionList busy state={sessions.previous.val} {...list} />
      ) : (
        <Section><LoadingRows /></Section>
      );
    case "error":
      return <Section><ErrorRow message="Couldn't load sessions" retry={sessions.retry} /></Section>;
    case "loaded":
      return <SessionList busy={false} state={sessions} {...list} />;
    default: {
      const _exhaustive: never = sessions;
      throw new Error(`Unhandled sessions state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function Section({ children }: { children: ReactNode }) {
  return <section className="px-1.5 pb-2.5 pt-1.5">{children}</section>;
}

function MenuBody({ menu, onOpen }: { menu: OpenSessionMenuModel; onOpen: OpenSession }) {
  const openToday = (id: Id) => {
    const entry = menu.today.find((e) => e.session.id === id);
    if (entry) onOpen(entry.session, entry.person);
  };
  return (
    <div className="min-h-0 overflow-y-auto">
      {menu.todayError.some ? (
        <Section>
          <ErrorRow message="Couldn't load today's sessions" retry={menu.todayError.val} />
        </Section>
      ) : (
        <TodayBlock entries={menu.today} onSelect={openToday} />
      )}
      {menu.selectedId.some && (
        <PersonCarousel
          people={menu.people}
          hiddenInactive={menu.hiddenInactive}
          onShowInactive={menu.showInactive}
          selectedId={menu.selectedId.val}
          page={menu.page}
          onPageChange={menu.setPage}
          onSelect={menu.selectPerson}
        />
      )}
      <PersonSection menu={menu} onOpen={onOpen} />
    </div>
  );
}

export function OpenSessionMenu() {
  const [open, setOpen] = useState(false);
  const menu = useOpenSessionMenu();
  const router = useRouter();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) menu.reset();
  };

  const openSession: OpenSession = (session, person) => {
    setOpen(false);
    router.push(`/coaching-sessions/${session.id}`);
    toast.success(openedMessage(session, person));
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <TriggerPill />
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label="Open session"
        className="flex max-h-[min(600px,80vh)] w-[420px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-popover p-0 shadow-popover"
      >
        <MenuBody menu={menu} onOpen={openSession} />
      </PopoverContent>
    </Popover>
  );
}
