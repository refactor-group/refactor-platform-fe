"use client";

import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PICKER_CONTENT, PICKER_ROW } from "@/components/ui/card-field";
import { cn } from "@/components/lib/utils";

export interface SplitButtonOption {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface SplitButtonProps {
  children: ReactNode;
  onClick: () => void;
  /** Other ways to do the button's action, listed under the arrow. */
  options: SplitButtonOption[];
  /** Accessible name for the arrow. */
  optionsLabel: string;
  disabled?: boolean;
  /** Classes for both halves, e.g. the size. */
  className?: string;
}

/** A primary button with an arrow that opens other ways to do its action; no options, no arrow. */
export function SplitButton({
  children,
  onClick,
  options,
  optionsLabel,
  disabled = false,
  className,
}: SplitButtonProps) {
  if (options.length === 0) {
    return (
      <Button size="sm" className={className} disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    );
  }
  return (
    <div role="group" className="inline-flex">
      <Button size="sm" className={cn(className, "rounded-r-none")} disabled={disabled} onClick={onClick}>
        {children}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            aria-label={optionsLabel}
            disabled={disabled}
            className={cn(className, "rounded-l-none border-l border-primary-foreground/25 px-2")}
          >
            <ChevronDown className="!h-3 !w-3" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {/* Shaped like the card's other menus (status, assignees). */}
        <DropdownMenuContent align="end" className={PICKER_CONTENT}>
          {options.map(({ label, icon: Icon, onSelect }) => (
            <DropdownMenuItem
              key={label}
              onSelect={onSelect}
              className={cn(PICKER_ROW, "cursor-default focus:bg-accent focus:text-accent-foreground")}
            >
              <Icon className="h-4 w-4 shrink-0 text-ink-2" aria-hidden />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
