import { describe, it, expect } from "vitest";
import { zoneCity, zoneLabel } from "@/lib/timezone-names";

describe("zoneCity", () => {
  it.each([
    ["Europe/Lisbon", "Lisbon"],
    ["America/New_York", "New York"],
    ["America/Argentina/Buenos_Aires", "Buenos Aires"],
    ["America/Indiana/Knox", "Knox"],
    ["UTC", "UTC"],
    ["Etc/UTC", "UTC"],
    ["Etc/GMT", "UTC"],
    ["GMT", "UTC"],
    ["Etc/Universal", "UTC"],
    ["Etc/GMT+5", "UTC-5"],
    ["Etc/GMT-3", "UTC+3"],
    ["Asia/Calcutta", "Kolkata"],
    ["Europe/Kiev", "Kyiv"],
    ["Asia/Saigon", "Ho Chi Minh"],
    ["Asia/Katmandu", "Kathmandu"],
    ["Asia/Rangoon", "Yangon"],
    ["America/Godthab", "Nuuk"],
    ["Atlantic/Faeroe", "Faroe"],
    ["America/St_Johns", "St. John's"],
    ["America/St_Lucia", "St. Lucia"],
    ["Antarctica/DumontDUrville", "Dumont d'Urville"],
    ["US/Central", "Central"],
    ["EST5EDT", "EST5EDT"],
  ])("names %s as %s", (zone, city) => {
    expect(zoneCity(zone)).toBe(city);
  });
});

describe("zoneLabel", () => {
  it("adds 'time' to the city", () => {
    expect(zoneLabel("Europe/Lisbon")).toBe("Lisbon time");
    expect(zoneLabel("UTC")).toBe("UTC time");
  });
});
