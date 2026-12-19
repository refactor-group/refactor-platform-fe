import { MembersView } from "@/lib/members-list/view";

export enum MemberColumn {
  Person = "person",
  Role = "role",
  LastActive = "last-active",
  LastLogin = "last-login",
  Relationship = "relationship",
  CoachedBy = "coached-by",
  Actions = "actions",
}

interface MemberColumnSpec {
  label: string;
  /** Where the column shows; a hidden cell takes no grid track. */
  visibility: string;
}

const COLUMN_SPECS: Record<MemberColumn, MemberColumnSpec> = {
  [MemberColumn.Person]: { label: "Person", visibility: "flex" },
  [MemberColumn.Role]: { label: "Role", visibility: "hidden md:flex" },
  [MemberColumn.LastActive]: { label: "Last active", visibility: "hidden md:flex" },
  [MemberColumn.LastLogin]: { label: "Last login", visibility: "hidden lg:flex" },
  [MemberColumn.Relationship]: { label: "Relationship", visibility: "hidden md:flex" },
  [MemberColumn.CoachedBy]: { label: "Coached by", visibility: "hidden md:flex" },
  [MemberColumn.Actions]: { label: "", visibility: "flex" },
};

export const columnLabel = (column: MemberColumn): string => COLUMN_SPECS[column].label;
export const columnVisibility = (column: MemberColumn): string => COLUMN_SPECS[column].visibility;

export interface MemberColumnSet {
  columns: readonly MemberColumn[];
  /** One grid template per breakpoint, shared by the column header and every row; Person outweighs the last column. */
  grid: string;
}

export const MEMBER_COLUMNS: Record<MembersView, MemberColumnSet> = {
  [MembersView.AllPeople]: {
    columns: [
      MemberColumn.Person,
      MemberColumn.Role,
      MemberColumn.LastActive,
      MemberColumn.LastLogin,
      MemberColumn.CoachedBy,
      MemberColumn.Actions,
    ],
    grid: "grid-cols-[minmax(0,1fr)_44px] md:grid-cols-[minmax(0,1.6fr)_110px_150px_minmax(0,1fr)_44px] lg:grid-cols-[minmax(0,1.6fr)_110px_150px_130px_minmax(0,1fr)_44px]",
  },
  [MembersView.Relationship]: {
    columns: [
      MemberColumn.Person,
      MemberColumn.Role,
      MemberColumn.LastActive,
      MemberColumn.Relationship,
      MemberColumn.Actions,
    ],
    grid: "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.6fr)_110px_150px_minmax(0,1fr)_86px]",
  },
};

/** Column gap and side padding, shared by the column header and every row. */
export const MEMBER_GRID_SPACING = "gap-x-3.5 px-3";
