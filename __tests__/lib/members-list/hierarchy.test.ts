import { describe, expect, it } from "vitest";
import { buildHierarchy, LinkKind, type MemberGroup, type MemberNode } from "@/lib/members-list/hierarchy";
import { memberEntries } from "@/lib/members-list/people";
import { None, Some } from "@/types/option";
import { ORG, coaching, colleagues, drawing, person } from "./fixtures";
import type { User } from "@/types/user";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";

function build(users: User[], relationships: CoachingRelationshipWithUserNames[], selfId: string) {
  return buildHierarchy(memberEntries(users, relationships, ORG, selfId), selfId);
}

const ids = (nodes: MemberNode[]) => nodes.map((n) => n.personId);
const group = (groups: MemberGroup[], head: string) => groups.find((g) => g.head === head)!;
const child = (nodes: MemberNode[], id: string) => nodes.find((n) => n.personId === id)!;

function allNodes(nodes: MemberNode[]): MemberNode[] {
  return nodes.flatMap((n) => [n, ...allNodes(n.children)]);
}

describe("buildHierarchy, the drawing", () => {
  const { users, relationships } = drawing();
  const h = build(users, relationships, "jim");

  it("makes top rows of the people nobody coaches, the signed-in person first", () => {
    expect(h.groups.map((g) => g.head)).toEqual(["jim", "mark", "nina", "omar"]);
  });

  it("hangs coachees, then colleagues, each by name, under a top row", () => {
    const jim = group(h.groups, "jim");
    expect(ids(jim.children)).toEqual(["ehab", "priya", "sarah", "mark"]);
    expect(jim.children.map((n) => n.link)).toEqual([
      LinkKind.Coaching,
      LinkKind.Coaching,
      LinkKind.Coaching,
      LinkKind.Colleague,
    ]);
  });

  it("summarizes each top row", () => {
    expect(group(h.groups, "jim").summary).toBe("Coaches 3 people · 1 colleague");
    expect(group(h.groups, "mark").summary).toBe("Coaches 1 person · 1 colleague");
    expect(group(h.groups, "nina").summary).toBe("Coaches 1 person");
  });

  it("nests a coached person's own coachees, noting who coaches them", () => {
    const ehab = child(group(h.groups, "jim").children, "ehab");
    expect(ehab.note).toEqual(None);
    expect(ids(ehab.children)).toEqual(["caleb"]);
    expect(ehab.children[0].link).toBe(LinkKind.Coaching);
    expect(ehab.children[0].note).toEqual(Some("Coached by Ehab"));
  });

  it("names one other coach and counts the rest", () => {
    expect(child(group(h.groups, "jim").children, "sarah").note).toEqual(Some("Also coached by Mark +2"));
    expect(child(group(h.groups, "mark").children, "sarah").note).toEqual(Some("Also coached by Jim +2"));
  });

  it("draws a colleague under both people, as a leaf with no note", () => {
    const markUnderJim = child(group(h.groups, "jim").children, "mark");
    const jimUnderMark = child(group(h.groups, "mark").children, "jim");
    for (const node of [markUnderJim, jimUnderMark]) {
      expect(node.link).toBe(LinkKind.Colleague);
      expect(node.note).toEqual(None);
      expect(node.children).toEqual([]);
    }
  });

  it("puts people with no relationship in their own section", () => {
    expect(h.unpaired).toEqual(["tess"]);
  });

  it("gives every appearance its own key", () => {
    const keys = h.groups.flatMap((g) => allNodes(g.children).map((n) => n.key)).concat(h.groups.map((g) => g.head));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("buildHierarchy, edge cases", () => {
  it("stays linear on a team of colleagues", () => {
    const coach = person("coach", "Ada", "Coach");
    const team = Array.from({ length: 8 }, (_, i) => person(`p${i}`, `P${i}`, "Team"));
    const relationships = [
      ...team.map((p) => coaching(coach, p)),
      ...team.flatMap((a, i) => team.slice(i + 1).map((b) => colleagues(a, b))),
    ];
    const h = build([coach, ...team], relationships, "coach");
    const nodes = allNodes(group(h.groups, "coach").children);
    expect(nodes).toHaveLength(8 + 8 * 7);
    expect(nodes.filter((n) => n.link === LinkKind.Colleague).every((n) => n.children.length === 0)).toBe(true);
  });

  it("lists a nested person's colleagues under them", () => {
    const coach = person("coach", "Ada", "Coach");
    const ehab = person("ehab", "Ehab", "Bandar");
    const priya = person("priya", "Priya", "Raman");
    const h = build([coach, ehab, priya], [coaching(coach, ehab), coaching(coach, priya), colleagues(ehab, priya)], "coach");
    const top = group(h.groups, "coach");
    expect(ids(child(top.children, "ehab").children)).toEqual(["priya"]);
    expect(child(child(top.children, "ehab").children, "priya").link).toBe(LinkKind.Colleague);
    expect(ids(child(top.children, "priya").children)).toEqual(["ehab"]);
  });

  it("never repeats someone on one branch", () => {
    const jim = person("jim", "Jim", "Hodapp");
    const ehab = person("ehab", "Ehab", "Bandar");
    const caleb = person("caleb", "Caleb", "Ortiz");
    const h = build([jim, ehab, caleb], [coaching(jim, ehab), coaching(ehab, caleb), colleagues(caleb, jim)], "jim");
    const top = group(h.groups, "jim");
    const calebNested = child(child(top.children, "ehab").children, "caleb");
    expect(calebNested.children).toEqual([]);
    expect(ids(top.children)).toEqual(["ehab", "caleb"]);
    expect(child(top.children, "caleb").link).toBe(LinkKind.Colleague);
  });

  it("starts a coaching cycle at its first name", () => {
    const alice = person("a", "Alice", "One");
    const bob = person("b", "Bob", "Two");
    const cara = person("c", "Cara", "Three");
    const h = build([cara, bob, alice], [coaching(alice, bob), coaching(bob, cara), coaching(cara, alice)], "nobody");
    expect(h.groups.map((g) => g.head)).toEqual(["a"]);
    const bobNode = child(h.groups[0].children, "b");
    expect(ids(bobNode.children)).toEqual(["c"]);
    expect(bobNode.children[0].children).toEqual([]);
    expect(bobNode.children[0].note).toEqual(Some("Coached by Bob"));
  });

  it("makes a top row of someone whose only coach has left the list", () => {
    const ana = person("a", "Ana", "Lind");
    const ben = person("b", "Ben", "Cole");
    const ghost = person("ghost", "Gus", "Hart");
    const h = build([ana, ben], [coaching(ghost, ana), colleagues(ana, ben)], "nobody");
    expect(h.groups.map((g) => g.head)).toEqual(["a", "b"]);
  });

  it("puts a coached signed-in person first, summarized by their coach, and under that coach too", () => {
    const jim = person("jim", "Jim", "Hodapp");
    const ehab = person("ehab", "Ehab", "Bandar");
    const h = build([jim, ehab], [coaching(ehab, jim)], "jim");
    expect(h.groups.map((g) => g.head)).toEqual(["jim", "ehab"]);
    expect(group(h.groups, "jim").summary).toBe("Coached by Ehab");
    expect(group(h.groups, "jim").children).toEqual([]);
    const jimUnderEhab = child(group(h.groups, "ehab").children, "jim");
    expect(jimUnderEhab.link).toBe(LinkKind.Coaching);
    expect(jimUnderEhab.children).toEqual([]);
  });

  it("shows a top-row person under their own coach as a leaf, not their whole team again", () => {
    const jim = person("jim", "Jim", "Hodapp");
    const ehab = person("ehab", "Ehab", "Bandar");
    const caleb = person("caleb", "Caleb", "Ortiz");
    const h = build([jim, ehab, caleb], [coaching(ehab, jim), coaching(jim, caleb)], "jim");
    expect(h.groups.map((g) => g.head)).toEqual(["jim", "ehab"]);
    expect(ids(group(h.groups, "jim").children)).toEqual(["caleb"]);
    expect(child(group(h.groups, "ehab").children, "jim").children).toEqual([]);
  });

  it("leads the unpaired section with a signed-in person who has no relationship", () => {
    const zed = person("zed", "Zed", "Ames");
    const amy = person("amy", "Amy", "Bell");
    const h = build([amy, zed], [], "zed");
    expect(h.groups).toEqual([]);
    expect(h.unpaired).toEqual(["zed", "amy"]);
  });

  it("prefers naming another coach over the nesting note", () => {
    const jim = person("jim", "Jim", "Hodapp");
    const ehab = person("ehab", "Ehab", "Bandar");
    const caleb = person("caleb", "Caleb", "Ortiz");
    const omar = person("omar", "Omar", "Haddad");
    const h = build(
      [jim, ehab, caleb, omar],
      [coaching(jim, ehab), coaching(ehab, caleb), coaching(omar, caleb)],
      "jim"
    );
    const calebNested = child(child(group(h.groups, "jim").children, "ehab").children, "caleb");
    expect(calebNested.note).toEqual(Some("Also coached by Omar"));
  });
});
