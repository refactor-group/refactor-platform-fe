import { nameCollator } from "@/types/user";
import { None, Some, type Option } from "@/types/option";

/** Items `start` up to, not including, `end`. */
export interface NamePage {
  start: number;
  end: number;
  label: string;
}

export type PageSlot = { kind: "page"; index: number } | { kind: "gap" };

interface Run {
  key: string;
  start: number;
  end: number;
}

const OTHER = "#";
const MAX_SLOTS = 7;

const fold = (key: string): string =>
  key.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();

function letterOf(key: string): string {
  const first = fold(key).charAt(0);
  return first >= "A" && first <= "Z" ? first : OTHER;
}

const secondLetterOf = (key: string): string => fold(key).charAt(1).toLowerCase();

const countOf = (run: Run) => run.end - run.start;

function runsOf(keys: readonly string[], bucket: (key: string) => string, from = 0, to = keys.length): Run[] {
  const runs: Run[] = [];
  for (let i = from; i < to; i++) {
    const key = bucket(keys[i]);
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.end = i + 1;
    else runs.push({ key, start: i, end: i + 1 });
  }
  return runs;
}

const inOrder = (keys: readonly string[]) =>
  keys.every((key, i) => i === 0 || nameCollator.compare(keys[i - 1], key) <= 0);

// A bucket split across the list means its letter isn't where the collator put it.
const contiguous = (runs: Run[]) => new Set(runs.map((r) => r.key)).size === runs.length;

const label = (first: string, last: string) => (first === last ? first : `${first}–${last}`);

/** Greedily packs consecutive runs into pages of at most `size` items. */
function pack(runs: Run[], size: number, prefix = ""): NamePage[] {
  const pages: NamePage[] = [];
  let open: Run[] = [];
  const flush = () => {
    if (open.length === 0) return;
    const [first, last] = [open[0], open[open.length - 1]];
    pages.push({ start: first.start, end: last.end, label: label(prefix + first.key, prefix + last.key) });
    open = [];
  };
  for (const run of runs) {
    if (open.length > 0 && run.end - open[0].start > size) flush();
    open.push(run);
  }
  flush();
  return pages;
}

function numbered(count: number, size: number): NamePage[] {
  return Array.from({ length: Math.ceil(count / size) }, (_, i) => ({
    start: i * size,
    end: Math.min((i + 1) * size, count),
    label: String(i + 1),
  }));
}

/** Splits a letter too large for one page at its second letters, or None when one of those is too large too. */
function splitLetter(keys: readonly string[], letter: Run, size: number): Option<NamePage[]> {
  const runs = runsOf(keys, secondLetterOf, letter.start, letter.end);
  if (!contiguous(runs) || runs.some((r) => countOf(r) > size)) return None;
  return Some(pack(runs, size, letter.key));
}

/**
 * Pages of at most `size` items, labeled by the letters they cover ("A–C", "Sa–Sm").
 * Falls back to page numbers when `items` are out of name order or can't split by letter.
 */
export function namePages<T>(items: readonly T[], keyOf: (item: T) => string, size = 50): NamePage[] {
  const keys = items.map(keyOf);
  const letters = runsOf(keys, letterOf);
  if (!inOrder(keys) || !contiguous(letters)) return numbered(keys.length, size);

  const pages: NamePage[] = [];
  let whole: Run[] = [];
  const flushWhole = () => {
    pages.push(...pack(whole, size));
    whole = [];
  };
  for (const letter of letters) {
    if (countOf(letter) <= size) {
      whole.push(letter);
      continue;
    }
    flushWhole();
    const split = splitLetter(keys, letter, size);
    if (split.none) return numbered(keys.length, size);
    pages.push(...split.val);
  }
  flushWhole();
  return pages;
}

/** Up to seven slots: every page, or the ends plus the pages around `current` with gaps between. */
export function pageWindow(current: number, total: number): PageSlot[] {
  const page = (index: number): PageSlot => ({ kind: "page", index });
  const gap: PageSlot = { kind: "gap" };
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => page(from + i));
  const last = total - 1;

  if (total <= MAX_SLOTS) return range(0, last);
  if (current <= 3) return [...range(0, 4), gap, page(last)];
  if (current >= total - 4) return [page(0), gap, ...range(last - 4, last)];
  return [page(0), gap, ...range(current - 1, current + 1), gap, page(last)];
}
