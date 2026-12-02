"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/components/lib/utils";

export interface SplitButtonOption {
  label: string;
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
        <DropdownMenuContent align="end">
          {options.map((option) => (
            <DropdownMenuItem key={option.label} onSelect={option.onSelect}>
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
