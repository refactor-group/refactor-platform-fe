"use client";

import { useState, type ReactNode } from "react";
import { FilterChip } from "@/components/ui/chip";
import { FilterTriggerSize } from "@/components/ui/filter-trigger";
import {
  SearchButtonSize,
  SearchField,
  SearchFieldPlace,
  plainInput,
  plainRoot,
} from "@/components/ui/search/search-field";
import { SegmentedControl, SegmentSize } from "@/components/ui/segmented-control";
import { MembersView } from "@/lib/members-list/view";
import { RoleFilter } from "@/components/ui/members/list/role-filter";
import { RoleFilter as RoleChoice, type RoleCounts } from "@/lib/members-list/filter";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { COLLAPSED, type SearchFieldState } from "@/lib/search-field-state";
import { None, Some, type Option } from "@/types/option";

const VIEW_OPTIONS = [
  { value: MembersView.Relationship, label: "By relationship" },
  { value: MembersView.AllPeople, label: "All people" },
] as const;

/** Below sm: the phone title row. */
const PHONE_QUERY = "(max-width: 639px)";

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
  /** None until the list and the organization's name are known. */
  countLine: Option<string>;
  view: MembersView;
  onViewChange: (view: MembersView) => void;
  role: RoleChoice;
  roleCounts: RoleCounts;
  onRoleChange: (role: RoleChoice) => void;
  query: string;
  onQueryChange: (query: string) => void;
  /** Add member with the given label, for those who may add; with a narrow label it turns icon-only below 380px. */
  addMember: Option<(label: string, narrowLabel: Option<string>) => ReactNode>;
}

interface HeaderLayoutProps extends MembersListHeaderProps {
  field: SearchFieldState;
  onFieldChange: (update: (current: SearchFieldState) => SearchFieldState) => void;
}

/** The controls wait for the width, so a phone never flashes the wide layout. */
export function MembersListHeader(props: MembersListHeaderProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const [field, setField] = useState<SearchFieldState>(COLLAPSED);
  if (phone.none) return <TitleBlock {...props} />;
  const Layout = phone.val ? PhoneHeader : WideHeader;
  return <Layout {...props} field={field} onFieldChange={setField} />;
}

function PhoneHeader(props: HeaderLayoutProps) {
  return (
    <div>
      {/* The open search lays over this row. */}
      <div className="relative flex items-center gap-2">
        <Title />
        <PageSearch {...props} phone />
        <RoleControl {...props} phone />
        {props.addMember.some && props.addMember.val("Add", Some("Add member"))}
      </div>
      <CountRow {...props} />
      <ViewSwitch {...props} phone />
    </div>
  );
}

function WideHeader(props: HeaderLayoutProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <TitleBlock {...props} />
      {/* Below md the open search lays over this row. */}
      <div className="relative flex flex-wrap items-center gap-2">
        <ViewSwitch {...props} phone={false} />
        <div className="flex items-center gap-2 px-1">
          <RoleControl {...props} phone={false} />
          <PageSearch {...props} phone={false} />
        </div>
        {props.addMember.some && props.addMember.val("Add member", None)}
      </div>
    </div>
  );
}

type Sized<T> = T & { phone: boolean };

function ViewSwitch({ view, onViewChange, phone }: Sized<MembersListHeaderProps>) {
  return (
    <SegmentedControl
      label="View"
      options={VIEW_OPTIONS}
      value={view}
      onValueChange={onViewChange}
      size={phone ? SegmentSize.Lg : SegmentSize.Sm}
      fullWidth={phone}
      className={phone ? "mt-4" : ""}
    />
  );
}

function RoleControl({ role, roleCounts, onRoleChange, phone }: Sized<MembersListHeaderProps>) {
  return (
    <RoleFilter
      role={role}
      counts={roleCounts}
      onRoleChange={onRoleChange}
      size={phone ? FilterTriggerSize.Phone : FilterTriggerSize.Default}
    />
  );
}

function Title() {
  return <h1 className="min-w-0 flex-1 whitespace-nowrap text-[26px] font-normal text-foreground sm:text-page-title">Members</h1>;
}

function TitleBlock(props: MembersListHeaderProps) {
  return (
    <div className="min-w-0">
      <Title />
      <CountRow {...props} />
    </div>
  );
}

function CountRow({ countLine, role, onRoleChange }: MembersListHeaderProps) {
  const chip = chipLabel(role);
  return (
    <div className="mt-1 flex min-h-6 flex-wrap items-center gap-2.5">
      <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
        {countLine.some ? countLine.val : ""}
      </span>
      {chip.some && <FilterChip label={chip.val} onClear={() => onRoleChange(RoleChoice.All)} />}
    </div>
  );
}

function PageSearch({ query, onQueryChange, field, onFieldChange, phone }: Sized<HeaderLayoutProps>) {
  return (
    <SearchField
      query={query}
      onQueryChange={onQueryChange}
      state={field}
      onStateChange={onFieldChange}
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
      buttonSize={phone ? SearchButtonSize.Phone : SearchButtonSize.Default}
      className=""
    />
  );
}
