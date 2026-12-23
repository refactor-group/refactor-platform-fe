import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { type EmptyDayOffer, EmptyDayOfferKind } from "@/lib/week-grid/empty-day-offer";
import type { Option } from "@/types/option";

export interface EmptyDayProps {
  day: DateTime;
  isToday: boolean;
  offer: Option<EmptyDayOffer>;
}

const EMPTY_DAY_CLASS = "grid h-32 w-full place-items-center rounded-xl border border-dashed border-border";
const STACKED = "[grid-area:1/1] transition-opacity duration-150";

const OFFER_COPY: Record<EmptyDayOfferKind, { label: string; name: string }> = {
  [EmptyDayOfferKind.Schedule]: { label: "Schedule", name: "Schedule" },
  [EmptyDayOfferKind.Request]: { label: "Request", name: "Request a session" },
};

/** A day whose sessions aren't known yet, or didn't load: neither empty nor schedulable. */
export function UnloadedDay() {
  return <div className={EMPTY_DAY_CLASS} />;
}

export function EmptyDay({ day, isToday, offer }: EmptyDayProps) {
  if (offer.none) return <div className={EMPTY_DAY_CLASS}>{isToday && <NoSessionsToday />}</div>;
  return (
    <OfferButton
      day={day}
      offer={offer.val}
      className={cn(
        EMPTY_DAY_CLASS,
        "hover:border-brand-border hover:bg-brand-tint focus-visible:border-brand-border focus-visible:bg-brand-tint"
      )}
      labelClassName={cn(STACKED, "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}
    >
      {isToday && <NoSessionsToday className="group-hover:opacity-0 group-focus-visible:opacity-0" />}
    </OfferButton>
  );
}

function NoSessionsToday({ className }: { className?: string }) {
  return <span className={cn(STACKED, "text-xs text-muted-foreground", className)}>No sessions today</span>;
}

interface OfferButtonProps {
  day: DateTime;
  offer: EmptyDayOffer;
  className?: string;
  labelClassName?: string;
  children?: ReactNode;
}

function OfferButton({ day, offer: { kind, onPick }, className, labelClassName, children }: OfferButtonProps) {
  return (
    <button
      type="button"
      aria-label={`${OFFER_COPY[kind].name} on ${day.toFormat("cccc, LLLL d")}`}
      onClick={() => onPick(day)}
      className={cn(
        "group flex items-center justify-center outline-none transition-colors duration-150",
        className
      )}
    >
      {children}
      <span className={cn("flex items-center gap-1 text-xs font-medium text-brand", labelClassName)}>
        <Plus className="h-3.5 w-3.5" aria-hidden />
        {OFFER_COPY[kind].label}
      </span>
    </button>
  );
}
