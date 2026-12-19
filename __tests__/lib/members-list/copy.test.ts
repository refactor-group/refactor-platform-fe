import { describe, expect, it } from "vitest";
import {
  coachedByCell,
  countLine,
  invitePillLabel,
  linkLabel,
  noMatchCopy,
  personPhoneLead,
  relationshipShort,
  relationshipSummary,
  roleLabel,
} from "@/lib/members-list/copy";
import { RoleFilter } from "@/lib/members-list/filter";
import { LinkKind } from "@/lib/members-list/hierarchy";
import { None, Some } from "@/types/option";
import { Role } from "@/types/user";

describe("relationshipSummary", () => {
  it.each([
    [3, 1, [], "Coaches 3 people · 1 colleague"],
    [1, 0, [], "Coaches 1 person"],
    [1, 2, [], "Coaches 1 person · 2 colleagues"],
    [0, 1, [], "1 colleague"],
    [0, 2, [], "2 colleagues"],
    [0, 0, ["Ehab"], "Coached by Ehab"],
    [0, 0, ["Ehab", "Mark", "Nina"], "Coached by Ehab +2"],
  ])("%i coachees, %i colleagues, coaches %j: %s", (coachees, colleagueCount, coaches, expected) => {
    expect(relationshipSummary(coachees, colleagueCount, coaches)).toBe(expected);
  });
});

describe("relationshipShort", () => {
  it.each([
    [3, 1, [], "Coaches 3"],
    [1, 0, [], "Coaches 1"],
    [0, 2, [], "2 colleagues"],
    [0, 1, [], "1 colleague"],
    [0, 0, ["Ehab"], "Coached by Ehab"],
    [0, 0, ["Ehab", "Mark"], "Coached by Ehab +1"],
  ])("%i coachees, %i colleagues, coaches %j: %s", (coachees, colleagueCount, coaches, expected) => {
    expect(relationshipShort(coachees, colleagueCount, coaches)).toBe(expected);
  });
});

describe("coachedByCell", () => {
  it.each([
    [[], "No coach"],
    [["Jim Hodapp"], "Jim Hodapp"],
    [["Jim Hodapp", "Mark Richardson"], "Jim Hodapp, Mark Richardson"],
    [["Jim Hodapp", "Mark Richardson", "Nina Park", "Omar Haddad"], "Jim Hodapp, Mark Richardson +2"],
  ])("%j: %s", (names, expected) => {
    expect(coachedByCell(names)).toBe(expected);
  });
});

describe("personPhoneLead", () => {
  it("reads Admin for an admin", () => {
    expect(personPhoneLead(true, ["Jim"])).toBe("Admin");
  });
  it("names the first coach and counts the rest", () => {
    expect(personPhoneLead(false, ["Jim"])).toBe("Coached by Jim");
    expect(personPhoneLead(false, ["Jim", "Mark", "Nina", "Omar"])).toBe("Coached by Jim +3");
  });
  it("reads No coach otherwise", () => {
    expect(personPhoneLead(false, [])).toBe("No coach");
  });
});

describe("labels", () => {
  it("reads Admin for admins and super admins, Member otherwise", () => {
    expect(roleLabel(Some(Role.Admin))).toBe("Admin");
    expect(roleLabel(Some(Role.SuperAdmin))).toBe("Admin");
    expect(roleLabel(Some(Role.User))).toBe("Member");
    expect(roleLabel(None)).toBe("Member");
  });

  it("names the link kinds", () => {
    expect(linkLabel(LinkKind.Coaching)).toBe("Coaching");
    expect(linkLabel(LinkKind.Colleague)).toBe("Colleague");
  });

  it("names invitations, shorter on phones, and nothing once accepted", () => {
    expect(invitePillLabel("pending", false)).toEqual(Some("Invited"));
    expect(invitePillLabel("pending", true)).toEqual(Some("Invited"));
    expect(invitePillLabel("expired", false)).toEqual(Some("Invitation expired"));
    expect(invitePillLabel("expired", true)).toEqual(Some("Expired"));
    expect(invitePillLabel("active", false)).toEqual(None);
  });
});

describe("countLine", () => {
  it("counts people and invitations", () => {
    expect(countLine({ organization: "Refactor Group", total: 7, invited: 2, matches: None })).toBe(
      "Refactor Group · 7 people · 2 invited"
    );
  });
  it("leaves out invitations when there are none", () => {
    expect(countLine({ organization: "Refactor Group", total: 7, invited: 0, matches: None })).toBe(
      "Refactor Group · 7 people"
    );
  });
  it("counts matches out of everyone, keeping the invited count", () => {
    expect(countLine({ organization: "Refactor Group", total: 7, invited: 2, matches: Some(1) })).toBe(
      "Refactor Group · 1 of 7 people · 2 invited"
    );
  });
  it("says person for one", () => {
    expect(countLine({ organization: "Solo", total: 1, invited: 0, matches: None })).toBe("Solo · 1 person");
  });
});

describe("noMatchCopy", () => {
  it("covers a search alone", () => {
    expect(noMatchCopy("  zed ", RoleFilter.All)).toEqual({
      title: "No one matches “zed”.",
      hint: "Check the spelling, or search by email.",
      clearLabel: "Clear search",
    });
  });
  it("covers a filter alone", () => {
    expect(noMatchCopy("", RoleFilter.Admins)).toEqual({
      title: "No admins match.",
      hint: "Try another role.",
      clearLabel: "Clear filter",
    });
    expect(noMatchCopy("", RoleFilter.Members).title).toBe("No members match.");
  });
  it("covers both", () => {
    expect(noMatchCopy("zed", RoleFilter.Admins)).toEqual({
      title: "No admins match “zed”.",
      hint: "Check the spelling, or try another role.",
      clearLabel: "Clear search and filter",
    });
  });
});
