import type { InviteStatus, Role } from "@/types/user";
import { None, Some, type Option } from "@/types/option";
import { isAdminMembership, LinkKind, RoleFilter } from "./people";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "Ehab", "Ehab +2". */
function firstPlusRest(names: string[]): string {
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];
}

const coachedBy = (coachFirstNames: string[]) =>
  coachFirstNames.length > 0 ? `Coached by ${firstPlusRest(coachFirstNames)}` : "";

/** "Coaches 3 people · 1 colleague"; with neither, who coaches them. */
export function relationshipSummary(coachees: number, colleagues: number, coachFirstNames: string[]): string {
  const parts = [
    ...(coachees > 0 ? [`Coaches ${plural(coachees, "person", "people")}`] : []),
    ...(colleagues > 0 ? [plural(colleagues, "colleague", "colleagues")] : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : coachedBy(coachFirstNames);
}

/** "Coaches 3", else "2 colleagues", else who coaches them. */
export function relationshipShort(coachees: number, colleagues: number, coachFirstNames: string[]): string {
  if (coachees > 0) return `Coaches ${coachees}`;
  if (colleagues > 0) return plural(colleagues, "colleague", "colleagues");
  return coachedBy(coachFirstNames);
}

export function coachedByCell(coachFullNames: string[]): string {
  if (coachFullNames.length === 0) return "No coach";
  const shown = coachFullNames.slice(0, 2).join(", ");
  return coachFullNames.length > 2 ? `${shown} +${coachFullNames.length - 2}` : shown;
}

export function personPhoneLead(isAdmin: boolean, coachFirstNames: string[]): string {
  if (isAdmin) return "Admin";
  return coachFirstNames.length > 0 ? coachedBy(coachFirstNames) : "No coach";
}

export const roleLabel = (membership: Option<Role>): string => (isAdminMembership(membership) ? "Admin" : "Member");

export function linkLabel(link: LinkKind): string {
  switch (link) {
    case LinkKind.Coaching:
      return "Coaching";
    case LinkKind.Colleague:
      return "Colleague";
    default: {
      const _exhaustive: never = link;
      throw new Error(`Unhandled link kind: ${_exhaustive}`);
    }
  }
}

export function invitePillLabel(invite: InviteStatus, phone: boolean): Option<string> {
  switch (invite) {
    case "pending":
      return Some("Invited");
    case "expired":
      return Some(phone ? "Expired" : "Invitation expired");
    case "active":
      return None;
    default: {
      const _exhaustive: never = invite;
      throw new Error(`Unhandled invite status: ${_exhaustive}`);
    }
  }
}

export interface CountLineInput {
  organization: string;
  total: number;
  invited: number;
  /** How many people match a search or filter. */
  matches: Option<number>;
}

export function countLine({ organization, total, invited, matches }: CountLineInput): string {
  const people = `${matches.some ? `${matches.val} of ` : ""}${plural(total, "person", "people")}`;
  return [organization, people, ...(invited > 0 ? [`${invited} invited`] : [])].join(" · ");
}

export interface NoMatchCopy {
  title: string;
  hint: string;
  clearLabel: string;
}

function roleNoun(role: RoleFilter): Option<string> {
  switch (role) {
    case RoleFilter.All:
      return None;
    case RoleFilter.Admins:
      return Some("admins");
    case RoleFilter.Members:
      return Some("members");
    default: {
      const _exhaustive: never = role;
      throw new Error(`Unhandled role filter: ${_exhaustive}`);
    }
  }
}

export function noMatchCopy(query: string, role: RoleFilter): NoMatchCopy {
  const quoted = `“${query.trim()}”`;
  const noun = roleNoun(role);
  if (noun.none) {
    return { title: `No one matches ${quoted}.`, hint: "Check the spelling, or search by email.", clearLabel: "Clear search" };
  }
  if (query.trim() === "") {
    return { title: `No ${noun.val} match.`, hint: "Try another role.", clearLabel: "Clear filter" };
  }
  return {
    title: `No ${noun.val} match ${quoted}.`,
    hint: "Check the spelling, or try another role.",
    clearLabel: "Clear search and filter",
  };
}
