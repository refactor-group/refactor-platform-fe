import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useOverrideZoneLabel } from "@/components/ui/timezone/timezone-label";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { None, Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const h = vi.hoisted(() => ({ display: {} as TimezoneDisplayContextValue }));

vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => h.display }));

describe("useOverrideZoneLabel", () => {
  it.each([
    ["the override is active", { overrideActive: true, displayZone: "Europe/Lisbon" }, Some("Lisbon time")],
    ["the zones differ but the override is off", { differ: true, overrideActive: false }, None],
    ["the zones match", { differ: false, browserZone: Some("America/Chicago") }, None],
  ])("when %s", (_, overrides, expected) => {
    h.display = mockTimezoneDisplay(overrides);
    expect(renderHook(() => useOverrideZoneLabel()).result.current).toEqual(expected);
  });
});
