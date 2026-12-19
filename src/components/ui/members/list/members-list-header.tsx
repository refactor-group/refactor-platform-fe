"use client";

import { useState, type ReactNode } from "react";
import { FilterChip } from "@/components/ui/chip";
import { SearchField, SearchFieldPlace, plainInput, plainRoot } from "@/components/ui/search/search-field";
import { SegmentedControl, SegmentSize } from "@/components/ui/segmented-control";
import { MembersView } from "@/lib/members-list/view";
import { RoleFilter } from "@/components/ui/members/list/role-filter";
import { RoleFilter as RoleChoice, type RoleCounts } from "@/lib/members-list/filter";
import { COLLAPSED, type SearchFieldState } from "@/lib/search-field-state";
import { None, Some, type Option } from "@/types/option";

const VIEW_OPTIONS = [
  { value: MembersView.Relationship, label: "By relationship" },
  { value: MembersView.AllPeople, label: "All people" },
] as const;

const noop = () => {};

function chipLabel(role: RoleChoice): Option<string> {
  switch (role) {
    case RoleChoice.All:
      return None;
    case RoleChoice.Admins:
      return Some("Admins");
    case RoleChoice.Members:
      return Some("Members");
    default: {
      const _exhaustive: never = role;
      throw new Error(`Unhandled role filter: ${_exhaustive}`);
    }
  }
}

interface MembersListHeaderProps {
  /** None until the organization's name is known. */
  countLine: Option<string>;
  view: MembersView;
  onViewChange: (view: MembersView) => void;
  role: RoleChoice;
  roleCounts: RoleCounts;
  onRoleChange: (role: RoleChoice) => void;
  query: string;
  onQueryChange: (query: string) => void;
  /** Add member, for those who may add. */
  addMember: ReactNode;
}

export function MembersListHeader({
  countLine,
  view,
  onViewChange,
  role,
  roleCounts,
  onRoleChange,
  query,
  onQueryChange,
  addMember,
}: MembersListHeaderProps) {
  const [field, setField] = useState<SearchFieldState>(COLLAPSED);
  const chip = chipLabel(role);

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-page-title font-normal text-foreground">Members</h1>
        <div className="mt-1 flex min-h-6 flex-wrap items-center gap-2.5">
          <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
            {countLine.some ? countLine.val : ""}
          </span>
          {chip.some && <FilterChip label={chip.val} onClear={() => onRoleChange(RoleChoice.All)} />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label="View"
          options={VIEW_OPTIONS}
          value={view}
          onValueChange={onViewChange}
          size={SegmentSize.Sm}
          fullWidth={false}
          className=""
        />
        <div className="flex items-center gap-2 px-1">
          <RoleFilter role={role} counts={roleCounts} onRoleChange={onRoleChange} />
          <SearchField
            query={query}
            onQueryChange={onQueryChange}
            state={field}
            onStateChange={setField}
            buttonLabel="Search members"
            tooltip="Search"
            placeholder="Find a person"
            place={SearchFieldPlace.Page}
            renderRoot={plainRoot}
            renderInput={plainInput}
            clearButtonKeyDown={None}
            onInputFocus={noop}
            onBlurOutside={noop}
            queryDot
            className=""
          />
        </div>
        {addMember}
      </div>
    </div>
  );
}
