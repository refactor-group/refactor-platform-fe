import { type ReactNode, type RefObject, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, House, Plus } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import type { Id } from "@/types/general";
import { type Option, None } from "@/types/option";
import { sessionRequestCardId } from "./session-request-card-button";
import { WeekFilter, type WeekFilterProps } from "./week-filter";

export interface WeekNavigation {
  canGoEarlier: boolean;
  isCurrentWeek: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onThisWeek: () => void;
}

export interface WeekHeaderFocus {
  heading: RefObject<HTMLHeadingElement | null>;
  requestButton: RefObject<HTMLButtonElement | null>;
  /** Focuses Request session, or the heading when that can't take it. */
  focus: () => void;
  focusHeading: () => void;
  /** Focuses a session request's card, or the heading when it isn't on screen. */
  focusRequest: (requestId: Id) => void;
}

function createHeaderFocus(): WeekHeaderFocus {
  const heading: WeekHeaderFocus["heading"] = { current: null };
  const requestButton: WeekHeaderFocus["requestButton"] = { current: null };
  const focusHeading = () => heading.current?.focus();
  return {
    heading,
    requestButton,
    focus: () => {
      const button = requestButton.current;
      if (button && !button.disabled) button.focus();
      else focusHeading();
    },
    focusHeading,
    focusRequest: (requestId) => {
      const card = document.getElementById(sessionRequestCardId(requestId));
      if (card) card.focus();
      else focusHeading();
    },
  };
}

/** Where focus goes when something in the week goes away. It's stable. */
export const useWeekHeaderFocus = (): WeekHeaderFocus => useState(createHeaderFocus)[0];

export interface WeekPanelHeaderProps {
  headerFocus: WeekHeaderFocus;
  titleId: string;
  title: string;
  range: string;
  subline: Option<string>;
  navigation: WeekNavigation;
  filter: Option<WeekFilterProps>;
  onSchedule: Option<() => void>;
  onRequest: Option<() => void>;
  /** The server can't be reached, so Schedule session and Request session stay visible but disabled. */
  readOnly: boolean;
  /** Renders nothing while the zones match; it places itself with {@link ZONE_CHIP_PLACEMENT}. */
  zoneChip: ReactNode;
}

/** Its own line under the title below lg; after the range, centered on it, at lg and up. */
export const ZONE_CHIP_PLACEMENT = "self-start lg:self-center";

export function WeekPanelHeader({
  headerFocus: { heading, requestButton },
  titleId,
  title,
  range,
  subline,
  navigation,
  filter,
  onSchedule,
  onRequest,
  readOnly,
  zoneChip,
}: WeekPanelHeaderProps) {
  const gap = onRequest.some && onSchedule.some ? SIX_BUTTONS_GAP : "gap-2";
  const chip = filter.some && filter.val.selected.some ? filter.val.selected : None;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div>
        <div className="flex flex-col gap-x-3 lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-y-3">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="text-section font-normal outline-none">
            {title}
          </h2>
          <span className="text-card-title tabular-nums text-ink-2">{range}</span>
          {zoneChip}
        </div>
        {/* Below lg the row keeps its height while loading, so the arrows hold still. */}
        <div className={cn("mt-1 flex flex-wrap items-center gap-2", subline.none && chip.none && "lg:hidden")}>
          {subline.some ? (
            <p className="text-sm tabular-nums text-muted-foreground">{subline.val}</p>
          ) : (
            <p aria-hidden className="invisible text-sm lg:hidden">
              &nbsp;
            </p>
          )}
          {filter.some && chip.some && <FilterChip label={chip.val.fullName} onClear={filter.val.onClear} />}
        </div>
      </div>
      {/* Below lg one row of icons: filter, arrows, then round Request and Schedule at the far right. */}
      <div className={cn("flex w-full flex-wrap items-center lg:w-auto lg:gap-4", gap)}>
        {filter.some && <WeekFilter {...filter.val} />}
        <WeekNavigationControls navigation={navigation} gap={gap} />
        {(onRequest.some || onSchedule.some) && (
          <div className={cn("ml-auto flex items-center lg:ml-0", gap)}>
            {onRequest.some && (
              <HeaderAction
                buttonRef={requestButton}
                label="Request session"
                main={onSchedule.none}
                disabled={readOnly}
                onClick={onRequest.val}
              />
            )}
            {onSchedule.some && (
              <HeaderAction label="Schedule session" main disabled={readOnly} onClick={onSchedule.val} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface HeaderActionProps {
  buttonRef?: RefObject<HTMLButtonElement | null>;
  label: string;
  /** The panel's one brand button. */
  main: boolean;
  disabled: boolean;
  onClick: () => void;
}

function HeaderAction({ buttonRef, label, main, disabled, onClick }: HeaderActionProps) {
  const Icon = main ? Plus : CalendarClock;
  return (
    <Button
      ref={buttonRef}
      size="sm"
      variant={main ? "default" : "secondary"}
      className={cn("w-9 px-0 text-[13px] lg:w-auto lg:px-4", main && "bg-brand hover:bg-brand/90")}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon aria-hidden />
      <span className="sr-only lg:not-sr-only">{label}</span>
    </Button>
  );
}

const ARROW_CLASS = "[&_svg]:size-[15px]";

// Filter, arrows, home, Request and Schedule fit with the usual gap from 378px up.
const SIX_BUTTONS_GAP = "gap-1 min-[378px]:gap-2";

function WeekNavigationControls({ navigation, gap }: { navigation: WeekNavigation; gap: string }) {
  return (
    <div className={cn("flex items-center", gap)}>
      <Button
        variant="secondary"
        size="icon-sm"
        className={ARROW_CLASS}
        aria-label="Previous week"
        disabled={!navigation.canGoEarlier}
        onClick={navigation.onPrevious}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button
        variant="secondary"
        size="sm"
        className="hidden text-[13px] disabled:text-faint disabled:opacity-100 lg:inline-flex"
        disabled={navigation.isCurrentWeek}
        onClick={navigation.onThisWeek}
      >
        This week
      </Button>
      <Button
        variant="secondary"
        size="icon-sm"
        className={cn(ARROW_CLASS, "disabled:text-faint disabled:opacity-100 lg:hidden")}
        aria-label="Back to current week"
        disabled={navigation.isCurrentWeek}
        onClick={navigation.onThisWeek}
      >
        <House aria-hidden />
      </Button>
      <Button
        variant="secondary"
        size="icon-sm"
        className={ARROW_CLASS}
        aria-label="Next week"
        onClick={navigation.onNext}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}
