import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { TimezoneChip } from "@/components/ui/timezone/timezone-chip";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { TimezoneChipSize } from "@/lib/timezone-menu";
import { Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";

const h = vi.hoisted(() => ({
  desktop: true,
  display: {} as TimezoneDisplayContextValue,
}));

vi.mock("@/lib/hooks/use-timezone-display", () => ({
  useTimezoneDisplay: () => h.display,
}));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(h.desktop),
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ userId: "u1" }),
}));

function renderChip(size: TimezoneChipSize, overrides: Partial<TimezoneDisplayContextValue> = {}) {
  h.display = mockTimezoneDisplay(overrides);
  return render(<TimezoneChip size={size} />);
}

const chip = (zone: string) => screen.getByRole("button", { name: `Time zone: showing ${zone} time` });
const face = (zone: string) => chip(zone).querySelector("[data-chip-face]");

describe("TimezoneChip", () => {
  const originalNow = Settings.now;

  beforeEach(() => {
    vi.clearAllMocks();
    h.desktop = true;
    const now = DateTime.fromISO("2026-08-18T15:36:00Z", { zone: "utc" }).toMillis();
    Settings.now = () => now;
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it("renders nothing on the week grid while the zones match", () => {
    const { container } = renderChip(TimezoneChipSize.Week, { differ: false, browserZone: Some(CHICAGO) });
    expect(container).toBeEmptyDOMElement();
  });

  it("rests on the fill for the profile's zone and takes the brand tint while the override is active", () => {
    const { rerender } = renderChip(TimezoneChipSize.Week);
    expect(chip("Chicago")).toHaveTextContent("Showing Chicago time");
    expect(face("Chicago")).toHaveClass("bg-fill", "text-foreground", "group-hover:bg-fill-hover");
    expect(face("Chicago")).not.toHaveClass("bg-brand-tint");

    h.display = mockTimezoneDisplay({ overrideActive: true, displayZone: LISBON });
    rerender(<TimezoneChip size={TimezoneChipSize.Week} />);
    expect(chip("Lisbon")).toHaveTextContent("Showing Lisbon time");
    expect(face("Lisbon")).toHaveClass("bg-brand-tint", "text-brand-strong");
  });

  it("always renders inline, naming the zone alone", () => {
    renderChip(TimezoneChipSize.Inline, { differ: false, browserZone: Some(CHICAGO) });
    expect(chip("Chicago")).toHaveTextContent(/^Chicago time$/);
  });

  it.each([
    { chosen: "Lisbon", shown: "Chicago", calls: "showBrowserZone", not: "showProfileZone", override: false },
    { chosen: "Chicago", shown: "Lisbon", calls: "showProfileZone", not: "showBrowserZone", override: true },
  ] as const)("switches when $chosen time is chosen", async ({ chosen, shown, calls, not, override }) => {
    const user = userEvent.setup();
    renderChip(TimezoneChipSize.Week, override ? { overrideActive: true, displayZone: LISBON } : {});
    await user.click(chip(shown));
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitemradio", { name: new RegExp(`^${chosen} time`) }));
    expect(h.display[calls]).toHaveBeenCalledTimes(1);
    expect(h.display[not]).not.toHaveBeenCalled();
  });

  it("comes back closed after hiding with its menu open", async () => {
    const user = userEvent.setup();
    const { rerender } = renderChip(TimezoneChipSize.Week);
    await user.click(chip("Chicago"));
    expect(await screen.findByRole("menu")).toBeInTheDocument();

    h.display = mockTimezoneDisplay({ differ: false, browserZone: Some(CHICAGO) });
    rerender(<TimezoneChip size={TimezoneChipSize.Week} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    h.display = mockTimezoneDisplay({});
    rerender(<TimezoneChip size={TimezoneChipSize.Week} />);
    expect(chip("Chicago")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens a sheet with the choices on a phone", async () => {
    h.desktop = false;
    const user = userEvent.setup();
    renderChip(TimezoneChipSize.Week);
    await user.click(chip("Chicago"));
    const group = await screen.findByRole("radiogroup", { name: "Show times in" });
    expect(within(group).getAllByRole("radio")).toHaveLength(2);
  });
});
