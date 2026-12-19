import { describe, expect, it } from "vitest";
import { pageMembers } from "@/lib/members-list/paging";
import { entriesInOrder, memberEntries } from "@/lib/members-list/people";
import type { User } from "@/types/user";
import { ORG, person } from "./fixtures";

/** Self ("Jim Hodapp") plus 239 others: 50 each under A to D, then 39 under E. */
function organization(): User[] {
  const others = ["A", "B", "C", "D", "E"].flatMap((letter, i) =>
    Array.from({ length: i < 4 ? 50 : 39 }, (_, n) => person(`${letter}${n}`, `${letter}${String(n).padStart(3, "0")}`, "Person"))
  );
  return [person("jim", "Jim", "Hodapp", { admin: true }), ...others];
}

const rows = (selfId: string) => entriesInOrder(memberEntries(organization(), [], ORG, selfId));

describe("pageMembers", () => {
  it("shows everyone in an organization of 100 or fewer", () => {
    const some = rows("jim").slice(0, 80);
    const result = pageMembers(some, 100, 0);
    expect(result.kind).toBe("all");
    expect(result.rows).toHaveLength(80);
  });

  it("shows everyone when a large organization's result is 50 or fewer", () => {
    const some = rows("jim").slice(0, 50);
    expect(pageMembers(some, 240, 0).kind).toBe("all");
  });

  it("shows everyone when only the pinned row takes a large result past 50", () => {
    const some = rows("jim").slice(0, 51);
    const result = pageMembers(some, 240, 0);
    expect(result.kind).toBe("all");
    expect(result.rows).toHaveLength(51);
  });

  it("pins the signed-in person above page one, outside the name ranges", () => {
    const result = pageMembers(rows("jim"), 240, 0);
    if (result.kind !== "paged") throw new Error("expected pages");
    expect(result.labels).toEqual(["A", "B", "C", "D", "E"]);
    expect(result.current).toBe(0);
    expect(result.rows).toHaveLength(51);
    expect(result.rows[0].id).toBe("jim");
    expect(result.rows[1].firstName).toBe("A000");
    expect(result.rangeLabel).toBe("1–51 of 240 people");
  });

  it("offsets later ranges by the pinned row", () => {
    const second = pageMembers(rows("jim"), 240, 1);
    const last = pageMembers(rows("jim"), 240, 4);
    if (second.kind !== "paged" || last.kind !== "paged") throw new Error("expected pages");
    expect(second.rows[0].firstName).toBe("B000");
    expect(second.rows).toHaveLength(50);
    expect(second.rangeLabel).toBe("52–101 of 240 people");
    expect(last.rangeLabel).toBe("202–240 of 240 people");
  });

  it("pins nothing when the signed-in person is not in the result", () => {
    const withoutSelf = rows("jim").slice(1);
    const result = pageMembers(withoutSelf, 240, 0);
    if (result.kind !== "paged") throw new Error("expected pages");
    expect(result.rows[0].firstName).toBe("A000");
    expect(result.rangeLabel).toBe("1–50 of 239 people");
  });

  it("clamps a page past the end to the last page", () => {
    const result = pageMembers(rows("jim"), 240, 99);
    if (result.kind !== "paged") throw new Error("expected pages");
    expect(result.current).toBe(4);
  });
});
