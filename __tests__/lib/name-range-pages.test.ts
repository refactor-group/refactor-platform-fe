import { describe, expect, it } from "vitest";
import { namePages, pageWindow, type PageSlot } from "@/lib/name-range-pages";

/** `count` names starting with `prefix`, already in name order. */
const run = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${String(i).padStart(3, "0")} Person`);

const labels = (names: string[]) => namePages(names, (n) => n).map((p) => p.label);
const sizes = (names: string[]) => namePages(names, (n) => n).map((p) => p.end - p.start);

describe("namePages", () => {
  it("packs whole letters while a page stays within 50", () => {
    const names = [...run("A", 10), ...run("B", 10), ...run("C", 10), ...run("D", 25), ...run("E", 10)];
    expect(labels(names)).toEqual(["A–C", "D–E"]);
    expect(sizes(names)).toEqual([30, 35]);
  });

  it("labels a page of one letter with that letter", () => {
    const names = [...run("A", 30), ...run("B", 30)];
    expect(labels(names)).toEqual(["A", "B"]);
  });

  it("covers every item exactly once, in order", () => {
    const names = [...run("A", 40), ...run("B", 40), ...run("C", 40)];
    const pages = namePages(names, (n) => n);
    expect(pages[0].start).toBe(0);
    pages.slice(1).forEach((page, i) => expect(page.start).toBe(pages[i].end));
    expect(pages[pages.length - 1].end).toBe(names.length);
  });

  it("splits a letter larger than a page at its second letters, apart from other letters", () => {
    const names = [...run("Sa", 20), ...run("Sc", 15), ...run("Sm", 10), ...run("St", 15), ...run("T", 5)];
    expect(labels(names)).toEqual(["Sa–Sm", "St", "T"]);
    expect(sizes(names)).toEqual([45, 15, 5]);
  });

  it("falls back to numbers when one second letter alone overflows a page", () => {
    const names = [...run("Sam", 60), ...run("T", 5)];
    expect(labels(names)).toEqual(["1", "2"]);
    expect(sizes(names)).toEqual([50, 15]);
  });

  it("falls back to numbers when the list is not in name order", () => {
    const names = [...run("B", 30), ...run("A", 30)];
    expect(labels(names)).toEqual(["1", "2"]);
  });

  it("folds accents into their letter and puts other first characters in #", () => {
    const names = ["123 Holdings", "9 Lives", ...run("A", 30), ...run("E", 25), "Émile Zola"];
    expect(labels(names)).toEqual(["#–A", "E"]);
  });

  it("returns one page for a page's worth or fewer", () => {
    expect(namePages(run("A", 50), (n) => n)).toHaveLength(1);
    expect(namePages([], (n: string) => n)).toEqual([]);
  });
});

const slots = (s: PageSlot[]) => s.map((slot) => (slot.kind === "gap" ? "…" : slot.index));

describe("pageWindow", () => {
  it("shows every page up to seven", () => {
    expect(slots(pageWindow(0, 5))).toEqual([0, 1, 2, 3, 4]);
    expect(slots(pageWindow(6, 7))).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("collapses the middle past seven, always in seven slots", () => {
    expect(slots(pageWindow(0, 10))).toEqual([0, 1, 2, 3, 4, "…", 9]);
    expect(slots(pageWindow(3, 10))).toEqual([0, 1, 2, 3, 4, "…", 9]);
    expect(slots(pageWindow(5, 10))).toEqual([0, "…", 4, 5, 6, "…", 9]);
    expect(slots(pageWindow(6, 10))).toEqual([0, "…", 5, 6, 7, 8, 9]);
    expect(slots(pageWindow(9, 10))).toEqual([0, "…", 5, 6, 7, 8, 9]);
  });
});
