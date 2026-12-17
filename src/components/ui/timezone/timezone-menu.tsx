"use client";

import { type KeyboardEvent, type ReactNode, useId } from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SheetTitle } from "@/components/ui/sheet";
import { useCloseWithoutRefocus } from "@/lib/hooks/use-close-without-refocus";
import type { TimezoneChoice, TimezoneChoiceRow, TimezoneLinkRow, TimezoneMenuModel } from "@/lib/timezone-menu";
import { type Option, None, Some } from "@/types/option";

interface TimezoneMenuProps {
  model: TimezoneMenuModel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (choice: TimezoneChoice) => void;
  desktop: boolean;
  trigger: ReactNode;
}

const ROW = "flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left outline-none transition-colors";
const MENU_ROW = cn(ROW, "focus:bg-well");
const SHEET_ROW = cn(ROW, "min-h-11 hover:bg-well focus-visible:bg-well");
// The tint holds under hover and focus.
const MENU_SELECTED = "data-[state=checked]:bg-brand-tint data-[state=checked]:focus:bg-brand-tint";
const SHEET_SELECTED = "bg-brand-tint hover:bg-brand-tint focus-visible:bg-brand-tint";

function radioStep(key: string): Option<number> {
  if (key === "ArrowDown" || key === "ArrowRight") return Some(1);
  if (key === "ArrowUp" || key === "ArrowLeft") return Some(-1);
  return None;
}

/** Moves focus to the next or previous radio in the group, wrapping, without choosing it. */
function moveRadioFocus(event: KeyboardEvent<HTMLElement>) {
  const step = radioStep(event.key);
  if (step.none) return;
  const radios = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const at = radios.findIndex((radio) => radio === document.activeElement);
  if (at < 0) return;
  event.preventDefault();
  radios[(at + step.val + radios.length) % radios.length].focus();
}

export function TimezoneMenu(props: TimezoneMenuProps) {
  return props.desktop ? <TimezoneDropdown {...props} /> : <TimezoneSheet {...props} />;
}

function TimezoneDropdown({ model, open, onOpenChange, onChoose, trigger }: TimezoneMenuProps) {
  const headingId = useId();
  const { leave, onCloseAutoFocus } = useCloseWithoutRefocus();
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" onCloseAutoFocus={onCloseAutoFocus} className="w-[310px] p-1.5">
        <DropdownMenuLabel id={headingId} className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">
          {model.heading}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={model.selected} aria-labelledby={headingId}>
          {model.choices.map((row) => (
            <DropdownMenuRadioItem
              key={row.choice}
              value={row.choice}
              onSelect={() => onChoose(row.choice)}
              className={cn(MENU_ROW, MENU_SELECTED, "[&>span:first-child]:hidden")}
            >
              <ChoiceRowContent row={row} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator className="-mx-0.5 bg-hairline" />
        <DropdownMenuItem asChild className={MENU_ROW} onSelect={leave}>
          <Link href={model.link.href}>
            <LinkRowContent link={model.link} />
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TimezoneSheet({ model, open, onOpenChange, onChoose, trigger }: TimezoneMenuProps) {
  const headingId = useId();
  const close = () => onOpenChange(false);
  const choose = (choice: TimezoneChoice) => {
    onChoose(choice);
    close();
  };
  const sheetTrigger = Some({ element: trigger, onOpen: () => onOpenChange(true) });
  return (
    <BottomSheet open={open} onClose={close} trigger={sheetTrigger}>
      <SheetTitle className="shrink-0 px-5 pb-1 pt-3 text-base">
        <span id={headingId}>{model.heading}</span>
      </SheetTitle>
      <div className="overflow-y-auto px-2.5 pb-4 pt-1">
        <div role="radiogroup" aria-labelledby={headingId} onKeyDown={moveRadioFocus}>
          {model.choices.map((row) => (
            <button
              key={row.choice}
              type="button"
              role="radio"
              aria-checked={row.selected}
              tabIndex={row.selected ? 0 : -1}
              onClick={() => choose(row.choice)}
              className={cn(SHEET_ROW, row.selected && SHEET_SELECTED)}
            >
              <ChoiceRowContent row={row} />
            </button>
          ))}
        </div>
        <div aria-hidden className="mx-1 my-1 h-px bg-hairline" />
        <Link href={model.link.href} onClick={close} className={SHEET_ROW}>
          <LinkRowContent link={model.link} />
        </Link>
      </div>
    </BottomSheet>
  );
}

function RowText({ title, detail }: { title: string; detail: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[13.5px] font-medium text-foreground">{title}</span>
      <span className="block text-xs tabular-nums text-muted-foreground">{detail}</span>
    </span>
  );
}

function ChoiceRowContent({ row }: { row: TimezoneChoiceRow }) {
  return (
    <>
      <RowText title={row.title} detail={row.detail} />
      {row.selected && <Check aria-hidden className="h-4 w-4 shrink-0 text-brand" />}
    </>
  );
}

function LinkRowContent({ link }: { link: TimezoneLinkRow }) {
  return (
    <>
      <RowText title={link.title} detail={link.detail} />
      <ChevronRight aria-hidden className="h-[13px] w-[13px] shrink-0 text-faint" />
    </>
  );
}
