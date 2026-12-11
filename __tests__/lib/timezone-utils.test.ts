import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { getTimezones } from "@/lib/timezone-utils";

const LISBON = "Europe/Lisbon";
const KNOX = "America/Indiana/Knox";

const values = (including: string[]) => getTimezones(including).map((tz) => tz.value);
const count = (zone: string, list: string[]) => list.filter((value) => value === zone).length;

describe("getTimezones", () => {
  let browserZone = LISBON;
  let spy: MockInstance<Intl.DateTimeFormat["resolvedOptions"]>;

  beforeAll(() => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone: browserZone };
    });
  });
  beforeEach(() => {
    browserZone = LISBON;
  });
  afterAll(() => spy.mockRestore());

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

  it("lists a zone once under two ids, keeping the browser's", () => {
    browserZone = "Asia/Calcutta";
    const kolkata = getTimezones().filter((tz) => tz.label.startsWith("Kolkata"));
    expect(kolkata.map((tz) => tz.value)).toEqual(["Asia/Calcutta"]);
  });

  it("labels an unknown zone with its id", () => {
    expect(getTimezones(["Not/A_Zone"]).find((tz) => tz.value === "Not/A_Zone")?.label).toBe("Not/A_Zone");
  });
});
