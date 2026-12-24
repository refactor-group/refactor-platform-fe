"use client";

import { type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject, type UIEvent, useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckDisc } from "@/components/ui/check-disc";
import { Spinner } from "@/components/ui/spinner";
import { StepSummary, type SummaryPart } from "@/components/ui/step-summary";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useVisibleViewport, type VisibleViewport } from "@/lib/hooks/use-visible-viewport";
import { type Id } from "@/types/general";
import { None, type Option, Some, unwrapOr } from "@/types/option";

export interface StepRailItem {
  id: string;
  label: string;
  value: string;
  done: boolean;
  current: boolean;
  notice?: string;
}

export enum StepRailKind {
  Flat = "flat",
  Grouped = "grouped",
}

export interface StepRailGroup {
  id: string;
  person: { userId: Id; initials: string };
  label: string;
  steps: StepRailItem[];
}

export type StepRail =
  | { kind: StepRailKind.Flat; steps: StepRailItem[]; onSelect: Option<SelectStep> }
  | { kind: StepRailKind.Grouped; groups: StepRailGroup[]; onSelect: SelectStep };

type SelectStep = (stepId: string) => void;

export function flatRail(steps: StepRailItem[], onSelect?: SelectStep): StepRail {
  return { kind: StepRailKind.Flat, steps, onSelect: onSelect ? Some(onSelect) : None };
}

/** Tall is 560px (New session), Standard is 520px. */
export enum StepDialogHeight {
  Tall = "tall",
  Standard = "standard",
}

/** Single is a read-only view: no position, arrows, footer or step list. */
export enum StepDialogVariant {
  Steps = "steps",
  Single = "single",
}

export enum MobileFooterLayout {
  Next = "next",
  Stepper = "stepper",
}

export type StepDialogLead =
  | { kind: "confirm"; label: string; disabled: boolean; pending: boolean; onConfirm: () => void }
  | { kind: "hint"; text: string }
  | { kind: "none" };

type ConfirmLead = Extract<StepDialogLead, { kind: "confirm" }>;

export interface StepTitleMark {
  done: boolean;
  doneLabel: string;
  notDoneLabel: string;
}

interface StepPosition {
  index: number;
  total: number;
}

interface StepDialogProps {
  open: boolean;
  onClose: () => void;
  /** Overrides returning focus to what had it on open, for an opener that's gone by then, like a menu item. */
  onCloseAutoFocus?: (event: Event) => void;
  title: string;
  /** It takes another dialog's place, so it appears without fading in. */
  swappedIn?: boolean;
  railHeader?: ReactNode;
  rail: StepRail;
  railFooter?: ReactNode;
  stepTitle: string;
  stepSubline?: string;
  sublineAdornment?: ReactNode;
  children: ReactNode;
  lead: StepDialogLead;
  position: StepPosition;
  onPrev: Option<() => void>;
  onNext: Option<() => void>;
  height: StepDialogHeight;
  variant: StepDialogVariant;
  mobileFooter?: MobileFooterLayout;
  /** Phones show a bottom sheet with these choices at the top, instead of the full-screen view. */
  sheetSummary?: SummaryPart[][];
  closeLast?: boolean;
  focusKey?: string;
  titleClamp?: boolean;
  titleMark?: StepTitleMark;
}

const FIELD_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const CONTROL_TAGS = new Set(["BUTTON", "A"]);

function heightClass(height: StepDialogHeight): string {
  switch (height) {
    case StepDialogHeight.Tall:
      return "h-[620px]";
    case StepDialogHeight.Standard:
      return "h-[520px]";
    default: {
      const _exhaustive: never = height;
      throw new Error(`Unhandled StepDialogHeight: ${_exhaustive}`);
    }
  }
}

function isEnabledConfirm(lead: StepDialogLead): lead is ConfirmLead {
  return lead.kind === "confirm" && !lead.disabled && !lead.pending;
}

function isField(element: HTMLElement): boolean {
  return (
    FIELD_TAGS.has(element.tagName) ||
    element.isContentEditable ||
    element.closest('[contenteditable]:not([contenteditable="false"])') !== null
  );
}

function ownsEnter(target: EventTarget): boolean {
  return target instanceof HTMLElement && (CONTROL_TAGS.has(target.tagName) || isField(target));
}

function isStepHeading(target: EventTarget): boolean {
  return target instanceof HTMLElement && target.hasAttribute("data-step-heading");
}

function confirmOnEnter(lead: StepDialogLead) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (!isEnabledConfirm(lead) || ownsEnter(event.target) || isStepHeading(event.target)) return;
    event.preventDefault();
    lead.onConfirm();
  };
}

/** Focus the dialog itself on open so no control shows a ring until the user tabs. */
export function focusContent(event: Event) {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}

function activeElement(): Option<HTMLElement> {
  const focused = document.activeElement;
  return focused instanceof HTMLElement && focused !== document.body ? Some(focused) : None;
}

/** No Dialog.Trigger opens these dialogs, so Radix has nothing to refocus on close. */
function useReturnFocus() {
  const opener = useRef<Option<HTMLElement>>(None);
  return {
    onOpenAutoFocus(event: Event) {
      opener.current = activeElement();
      focusContent(event);
    },
    onCloseAutoFocus(event: Event) {
      event.preventDefault();
      const target = opener.current;
      if (target.some && target.val.isConnected) target.val.focus();
    },
  };
}

function isInsideToaster(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-sonner-toaster]") !== null;
}

export function keepOpenForToasts(event: Event) {
  if (isInsideToaster(event.target)) event.preventDefault();
}

function positionText({ index, total }: StepPosition): string {
  return `${index} of ${total}`;
}

// ─── Shared pieces ───────────────────────────────────────────────────

function ConfirmButton({ lead, size, className }: { lead: ConfirmLead; size: "lg" | "xl"; className?: string }) {
  return (
    <Button size={size} className={className} disabled={lead.disabled || lead.pending} onClick={lead.onConfirm}>
      {lead.pending && <Spinner aria-hidden />}
      {lead.label}
    </Button>
  );
}

function CloseButton({ size, className }: { size: "icon-sm" | "icon-md"; className?: string }) {
  return (
    <DialogPrimitive.Close asChild>
      <Button variant="ghost" size={size} aria-label="Close" className={className}>
        <X className="!h-[18px] !w-[18px] text-ink-2" />
      </Button>
    </DialogPrimitive.Close>
  );
}

function StepArrow({ direction, onStep }: { direction: "prev" | "next"; onStep: Option<() => void> }) {
  const prev = direction === "prev";
  return (
    <Button
      variant="secondary"
      size="icon-lg"
      aria-label={prev ? "Previous step" : "Next step"}
      disabled={onStep.none}
      onClick={onStep.some ? onStep.val : undefined}
    >
      {prev ? <ArrowLeft /> : <ArrowRight />}
    </Button>
  );
}

function StepSubline({ text, adornment }: { text?: string; adornment?: ReactNode }) {
  if (!adornment) return text ? <p className="mt-2 text-sm text-ink-2">{text}</p> : null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      {text && <p className="text-sm text-ink-2">{text}</p>}
      {adornment}
    </div>
  );
}

// ─── Desktop: rail + pane ────────────────────────────────────────────

type MarkSize = 16 | 20;

const MARK_CLASSES: Record<MarkSize, { offset: string; ring: string }> = {
  16: { offset: "mt-0.5", ring: "h-4 w-4" },
  20: { offset: "mt-1.5", ring: "h-5 w-5" },
};

function StepMark({ done, size }: { done: boolean; size: MarkSize }) {
  const { offset, ring } = MARK_CLASSES[size];
  return done ? (
    <span data-step-mark="done" className="contents">
      <CheckDisc size={size} tone="positive" className={offset} />
    </span>
  ) : (
    <span
      aria-hidden
      data-step-mark="pending"
      className={cn(offset, ring, "shrink-0 rounded-full border-[1.5px] border-status-idle")}
    />
  );
}

function RowNotice({ notice }: { notice?: string }) {
  if (notice === undefined) return null;
  return (
    <>
      <span aria-hidden data-step-notice className="size-1.5 shrink-0 self-center rounded-full bg-brand" />
      <span className="sr-only">, {notice}</span>
    </>
  );
}

type CurrentRef = RefObject<HTMLLIElement | null>;

const ROW = "gap-2.5 rounded-lg p-2.5";

function valueTone(done: boolean): string {
  return done ? "text-foreground" : "text-muted-foreground";
}

function hasRailSteps(rail: StepRail): boolean {
  switch (rail.kind) {
    case StepRailKind.Flat:
      return rail.steps.length > 0;
    case StepRailKind.Grouped:
      return rail.groups.length > 0;
    default: {
      const _exhaustive: never = rail;
      throw new Error(`Unhandled StepRail: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function railSteps(rail: StepRail): StepRailItem[] {
  switch (rail.kind) {
    case StepRailKind.Flat:
      return rail.steps;
    case StepRailKind.Grouped:
      return rail.groups.flatMap((group) => group.steps);
    default: {
      const _exhaustive: never = rail;
      throw new Error(`Unhandled StepRail: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function firstCurrentId(rail: StepRail): Option<string> {
  const current = railSteps(rail).find((step) => step.current);
  return current ? Some(current.id) : None;
}

function scrollRef(step: StepRailItem, currentId: Option<string>, currentRef: CurrentRef): CurrentRef | undefined {
  return currentId.some && currentId.val === step.id ? currentRef : undefined;
}

interface RowScroll {
  currentId: Option<string>;
  currentRef: CurrentRef;
}

function RailRow({ step, currentId, currentRef }: { step: StepRailItem } & RowScroll) {
  return (
    <li
      ref={scrollRef(step, currentId, currentRef)}
      aria-current={step.current ? "step" : undefined}
      className={cn("flex", ROW, step.current && "bg-rail-current")}
    >
      <StepMark done={step.done} size={16} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-muted-foreground">{step.label}</div>
        <div className={cn("line-clamp-2 break-words text-item font-medium", valueTone(step.done))}>
          {step.value}
        </div>
      </div>
      <RowNotice notice={step.notice} />
    </li>
  );
}

function SelectableRailRow({
  step,
  currentId,
  currentRef,
  onSelect,
  className,
}: { step: StepRailItem; onSelect: SelectStep; className?: string } & RowScroll) {
  return (
    <li ref={scrollRef(step, currentId, currentRef)} className={className}>
      <button
        type="button"
        aria-current={step.current ? "step" : undefined}
        onClick={() => onSelect(step.id)}
        className={cn(
          "flex w-full text-left",
          ROW,
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          step.current ? "bg-rail-current" : "transition-colors duration-150 hover:bg-well"
        )}
      >
        <StepMark done={step.done} size={16} />
        <span className={cn("min-w-0 flex-1 truncate text-label font-medium", valueTone(step.done))}>
          {step.value}
        </span>
        {step.done && <span className="sr-only">, done</span>}
        <RowNotice notice={step.notice} />
      </button>
    </li>
  );
}

function FlatSteps({
  steps,
  onSelect,
  ...scroll
}: { steps: StepRailItem[]; onSelect: Option<SelectStep> } & RowScroll) {
  return (
    <ol aria-label="Steps">
      {steps.map((step) =>
        onSelect.some ? (
          <SelectableRailRow key={step.id} step={step} onSelect={onSelect.val} {...scroll} />
        ) : (
          <RailRow key={step.id} step={step} {...scroll} />
        )
      )}
    </ol>
  );
}

function GroupedSteps({
  groups,
  onSelect,
  ...scroll
}: { groups: StepRailGroup[]; onSelect: SelectStep } & RowScroll) {
  const baseId = useId();
  return (
    <div role="group" aria-label="Steps">
      {groups.map((group, index) => {
        const headerId = `${baseId}-${index}`;
        return (
          <div key={group.id}>
            <div className="flex items-center gap-2 px-2.5 pb-1 pt-3 text-item font-semibold text-foreground">
              <span aria-hidden className="inline-flex shrink-0">
                <PersonAvatar userId={group.person.userId} initials={group.person.initials} size={20} />
              </span>
              <span id={headerId} className="min-w-0 truncate">
                {group.label}
              </span>
            </div>
            <ol aria-labelledby={headerId}>
              {group.steps.map((step) => (
                <SelectableRailRow
                  key={step.id}
                  step={step}
                  onSelect={onSelect}
                  className="ml-7 first:scroll-mt-9"
                  {...scroll}
                />
              ))}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function RailSteps({ rail, ...scroll }: { rail: StepRail } & RowScroll) {
  switch (rail.kind) {
    case StepRailKind.Flat:
      return <FlatSteps steps={rail.steps} onSelect={rail.onSelect} {...scroll} />;
    case StepRailKind.Grouped:
      return <GroupedSteps groups={rail.groups} onSelect={rail.onSelect} {...scroll} />;
    default: {
      const _exhaustive: never = rail;
      throw new Error(`Unhandled StepRail: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function Rail({
  title,
  railHeader,
  rail,
  railFooter,
}: Pick<StepDialogProps, "title" | "railHeader" | "rail" | "railFooter">) {
  const currentRef = useRef<HTMLLIElement>(null);
  const currentId = firstCurrentId(rail);
  const scrollKey = currentId.some && currentId.val;
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [scrollKey]);
  return (
    <div className="flex min-h-0 flex-col border-r border-rail-border bg-card pb-6 pl-6 pr-4 pt-7">
      <DialogPrimitive.Title className="text-card-title font-semibold">{title}</DialogPrimitive.Title>
      {railHeader && <div className="mt-3.5">{railHeader}</div>}
      {hasRailSteps(rail) && (
        <div className="-mx-3 mt-[18px] min-h-0 flex-1 overflow-y-auto px-1">
          <RailSteps rail={rail} currentId={currentId} currentRef={currentRef} />
        </div>
      )}
      {railFooter && <div className="mt-auto border-t border-hairline pt-3.5">{railFooter}</div>}
    </div>
  );
}

function MarkedTitle({
  mark,
  renderHeading,
}: {
  mark: StepTitleMark;
  renderHeading: (describedBy: Option<string>) => ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="flex items-start gap-2.5">
      <StepMark done={mark.done} size={20} />
      <span id={labelId} className="sr-only">
        {mark.done ? mark.doneLabel : mark.notDoneLabel}
      </span>
      {renderHeading(Some(labelId))}
    </div>
  );
}

function StepHeading({
  desktop,
  stepTitle,
  stepSubline,
  sublineAdornment,
  focusable,
  clamp,
  mark,
  headingRef,
}: Pick<StepDialogProps, "stepTitle" | "stepSubline" | "sublineAdornment"> & {
  desktop: boolean;
  focusable: boolean;
  clamp: boolean;
  mark: Option<StepTitleMark>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const heading = (describedBy: Option<string>) => (
    <h2
      ref={headingRef}
      tabIndex={focusable ? -1 : undefined}
      data-step-heading={focusable ? "" : undefined}
      aria-describedby={describedBy.some ? describedBy.val : undefined}
      className={cn(
        desktop ? "text-headline leading-[1.15]" : "text-section",
        focusable && "outline-none",
        clamp && "line-clamp-3 break-words",
        mark.some && "min-w-0"
      )}
    >
      {stepTitle}
    </h2>
  );
  return (
    <div>
      {mark.some ? <MarkedTitle mark={mark.val} renderHeading={heading} /> : heading(None)}
      <StepSubline text={stepSubline} adornment={sublineAdornment} />
    </div>
  );
}

function PaneLead({ lead }: { lead: StepDialogLead }) {
  switch (lead.kind) {
    case "confirm":
      return <ConfirmButton lead={lead} size="lg" />;
    case "hint":
      return <p className="text-[13px] text-muted-foreground">{lead.text}</p>;
    case "none":
      return null;
    default: {
      const _exhaustive: never = lead;
      throw new Error(`Unhandled StepDialogLead: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function PaneFooter({
  lead,
  position,
  onPrev,
  onNext,
}: Pick<StepDialogProps, "lead" | "position" | "onPrev" | "onNext">) {
  return (
    <div className="mt-auto flex items-center gap-2 pt-4">
      <PaneLead lead={lead} />
      <div className="flex-1" />
      <span className="mr-1 text-label tabular-nums text-muted-foreground">
        {position.total > 0 && positionText(position)}
      </span>
      <StepArrow direction="prev" onStep={onPrev} />
      <StepArrow direction="next" onStep={onNext} />
    </div>
  );
}

// ─── Mobile: full-screen step view, or a sheet ───────────────────────

function MobileTopBar({
  title,
  position,
  single,
}: Pick<StepDialogProps, "title" | "position"> & { single: boolean }) {
  return (
    <div className="flex h-14 shrink-0 items-center border-b border-hairline bg-card px-4">
      <DialogPrimitive.Title className="text-item font-medium">{title}</DialogPrimitive.Title>
      {!single && position.total > 0 && (
        <>
          <span aria-hidden className="mx-1.5 text-muted-foreground">
            ·
          </span>
          <span className="text-item tabular-nums text-muted-foreground">{positionText(position)}</span>
        </>
      )}
      <div className="flex-1" />
      <CloseButton size="icon-md" />
    </div>
  );
}

function MobileFooterAction({ lead, onNext }: Pick<StepDialogProps, "lead" | "onNext">) {
  if (onNext.some) {
    return (
      <Button size="xl" onClick={onNext.val}>
        Next
      </Button>
    );
  }
  return lead.kind === "confirm" ? <ConfirmButton lead={lead} size="xl" /> : null;
}

function MobileFooter({ lead, onPrev, onNext }: Pick<StepDialogProps, "lead" | "onPrev" | "onNext">) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-hairline bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <StepArrow direction="prev" onStep={onPrev} />
      {lead.kind === "hint" ? (
        <p className="flex-1 text-[13px] text-muted-foreground">{lead.text}</p>
      ) : (
        <div className="flex-1" />
      )}
      <MobileFooterAction lead={lead} onNext={onNext} />
    </div>
  );
}

function MobileStepperLead({ lead }: { lead: StepDialogLead }) {
  switch (lead.kind) {
    case "confirm":
      return <ConfirmButton lead={lead} size="xl" className="flex-1" />;
    case "hint":
      return <p className="flex-1 text-[13px] text-muted-foreground">{lead.text}</p>;
    case "none":
      return <div className="flex-1" />;
    default: {
      const _exhaustive: never = lead;
      throw new Error(`Unhandled StepDialogLead: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function MobileStepperFooter({ lead, onPrev, onNext }: Pick<StepDialogProps, "lead" | "onPrev" | "onNext">) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-hairline bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <StepArrow direction="prev" onStep={onPrev} />
      <MobileStepperLead lead={lead} />
      <StepArrow direction="next" onStep={onNext} />
    </div>
  );
}

function MobileStepFooter({
  layout,
  ...props
}: Pick<StepDialogProps, "lead" | "onPrev" | "onNext"> & { layout: MobileFooterLayout }) {
  switch (layout) {
    case MobileFooterLayout.Next:
      return <MobileFooter {...props} />;
    case MobileFooterLayout.Stepper:
      return <MobileStepperFooter {...props} />;
    default: {
      const _exhaustive: never = layout;
      throw new Error(`Unhandled MobileFooterLayout: ${_exhaustive}`);
    }
  }
}

// ─── One tree for both layouts ──────────────────────────────────────

const ANIMATE =
  "duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none";

const NO_ENTRANCE = "data-[state=open]:!animate-none";

/** A sheet is pinned while its summary holds still and only the step scrolls; otherwise they scroll together. */
type StepLayout = "desktop" | "pinnedSheet" | "scrollingSheet" | "fullScreen";

function isSheet(layout: StepLayout): boolean {
  return layout === "pinnedSheet" || layout === "scrollingSheet";
}

const SHEET =
  "fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[92dvh] max-w-[640px] flex-col overflow-hidden rounded-t-card bg-well outline-none dark:border-x dark:border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom";

/** Enough height to keep the summary in place while the step scrolls. */
const ROOMY_QUERY = "(min-height: 600px)";

function contentClass(layout: StepLayout, height: StepDialogHeight): string {
  switch (layout) {
    case "desktop":
      return cn(
        "fixed left-1/2 top-1/2 z-50 grid w-[860px] max-h-[calc(100vh-48px)] -translate-x-1/2 -translate-y-1/2 grid-cols-[300px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-card shadow-modal outline-none dark:border",
        heightClass(height),
        ANIMATE,
        "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]"
      );
    case "pinnedSheet":
    case "scrollingSheet":
      return cn(SHEET, ANIMATE);
    case "fullScreen":
      return cn("fixed inset-0 z-50 flex flex-col bg-well outline-none", ANIMATE);
    default: {
      const _exhaustive: never = layout;
      throw new Error(`Unhandled StepLayout: ${_exhaustive}`);
    }
  }
}

function bodyClass(layout: StepLayout): string {
  switch (layout) {
    case "desktop":
      return "relative flex min-h-0 flex-col bg-well pb-7 pl-11 pr-9 pt-8";
    case "pinnedSheet":
      return "relative flex min-h-0 flex-1 flex-col overflow-y-auto scroll-pb-24 px-4 pb-6 pt-5";
    case "scrollingSheet":
      return "flex shrink-0 grow flex-col px-4 pt-5";
    case "fullScreen":
      return "min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-6";
    default: {
      const _exhaustive: never = layout;
      throw new Error(`Unhandled StepLayout: ${_exhaustive}`);
    }
  }
}

/** Around the summary, the step and what confirming will do. */
function scrollerClass(layout: StepLayout): string {
  switch (layout) {
    case "desktop":
    case "fullScreen":
      return "contents";
    case "pinnedSheet":
      return "flex min-h-0 flex-1 flex-col";
    case "scrollingSheet":
      return "relative flex min-h-0 flex-1 flex-col overflow-y-auto scroll-pb-24 pb-6";
    default: {
      const _exhaustive: never = layout;
      throw new Error(`Unhandled StepLayout: ${_exhaustive}`);
    }
  }
}

function childrenClass(layout: StepLayout): string {
  // Desktop insets the scroll box by its negative margins so edge focus rings aren't clipped.
  if (layout === "desktop") return "-mx-1 -mb-1 mt-5 min-h-0 flex-1 overflow-y-auto p-1";
  return isSheet(layout) ? "mt-5 flex-1" : "mt-6";
}

/** Above the keyboard, the phone view takes only the visible part of the screen, and the focused field scrolls into it. */
function useAboveKeyboard(desktop: boolean, ref: RefObject<HTMLDivElement | null>): CSSProperties | undefined {
  const visible = useVisibleViewport(!desktop);
  const height = visible.some ? visible.val.height : 0;
  useEffect(() => {
    const focused = document.activeElement;
    if (height > 0 && focused instanceof HTMLElement && ref.current?.contains(focused)) {
      focused.scrollIntoView({ block: "center" });
    }
  }, [height, ref]);
  return visible.some ? visibleStyle(visible.val) : undefined;
}

/** Keeps the step where it was when a rotation or the keyboard changes which element scrolls. */
function useKeepScrollPlace(layout: StepLayout) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // How far the step itself is scrolled, without the summary above it.
  const place = useRef(0);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const body = bodyRef.current;
    if (!scroller || !body || !isSheet(layout)) return;
    if (layout === "pinnedSheet") body.scrollTop = place.current;
    else scroller.scrollTop = place.current > 0 ? body.offsetTop + place.current : 0;
    const focused = document.activeElement;
    // A focused field or summary part stays in view; a button already used in the step doesn't pull it back.
    if (focused instanceof HTMLElement && scroller.contains(focused) && (isField(focused) || !body.contains(focused))) {
      focused.scrollIntoView({ block: "nearest" });
    }
  }, [layout]);
  const onScrollerScroll = (event: UIEvent<HTMLDivElement>) => {
    if (layout !== "scrollingSheet" || !bodyRef.current) return;
    place.current = Math.max(0, event.currentTarget.scrollTop - bodyRef.current.offsetTop);
  };
  const onBodyScroll = (event: UIEvent<HTMLDivElement>) => {
    if (layout === "pinnedSheet") place.current = event.currentTarget.scrollTop;
  };
  return { scrollerRef, bodyRef, onScrollerScroll, onBodyScroll };
}

function fieldHasFocus(content: RefObject<HTMLDivElement | null>): boolean {
  const focused = document.activeElement;
  return focused instanceof HTMLElement && isField(focused) && content.current?.contains(focused) === true;
}

/** Popovers and menus portal outside the dialog content, so focus there belongs to a layer the user opened. */
function portaledLayerHasFocus(content: RefObject<HTMLDivElement | null>): boolean {
  const focused = document.activeElement;
  return focused !== null && focused !== document.body && content.current?.contains(focused) !== true;
}

/** Focuses the step heading when the caller's step key changes, never on the first render or over a focused field. */
function useFocusOnKeyChange(
  focusKey: Option<string>,
  ref: RefObject<HTMLHeadingElement | null>,
  content: RefObject<HTMLDivElement | null>
) {
  const previous = useRef(focusKey);
  useEffect(() => {
    const prev = previous.current;
    previous.current = focusKey;
    const changed = focusKey.some && (prev.none || prev.val !== focusKey.val);
    if (changed && !fieldHasFocus(content) && !portaledLayerHasFocus(content)) ref.current?.focus();
  }, [focusKey, ref, content]);
}

function visibleStyle({ top, height }: VisibleViewport): CSSProperties {
  return { top, height, bottom: "auto" };
}

/**
 * Both layouts share one element tree, so crossing 900px restyles the step body instead of
 * remounting it, and anything held in it (a search, a half-typed value) survives.
 */
function StepDialogContent({
  desktop,
  mobileFooter = MobileFooterLayout.Next,
  closeLast = false,
  focusKey: rawFocusKey,
  titleClamp = false,
  titleMark,
  swappedIn = false,
  sheetSummary,
  ...props
}: StepDialogProps & { desktop: boolean }) {
  const focusKey = useMemo(() => (rawFocusKey === undefined ? None : Some(rawFocusKey)), [rawFocusKey]);
  const phoneTitleMark = !desktop && titleMark !== undefined ? Some(titleMark) : None;
  const single = props.variant === StepDialogVariant.Single;
  const contentRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const aboveKeyboard = useAboveKeyboard(desktop, contentRef);
  useFocusOnKeyChange(focusKey, headingRef, contentRef);
  const returnFocus = useReturnFocus();
  const roomy = unwrapOr(useMediaQuery(ROOMY_QUERY), false);
  const sheet = roomy && aboveKeyboard === undefined ? "pinnedSheet" : "scrollingSheet";
  const layout: StepLayout = desktop ? "desktop" : sheetSummary ? sheet : "fullScreen";
  const { scrollerRef, bodyRef, onScrollerScroll, onBodyScroll } = useKeepScrollPlace(layout);
  // A sheet has its summary, so what confirming will do waits for the last step.
  const showsRailFooter = props.railFooter && props.onNext.none;
  return (
    <DialogPrimitive.Content
      ref={contentRef}
      style={aboveKeyboard}
      tabIndex={-1}
      onOpenAutoFocus={returnFocus.onOpenAutoFocus}
      onCloseAutoFocus={props.onCloseAutoFocus ?? returnFocus.onCloseAutoFocus}
      onInteractOutside={keepOpenForToasts}
      aria-describedby={undefined}
      onKeyDown={single ? undefined : confirmOnEnter(props.lead)}
      className={cn(contentClass(layout, props.height), swappedIn && NO_ENTRANCE)}
    >
      {desktop ? (
        <Rail
          title={props.title}
          railHeader={props.railHeader}
          rail={single ? flatRail([]) : props.rail}
          railFooter={props.railFooter}
        />
      ) : (
        <>
          {isSheet(layout) && (
            <div aria-hidden className="shrink-0 bg-card pt-2.5">
              <div className="mx-auto h-1 w-10 rounded-full bg-border" />
            </div>
          )}
          <MobileTopBar title={props.title} position={props.position} single={single} />
        </>
      )}
      {/* One element whatever scrolls, so a focused part of the summary keeps its focus. */}
      <div ref={scrollerRef} onScroll={onScrollerScroll} className={scrollerClass(layout)}>
        {isSheet(layout) && sheetSummary && (
          <div className="shrink-0 border-b border-hairline bg-card px-4 py-2">
            <StepSummary header={props.railHeader} lines={sheetSummary} />
          </div>
        )}
        <div ref={bodyRef} onScroll={onBodyScroll} className={bodyClass(layout)}>
          {desktop && !closeLast && <CloseButton size="icon-sm" className="absolute right-4 top-4" />}
          {layout === "fullScreen" && props.railHeader && <div className="mb-6">{props.railHeader}</div>}
          <StepHeading
            desktop={desktop}
            stepTitle={props.stepTitle}
            stepSubline={props.stepSubline}
            sublineAdornment={props.sublineAdornment}
            focusable={focusKey.some}
            clamp={titleClamp}
            mark={phoneTitleMark}
            headingRef={headingRef}
          />
          <div className={childrenClass(layout)}>{props.children}</div>
          {desktop
            ? !single && (
                <PaneFooter lead={props.lead} position={props.position} onPrev={props.onPrev} onNext={props.onNext} />
              )
            : layout === "fullScreen" && props.railFooter && <div className="mt-8">{props.railFooter}</div>}
          {desktop && closeLast && <CloseButton size="icon-sm" className="absolute right-4 top-4" />}
        </div>
        {isSheet(layout) && showsRailFooter && (
          <div className={cn("shrink-0 border-t border-hairline bg-card px-4 py-3", layout === "scrollingSheet" && "-mb-6 mt-6")}>
            {props.railFooter}
          </div>
        )}
      </div>
      {!desktop && !single && (
        <MobileStepFooter layout={mobileFooter} lead={props.lead} onPrev={props.onPrev} onNext={props.onNext} />
      )}
    </DialogPrimitive.Content>
  );
}

// ─── Shell ───────────────────────────────────────────────────────────

/** The shared stepped modal: a two-pane dialog at ≥900px, a full-screen step view or a sheet below. */
export function StepDialog(props: StepDialogProps) {
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  return (
    <DialogPrimitive.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50 bg-scrim", ANIMATE, props.swappedIn && NO_ENTRANCE)} />
        <StepDialogContent desktop={desktop} {...props} />
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
