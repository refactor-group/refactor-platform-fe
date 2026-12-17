import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it, expect } from "vitest";

const SRC = join(process.cwd(), "src");
const DUE_DAY_HOME = "src/lib/actions-due.ts";
const RE_ZONED_DUE = /(due_by|dueBy)[\w.?!()]*\.setZone\(/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("due days are zoned in one place", () => {
  it(`re-zones a due date only in ${DUE_DAY_HOME}`, () => {
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(100);

    const offenders = files
      .map((path) => ({ path, name: relative(process.cwd(), path).split("\\").join("/") }))
      .filter(({ name }) => name !== DUE_DAY_HOME)
      .flatMap(({ path, name }) =>
        readFileSync(path, "utf8")
          .split("\n")
          .flatMap((line, i) => (RE_ZONED_DUE.test(line) ? [`${name}:${i + 1}: ${line.trim()}`] : []))
      );

    expect(offenders).toEqual([]);
  });
});
