"use client";

import { Check } from "lucide-react";
import { cn } from "@/components/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterTrigger, type FilterTriggerSize } from "@/components/ui/filter-trigger";
import { RoleFilter as RoleChoice, type RoleCounts } from "@/lib/members-list/filter";

const CHOICES: readonly { role: RoleChoice; label: string; count: (counts: RoleCounts) => number }[] = [
  { role: RoleChoice.All, label: "All roles", count: (c) => c.all },
  { role: RoleChoice.Admins, label: "Admins", count: (c) => c.admins },
  { role: RoleChoice.Members, label: "Members", count: (c) => c.members },
];

const isRoleChoice = (value: string): value is RoleChoice =>
  CHOICES.some((choice) => choice.role === value);

interface RoleFilterProps {
  role: RoleChoice;
  counts: RoleCounts;
  onRoleChange: (role: RoleChoice) => void;
  size: FilterTriggerSize;
}

export function RoleFilter({ role, counts, onRoleChange, size }: RoleFilterProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <FilterTrigger label="Role" active={role !== RoleChoice.All} size={size} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-[220px] p-1.5">
        <DropdownMenuLabel className="px-2.5 pb-1 pt-1.5 text-tiny font-normal text-muted-foreground">
          Role
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={role}
          onValueChange={(value) => isRoleChoice(value) && onRoleChange(value)}
        >
          {CHOICES.map((choice) => (
            <DropdownMenuRadioItem
              key={choice.role}
              value={choice.role}
              className={cn(
                // The radio dot gives way to a trailing check.
                "gap-2 rounded-lg px-2.5 py-2 text-item text-foreground focus:bg-well [&>span:first-child]:hidden",
                "data-[state=checked]:bg-brand-tint data-[state=checked]:focus:bg-brand-tint"
              )}
            >
              <span className="min-w-0 flex-1 truncate">{choice.label}</span>
              <span className="tabular-nums text-muted-foreground">{choice.count(counts)}</span>
              <Check
                aria-hidden
                className={cn("h-4 w-4 shrink-0 text-brand", choice.role !== role && "invisible")}
              />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
