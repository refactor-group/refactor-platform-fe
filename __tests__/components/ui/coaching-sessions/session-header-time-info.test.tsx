import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateTime, Settings } from "ts-luxon";
import { SessionHeaderTimeInfo } from "@/components/ui/coaching-sessions/session-header-time-info";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { None, Some } from "@/types/option";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const h = vi.hoisted(() => ({
  desktop: true,
  display: {} as TimezoneDisplayContextValue,
}));

vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(h.desktop),
}));
vi.mock("@/lib/hooks/use-timezone-display", () => ({
  useTimezoneDisplay: () => h.display,
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ userId: "u1" }),
}));

const INFO = "Tuesday, Aug 18, 2:30 to 3:15 PM, 45 minutes.";
const ZONE_NOTE = "Times are shown in Chicago time.";
const CHIP = { name: "Time zone: showing Chicago time" };

function renderInfo(overrides: Partial<TimezoneDisplayContextValue> = {}) {
  h.display = mockTimezoneDisplay(overrides);
  render(<SessionHeaderTimeInfo info={INFO} zoneNote={ZONE_NOTE} />);
}

const infoButton = () => screen.getByRole("button", { name: "About Session time" });

describe("SessionHeaderTimeInfo", () => {
  const originalNow = Settings.now;

  beforeEach(() => {
    h.desktop = true;
    const now = DateTime.fromISO("2026-08-18T15:36:00Z", { zone: "utc" }).toMillis();
    Settings.now = () => now;
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it("opens a popover at desktop width", async () => {
    renderInfo();
    await userEvent.click(infoButton());
    expect(screen.getByRole("dialog")).toHaveAttribute("data-side");
  });

  describe("on a phone", () => {
    beforeEach(() => {
      h.desktop = false;
    });

    const infoSheet = () => screen.getByRole("dialog", { name: "Session time" });

    it("opens a sheet titled Session time with the info, the zone note and the chip", async () => {
      renderInfo();
      await userEvent.click(infoButton());
      const sheet = infoSheet();
      expect(sheet).not.toHaveAttribute("data-side");
      expect(within(sheet).getByText(INFO)).toBeInTheDocument();
      expect(within(sheet).getByText(ZONE_NOTE)).toBeInTheDocument();
      expect(within(sheet).getByRole("button", CHIP)).toBeInTheDocument();
    });

    it("leaves the chip out while the zones match", async () => {
      renderInfo({ awayZone: None });
      await userEvent.click(infoButton());
      expect(within(infoSheet()).queryByRole("button", CHIP)).not.toBeInTheDocument();
    });

    it("closes the zone sheet over it back to the chip, then itself back to (i)", async () => {
      const user = userEvent.setup();
      renderInfo();
      await user.click(infoButton());
      await user.click(within(infoSheet()).getByRole("button", CHIP));
      expect(screen.getByRole("dialog", { name: "Show times in" })).toBeInTheDocument();

      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Show times in" })).not.toBeInTheDocument());
      expect(infoSheet()).toBeInTheDocument();
      expect(within(infoSheet()).getByRole("button", CHIP)).toHaveFocus();

      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(infoButton()).toHaveFocus();
    });
  });
});
