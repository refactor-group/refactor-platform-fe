import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { useProfileTimezone, useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { AuthStoreProvider } from "@/lib/providers/auth-store-provider";
import { None, Some } from "@/types/option";
import { type BrowserZone, TimezoneProviders, signIn, storeRecords } from "../../test-utils/timezone-display";

vi.unmock("@/lib/hooks/use-user-timezone");

const browser = vi.hoisted((): BrowserZone => ({ zone: "Europe/Lisbon" }));
vi.mock("@/lib/timezone-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/timezone-utils")>()),
  getBrowserTimezone: () => browser.zone,
}));

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
const winter = DateTime.fromISO("2026-12-10T12:00:00Z", { zone: "utc" });

const storeLisbonOverride = () => storeRecords({ "user-a": { override: LISBON, answered: [] } });

const authOnly = ({ children }: { children: ReactNode }) => <AuthStoreProvider>{children}</AuthStoreProvider>;

const readZones = (wrapper: typeof authOnly) =>
  renderHook(
    () => ({ user: useUserTimezone(), profile: useProfileTimezone(), display: useTimezoneDisplay() }),
    { wrapper }
  ).result.current;

describe("time zone hooks", () => {
  const originalNow = Settings.now;

  beforeEach(() => {
    Settings.now = () => winter.toMillis();
    localStorage.clear();
    browser.zone = LISBON;
    signIn("user-a", CHICAGO);
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it("returns the profile zone outside the provider", () => {
    storeLisbonOverride();
    const zones = readZones(authOnly);

    expect(zones.user).toBe(CHICAGO);
    expect(zones.profile).toBe(CHICAGO);
    expect(zones.display).toMatchObject({
      displayZone: CHICAGO,
      profileZone: CHICAGO,
      browserZone: None,
      differ: false,
      overrideActive: false,
      answered: [],
    });
  });

  it("returns the browser zone inside the provider while the override is active", () => {
    storeLisbonOverride();
    const zones = readZones(TimezoneProviders);

    expect(zones.user).toBe(LISBON);
    expect(zones.profile).toBe(CHICAGO);
    expect(zones.display).toMatchObject({
      displayZone: LISBON,
      profileZone: CHICAGO,
      browserZone: Some(LISBON),
      differ: true,
      overrideActive: true,
    });
  });
});
