import { countOf } from "@/types/general";

/** Offered in Settings, in hours. */
const NOTICE_CHOICES = [0, 1, 2, 4, 8, 12, 24, 48, 72, 168];

/** "4 hours", "24 hours", then whole days: "2 days". */
export function noticeText(hours: number): string {
  return hours > 24 && hours % 24 === 0 ? countOf(hours / 24, "day") : countOf(hours, "hour");
}

/** The choices, with a saved value that isn't one of them slotted in. */
export function noticeChoices(savedHours: number): number[] {
  return [...new Set([...NOTICE_CHOICES, savedHours])].sort((a, b) => a - b);
}
