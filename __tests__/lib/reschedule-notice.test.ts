import { describe, expect, it } from "vitest";
import { noticeChoices, noticeText } from "@/lib/reschedule-notice";

describe("noticeText", () => {
  it.each([
    [1, "1 hour"],
    [24, "24 hours"],
    [36, "36 hours"],
    [48, "2 days"],
    [168, "7 days"],
  ])("reads %i hours as %s", (hours, text) => {
    expect(noticeText(hours)).toBe(text);
  });
});

describe("noticeChoices", () => {
  it("keeps the usual choices when the saved value is one of them", () => {
    expect(noticeChoices(24)).toEqual([0, 1, 2, 4, 8, 12, 24, 48, 72, 168]);
  });

  it("slots in a saved value that isn't", () => {
    expect(noticeChoices(36)).toEqual([0, 1, 2, 4, 8, 12, 24, 36, 48, 72, 168]);
  });
});
