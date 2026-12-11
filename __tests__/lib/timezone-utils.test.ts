import { beforeAll, describe, expect, it, vi } from "vitest";
import { getTimezones } from "@/lib/timezone-utils";

const LISBON = "Europe/Lisbon";
const KNOX = "America/Indiana/Knox";

const values = (including: string[]) => getTimezones(including).map((tz) => tz.value);
const count = (zone: string, list: string[]) => list.filter((value) => value === zone).length;

describe("getTimezones", () => {
  beforeAll(() => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone: LISBON };
    });
  });

  it("holds a saved zone from another region and the browser zone, each once, in order", () => {
    const options = values([KNOX]);
    expect(count(KNOX, options)).toBe(1);
    expect(count(LISBON, options)).toBe(1);
    expect(options).toEqual([...options].sort());
  });

  it("does not repeat a zone already listed", () => {
    expect(count("Europe/Paris", values(["Europe/Paris", LISBON]))).toBe(1);
  });

  it("names a zone by its current city", () => {
    const calcutta = getTimezones(["Asia/Calcutta"]).find((tz) => tz.value === "Asia/Calcutta");
    expect(calcutta?.label).toBe("Kolkata (+05:30)");
  });
});
