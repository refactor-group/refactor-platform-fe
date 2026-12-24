import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WhenStep } from "@/components/ui/new-session/when-step";
import type { WhenModel } from "@/lib/new-session-dialog-model";
import { None, Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";
import { TODAY, at } from "./fixtures";

vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => mockTimezoneDisplay() }));

const MODEL: WhenModel = {
  month: TODAY.startOf("month"),
  today: TODAY,
  day: Some(at("2026-08-18T00:00")),
  busy: [],
  dayBusy: [],
  clash: None,
  suggestions: [],
  time: Some("15:15"),
  theirTime: None,
  personLine: None,
  minutes: 60,
  tooltips: false,
  onSelectDay: vi.fn(),
  onMonthChange: vi.fn(),
  onTimeChange: vi.fn(),
  onMinutesChange: vi.fn(),
};

describe("WhenStep: the other person's time", () => {
  it("shows it under the time", () => {
    render(<WhenStep {...MODEL} theirTime={Some("9:15 PM for Caleb")} />);
    expect(screen.getByText("9:15 PM for Caleb")).toBeVisible();
  });

  it("shows nothing when their clock reads the same", () => {
    render(<WhenStep {...MODEL} />);
    expect(screen.queryByText(/ for /)).not.toBeInTheDocument();
  });
});
