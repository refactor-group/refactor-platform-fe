"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef } from "react";
import type { AnimationEvent, CSSProperties, KeyboardEvent, ReactNode, RefObject, SyntheticEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DateTime } from "ts-luxon";
import { useDraggable } from "@dnd-kit/core";
import { ArrowRight, CalendarClock, Check } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { PulsingDot, PulsingDotTone } from "@/components/ui/pulsing-dot";
import { durationText } from "@/lib/scheduling-copy";
import { startedBy, timeOfDay } from "@/lib/session-window";
import {
  CardFooter,
  CardTense,
  cardNoteText,
  liveTopicsText,
  type CardView,
} from "@/lib/week-grid/card";
import { type Option, None, Some } from "@/types/option";
import { SessionCardMenu, type OnSessionAction } from "./session-card-menu";

export interface SessionCardHandlers {
  onAction: OnSessionAction;
  onOpen: (view: CardView) => void;
  onPrepare?: (view: CardView) => void;
  onMove?: (view: CardView) => void;
  onHighlightEnd?: () => void;
}

export enum SessionCardLayout {
  Grid = "grid",
  Agenda = "agenda",
}

/** The size and focus ring every card in the week shares. */
export const cardShape = (layout: SessionCardLayout): string =>
  cn(
    "flex flex-col gap-1.5 rounded-xl p-[11px] outline-none",
    layout === SessionCardLayout.Grid && "min-h-32",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
  );

type JustDragged = Option<RefObject<boolean>>;

export interface SessionCardProps extends SessionCardHandlers {
  view: CardView;
  dimmed?: boolean;
  /** Just jumped to: flashes once and takes focus. */
  highlighted?: boolean;
  layout?: SessionCardLayout;
  /** Present where cards drag; true just after a drag, so its trailing click is ignored. */
  justDragged?: JustDragged;
}

const HIGHLIGHT_CLASS = "animate-week-highlight motion-reduce:animate-week-highlight-still";

const CARD_HINT = "Enter opens the session. Shift+F10 shows actions.";

interface CardHintIds {
  hint: string;
  filteredOut: string;
}

const CardHintContext = createContext<Option<CardHintIds>>(None);

function useCardHintIds(): CardHintIds {
  const id = useId();
  return useMemo(() => ({ hint: `${id}hint`, filteredOut: `${id}filtered` }), [id]);
}

/** Renders the cards' descriptions once for every card inside it to reference. */
export function SessionCardHint({ children, active = true }: { children: ReactNode; active?: boolean }) {
  const ids = useCardHintIds();
  const shared = useMemo(() => Some(ids), [ids]);
  return (
    <CardHintContext.Provider value={shared}>
      {active && <CardHintText ids={ids} />}
      {children}
    </CardHintContext.Provider>
  );
}

function CardHintText({ ids }: { ids: CardHintIds }) {
  return (
    <>
      <span id={ids.hint} className="sr-only">
        {CARD_HINT}
      </span>
      {/* Hidden, so it's read only as a dimmed card's description. */}
      <span id={ids.filteredOut} hidden>
        Filtered out.
      </span>
    </>
  );
}

export function SessionCard({
  view,
  dimmed = false,
  highlighted = false,
  layout = SessionCardLayout.Grid,
  justDragged = None,
  onAction,
  onOpen,
  onPrepare,
  onMove,
  onHighlightEnd,
}: SessionCardProps) {
  const isPast = view.tense === CardTense.Past;
  const isAgenda = layout === SessionCardLayout.Agenda;
  const canMove = view.editable && view.canManage && view.schedulingOpen;
  const draggable = canMove && justDragged.some;
  const sharedHint = useContext(CardHintContext);
  const ownHintIds = useCardHintIds();
  const hintIds = sharedHint.some ? sharedHint.val : ownHintIds;
  const time = timeOfDay(view.start);
  const length = durationText(view.session.duration_minutes);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: view.session.id, disabled: !draggable });
  const onClick = () => {
    if (wasJustDragged(justDragged)) return;
    onOpen(view);
  };
  const cardRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (highlighted) cardRef.current?.focus({ preventScroll: true });
  }, [highlighted]);
  const onAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.animationName === "highlight-tint") onHighlightEnd?.();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && e.target === e.currentTarget) onOpen(view);
    listeners?.onKeyDown?.(e);
  };

  return (
    <>
      <SessionCardMenu view={view} onAction={onAction}>
        <div
          ref={(node) => {
            setNodeRef(node);
            cardRef.current = node;
          }}
          data-testid={`session-card-${view.session.id}`}
          data-tense={view.tense}
          data-dimmed={String(dimmed)}
          data-highlighted={String(highlighted)}
          data-draggable={String(draggable)}
          tabIndex={0}
          aria-label={`${time}, ${length}, ${view.name}${view.newTimeRequested ? ", new time requested" : ""}`}
          aria-describedby={[
            ...(dimmed ? [hintIds.filteredOut] : []),
            hintIds.hint,
            ...(draggable ? [attributes["aria-describedby"]] : []),
          ].join(" ")}
          {...(draggable && { "aria-roledescription": attributes["aria-roledescription"] })}
          {...listeners}
          onClick={onClick}
          onKeyDown={onKeyDown}
          onAnimationEnd={onAnimationEnd}
          style={elapsedFill(view)}
          className={cn(
            cardShape(layout),
            // A long press opens the card's menu, so it mustn't also select text or show iOS's callout.
            "relative cursor-pointer select-none [-webkit-touch-callout:none]",
            draggable && "cursor-grab",
            isPast ? "bg-well" : "bg-card shadow-card",
            dimmed && "opacity-[.28]",
            highlighted && HIGHLIGHT_CLASS,
            isDragging && "cursor-grabbing opacity-[.35] outline-dashed outline-1 outline-faint"
          )}
        >
          <span
            className={cn(
              "flex flex-wrap gap-x-1 text-xs tabular-nums",
              isPast ? "text-faint" : "text-muted-foreground"
            )}
          >
            <span>{time}</span> <span className="whitespace-nowrap">· {length}</span>
            {view.newTimeRequested && isAgenda && (
              <span className="-my-1 ml-1 grid h-6 w-6 place-items-center rounded-full bg-brand-tint text-brand-strong">
                <CalendarClock aria-hidden className="h-3.5 w-3.5" />
              </span>
            )}
          </span>
          <span
            className={cn(
              "truncate text-[13px] font-semibold",
              isPast ? "text-muted-foreground" : "text-foreground"
            )}
          >
            {view.name}
          </span>
          <div className="flex flex-col gap-0.5">
            {view.newTimeRequested && !isAgenda && (
              <span className="text-tiny font-medium text-brand">New time requested</span>
            )}
            <CardNoteLine note={view.note} />
          </div>
          {view.elapsed.some && <NowDot elapsed={view.elapsed.val} />}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5">
            <CardFooterLine view={view} onPrepare={onPrepare} justDragged={justDragged} />
            {isAgenda && (
              <div className="ml-auto flex items-center gap-1.5">
                {canMove && onMove && <CardButton label="Move" name="Move" onClick={() => onMove(view)} />}
                {/* "Open" fits beside Ready and Move on a phone; the name keeps "session". */}
                <CardButton label="Open" name="Open session" onClick={() => onOpen(view)} />
              </div>
            )}
          </div>
        </div>
      </SessionCardMenu>
      {sharedHint.none && <CardHintText ids={ownHintIds} />}
    </>
  );
}

function wasJustDragged(justDragged: JustDragged): boolean {
  return justDragged.some && justDragged.val.current;
}

const sessionHref = (sessionId: string) => `/coaching-sessions/${sessionId}`;

function stopPropagation(e: SyntheticEvent) {
  e.stopPropagation();
}

function CardButton({ label, name, onClick }: { label: string; name: string; onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={name}
      className="px-3 text-[13px]"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onKeyDown={stopPropagation}
    >
      {label}
    </Button>
  );
}

function CardNoteLine({ note }: Pick<CardView, "note">) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-tiny tabular-nums",
        note.kind === "noTopics" ? "text-warning-text" : "text-muted-foreground"
      )}
    >
      {note.kind === "relative" && note.pulse && (
        <PulsingDot tone={PulsingDotTone.Accent} className="mt-1 h-1.5 w-1.5 self-start" />
      )}
      {note.kind === "relative" ? (
        <RelativeNote text={note.text} topicCount={note.topicCount} />
      ) : (
        <span className="whitespace-nowrap">{cardNoteText(note)}</span>
      )}
    </span>
  );
}

function RelativeNote({ text, topicCount }: { text: string; topicCount: number }) {
  return (
    <span>
      <span className="whitespace-nowrap">{text} ·</span>{" "}
      <span className={cn("whitespace-nowrap", topicCount === 0 && "text-warning-text")}>
        {liveTopicsText(topicCount)}
      </span>
    </span>
  );
}

export enum PillTone {
  Neutral = "neutral",
  Positive = "positive",
}

const PILL_TONE: Record<PillTone, string> = {
  [PillTone.Neutral]: "bg-fill text-foreground hover:bg-fill-hover",
  [PillTone.Positive]: "bg-positive-tint text-positive hover:bg-positive-wash",
};

export function pillClass(tone: PillTone): string {
  return cn(
    "inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-tiny font-medium transition-colors duration-150",
    PILL_TONE[tone]
  );
}

function SessionLinkPill({
  sessionId,
  tone,
  label,
  children,
}: {
  sessionId: string;
  tone: PillTone;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={sessionHref(sessionId)}
      aria-label={label}
      onClick={stopPropagation}
      onKeyDown={stopPropagation}
      className={pillClass(tone)}
    >
      {children}
      <ArrowRight className="h-3 w-3" aria-hidden />
    </Link>
  );
}

type PrepareHandler = SessionCardHandlers["onPrepare"];

interface FooterPillProps {
  view: CardView;
  onPrepare: PrepareHandler;
  justDragged: JustDragged;
  tone: PillTone;
  label: string;
  children: ReactNode;
}

function FooterPill({ view, onPrepare, justDragged, tone, label, children }: FooterPillProps) {
  const router = useRouter();
  if (view.started || !onPrepare) {
    return (
      <SessionLinkPill sessionId={view.session.id} tone={tone} label={label}>
        {children}
      </SessionLinkPill>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={(e) => {
        e.stopPropagation();
        if (wasJustDragged(justDragged)) return;
        if (startedBy(view.start, DateTime.now())) router.push(sessionHref(view.session.id));
        else onPrepare(view);
      }}
      onKeyDown={stopPropagation}
      className={pillClass(tone)}
    >
      {children}
      <ArrowRight className="h-3 w-3" aria-hidden />
    </button>
  );
}

function CardFooterLine({
  view,
  onPrepare,
  justDragged,
}: {
  view: CardView;
  onPrepare: PrepareHandler;
  justDragged: JustDragged;
}) {
  switch (view.footer) {
    case CardFooter.Ready:
      return (
        <FooterPill view={view} onPrepare={onPrepare} justDragged={justDragged} tone={PillTone.Positive} label={`Ready for ${view.name}`}>
          <Check className="h-3 w-3" aria-hidden />
          Ready
        </FooterPill>
      );
    case CardFooter.Prepare:
      return (
        <FooterPill view={view} onPrepare={onPrepare} justDragged={justDragged} tone={PillTone.Neutral} label={`Prepare for ${view.name}`}>
          Prepare
        </FooterPill>
      );
    case CardFooter.Done:
      return <span className="text-tiny font-medium text-faint">Done</span>;
    default: {
      const _exhaustive: never = view.footer;
      throw new Error(`Unhandled card footer: ${_exhaustive}`);
    }
  }
}

function elapsedFill(view: CardView): CSSProperties {
  if (view.elapsed.none) return {};
  const to = `${view.elapsed.val * 100}%`;
  return { backgroundImage: `linear-gradient(hsl(var(--brand-elapsed)) ${to}, transparent ${to})` };
}

function NowDot({ elapsed }: { elapsed: number }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-0 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand"
      style={{ top: `${elapsed * 100}%` }}
    />
  );
}
