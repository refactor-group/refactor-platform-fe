import { describe, expect, it } from "vitest";
import { entriesInOrder, memberEntries } from "@/lib/members-list/people";
import { compareByFullName, Role, sortUsersAlphabetically } from "@/types/user";
import { None, Some } from "@/types/option";
import { ORG, coaching, colleagues, drawing, person } from "./fixtures";

describe("memberEntries", () => {
  it("normalizes each user once", () => {
    const { jim, priya, users, relationships } = drawing();
    const entries = memberEntries(users, relationships, ORG, jim.id);

    const self = entries.get(jim.id)!;
    expect(self.fullName).toBe("Jim Hodapp");
    expect(self.firstName).toBe("Jim");
    expect(self.email).toBe("jim@refactorcoach.com");
    expect(self.membership).toEqual(Some(Role.Admin));
    expect(self.invite).toBe("active");
    expect(self.isSelf).toBe(true);
    expect(self.user).toBe(jim);

    const invited = entries.get(priya.id)!;
    expect(invited.invite).toBe("pending");
    expect(invited.isSelf).toBe(false);
    expect(invited.membership).toEqual(Some(Role.User));
  });

  it("has no membership for a role held only in another organization", () => {
    const outsider = person("x", "Xena", "Vale");
    outsider.roles = outsider.roles.map((role) => ({ ...role, organization_id: "org-2" }));
    const entries = memberEntries([outsider], [], ORG, "someone-else");
    expect(entries.get("x")!.membership).toEqual(None);
  });

  it("lists coaches, coachees and colleagues by name", () => {
    const { jim, mark, sarah, ehab, priya, users, relationships } = drawing();
    const entries = memberEntries(users, relationships, ORG, jim.id);

    expect(entries.get(sarah.id)!.coaches).toEqual(["jim", "mark", "nina", "omar"]);
    expect(entries.get(jim.id)!.coachees).toEqual([ehab.id, priya.id, sarah.id]);
    expect(entries.get(jim.id)!.colleagues).toEqual([mark.id]);
    expect(entries.get(mark.id)!.colleagues).toEqual([jim.id]);
    expect(entries.get(jim.id)!.coaches).toEqual([]);
  });

  it("keeps each person's own relationships for the dialogs", () => {
    const { jim, caleb, users, relationships } = drawing();
    const entries = memberEntries(users, relationships, ORG, jim.id);
    const own = entries.get(caleb.id)!.relationships;
    expect(own).toHaveLength(1);
    expect(own[0].coachee_id).toBe(caleb.id);
  });

  it("drops relationships with someone who is not in the list", () => {
    const a = person("a", "Ana", "Lind");
    const b = person("b", "Ben", "Cole");
    const ghost = person("ghost", "Gus", "Hart");
    const entries = memberEntries([a, b], [coaching(ghost, a), colleagues(a, b)], ORG, "nobody");

    expect(entries.get("a")!.coaches).toEqual([]);
    expect(entries.get("a")!.colleagues).toEqual(["b"]);
    expect(entries.has("ghost")).toBe(false);
  });
});

describe("entriesInOrder", () => {
  it("puts the signed-in person first, then everyone by name", () => {
    const { users, relationships } = drawing();
    const entries = memberEntries(users, relationships, ORG, "sarah");
    expect(entriesInOrder(entries).map((e) => e.firstName)).toEqual([
      "Sarah",
      "Caleb",
      "Ehab",
      "Jim",
      "Mark",
      "Nina",
      "Omar",
      "Priya",
      "Tess",
    ]);
  });
});

describe("compareByFullName", () => {
  it("ignores case and accents", () => {
    const names = [
      person("1", "erin", "Shaw"),
      person("2", "Émile", "Zola"),
      person("3", "Elena", "Vasquez"),
    ];
    expect([...names].sort(compareByFullName).map((u) => u.first_name)).toEqual(["Elena", "Émile", "erin"]);
  });

  it("is the comparator sortUsersAlphabetically uses, with the current user still first", () => {
    const names = [person("1", "Émile", "Zola"), person("2", "Elena", "Vasquez"), person("3", "Zed", "Ames")];
    expect(sortUsersAlphabetically(names, "3").map((u) => u.first_name)).toEqual(["Zed", "Elena", "Émile"]);
  });
});
