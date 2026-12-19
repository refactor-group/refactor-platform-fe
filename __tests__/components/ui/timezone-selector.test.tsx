import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TimezoneSelector } from "@/components/ui/timezone-selector";
import { getTimezones } from "@/lib/timezone-utils";

vi.mock("@/lib/timezone-utils", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/timezone-utils")>();
  return { ...real, getTimezones: vi.fn(real.getTimezones) };
});

describe("TimezoneSelector", () => {
  it("keeps the zone it opened with listed after another is picked", () => {
    const { rerender } = render(<TimezoneSelector value="America/Indiana/Knox" onValueChange={vi.fn()} />);
    rerender(<TimezoneSelector value="Europe/Paris" onValueChange={vi.fn()} />);
    expect(vi.mocked(getTimezones)).toHaveBeenLastCalledWith(["America/Indiana/Knox", "Europe/Paris"]);
  });

  it("keeps a saved zone listed when it opens on another", () => {
    render(<TimezoneSelector value="Europe/Lisbon" keepListed="America/Indiana/Knox" onValueChange={vi.fn()} />);
    expect(vi.mocked(getTimezones)).toHaveBeenLastCalledWith(["America/Indiana/Knox", "Europe/Lisbon", "Europe/Lisbon"]);
  });
});
