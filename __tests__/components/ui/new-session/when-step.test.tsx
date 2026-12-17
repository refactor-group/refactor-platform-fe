import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WhenStep } from "@/components/ui/new-session/when-step";
import type { WhenModel } from "@/lib/new-session-dialog-model";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { None, Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";
import { TODAY, at } from "./fixtures";

const h = vi.hoisted(() => ({ display: {} as TimezoneDisplayContextValue }));

vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => h.display }));

const MODEL: WhenModel = {
  month: TODAY.startOf("month"),
  today: TODAY,
  day: Some(at("2026-08-18T00:00")),
  busy: [],
  dayBusy: [],
  clash: None,
  suggestions: [at("2026-08-18T09:00")],
  time: Some("09:00"),
  minutes: 60,
  tooltips: false,
  onSelectDay: vi.fn(),
  onMonthChange: vi.fn(),
  onTimeChange: vi.fn(),
  onMinutesChange: vi.fn(),
};

describe("WhenStep: the zone label", () => {
  it("joins the shown zone to the Time line while the override is active", () => {
    h.display = mockTimezoneDisplay({ overrideActive: true, displayZone: "Europe/Lisbon" });
    render(<WhenStep {...MODEL} />);
    expect(screen.getByText("Time")).toContainElement(screen.getByText("Lisbon time"));
  });

  it("shows no label without the override", () => {
    h.display = mockTimezoneDisplay();
    render(<WhenStep {...MODEL} />);
    expect(screen.getByText("Time")).toBeInTheDocument();
    expect(screen.queryByText(/ time$/)).not.toBeInTheDocument();
  });
});
