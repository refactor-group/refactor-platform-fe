import { act, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { StoreApi } from "zustand";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { AuthStoreProvider, useAuthStoreApi } from "@/lib/providers/auth-store-provider";
import {
  type TimezoneDisplayContextValue,
  TimezoneDisplayProvider,
} from "@/lib/providers/timezone-display-provider";
import type { AuthStore } from "@/lib/stores/auth-store";
import { pairKey } from "@/lib/timezone-display";
import { None } from "@/types/option";
import { createMockUser } from "../test-utils";

vi.unmock("@/lib/hooks/use-user-timezone");

const browser = vi.hoisted(() => ({ zone: "Europe/Lisbon" }));
vi.mock("@/lib/timezone-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/timezone-utils")>()),
  getBrowserTimezone: () => browser.zone,
}));

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
const TOKYO = "Asia/Tokyo";
const WINTER = "2026-12-10T12:00:00Z";
const STORAGE_KEY = "timezone-display";

interface StoredRecord {
  override: string | null;
  answered: string[];
}

const seen: { zones: string[]; display: TimezoneDisplayContextValue[]; auth: StoreApi<AuthStore>[] } = {
  zones: [],
  display: [],
  auth: [],
};

function Probe() {
  const zone = useUserTimezone();
  const display = useTimezoneDisplay();
  const auth = useAuthStoreApi();
  // Records every render, so the first commit and the render count are assertable.
  seen.zones.push(zone);
  seen.display.push(display);
  seen.auth.push(auth);
  return <span data-testid="zone">{zone}</span>;
}

const display = () => seen.display[seen.display.length - 1];
const auth = () => seen.auth[seen.auth.length - 1].getState();
const shownZone = () => screen.getByTestId("zone").textContent;

function signIn(userId: string, timezone: string) {
  const userSession = createMockUser({ id: userId, timezone });
  localStorage.setItem(
    "auth-store",
    JSON.stringify({ state: { userId, userSession, isLoggedIn: true }, version: 2 })
  );
}

function storeRecords(byUser: Record<string, StoredRecord>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { byUser }, version: 1 }));
}

const lisbonOverride = (): StoredRecord => ({ override: LISBON, answered: [] });

function storedRecords(): Record<string, StoredRecord> {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null").state.byUser;
}

function renderProbe() {
  return render(
    <AuthStoreProvider>
      <TimezoneDisplayProvider>
        <Probe />
      </TimezoneDisplayProvider>
    </AuthStoreProvider>
  );
}

describe("time zone display", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(WINTER));
    localStorage.clear();
    seen.zones = [];
    seen.display = [];
    seen.auth = [];
    browser.zone = LISBON;
    signIn("user-a", CHICAGO);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the override's zone on the first commit", () => {
    storeRecords({ "user-a": lisbonOverride() });
    renderProbe();

    expect(seen.zones[0]).toBe(LISBON);
    expect(seen.zones).not.toContain(CHICAGO);
  });

  it("switches to the browser zone and back", () => {
    renderProbe();
    expect(shownZone()).toBe(CHICAGO);

    act(() => display().showBrowserZone());
    expect(shownZone()).toBe(LISBON);
    expect(display().overrideActive).toBe(true);
    expect(display().answered).toEqual([pairKey(CHICAGO, LISBON)]);
    expect(storedRecords()["user-a"]).toEqual({ override: LISBON, answered: [pairKey(CHICAGO, LISBON)] });

    act(() => display().showProfileZone());
    expect(shownZone()).toBe(CHICAGO);
    expect(storedRecords()["user-a"].override).toBeNull();
  });

  it("marks the pair answered without switching", () => {
    renderProbe();

    act(() => display().markAnswered());
    expect(shownZone()).toBe(CHICAGO);
    expect(display().answered).toEqual([pairKey(CHICAGO, LISBON)]);
  });

  it("clears the override once the browser is back in the profile zone", () => {
    storeRecords({ "user-a": lisbonOverride() });
    browser.zone = CHICAGO;
    renderProbe();

    expect(shownZone()).toBe(CHICAGO);
    expect(seen.zones).not.toContain(LISBON);
    expect(storedRecords()["user-a"].override).toBeNull();
  });

  it("clears the override once the browser is in a third zone", () => {
    storeRecords({ "user-a": lisbonOverride() });
    browser.zone = TOKYO;
    renderProbe();

    expect(shownZone()).toBe(CHICAGO);
    expect(display().differ).toBe(true);
    expect(storedRecords()["user-a"].override).toBeNull();
  });

  it("notices the browser changing zone while the page is open", () => {
    storeRecords({ "user-a": lisbonOverride() });
    renderProbe();
    expect(shownZone()).toBe(LISBON);

    browser.zone = CHICAGO;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(shownZone()).toBe(CHICAGO);
    expect(storedRecords()["user-a"].override).toBeNull();
  });

  it("ends the override when the profile moves to the browser zone", () => {
    storeRecords({ "user-a": lisbonOverride() });
    renderProbe();
    expect(display().overrideActive).toBe(true);

    act(() => auth().setTimezone(LISBON));

    expect(display().overrideActive).toBe(false);
    expect(display().differ).toBe(false);
    expect(shownZone()).toBe(LISBON);
    expect(storedRecords()["user-a"].override).toBeNull();
  });

  it("follows a choice made in another tab", () => {
    renderProbe();
    expect(shownZone()).toBe(CHICAGO);

    storeRecords({ "user-a": lisbonOverride() });
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    });

    expect(shownZone()).toBe(LISBON);
  });

  it("ignores storage events for other keys", () => {
    renderProbe();

    storeRecords({ "user-a": lisbonOverride() });
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "auth-store" }));
    });

    expect(shownZone()).toBe(CHICAGO);
  });

  it("keeps two people on one device apart", () => {
    storeRecords({ "user-a": lisbonOverride() });
    renderProbe();
    expect(shownZone()).toBe(LISBON);

    act(() => auth().login("user-b", createMockUser({ id: "user-b", timezone: CHICAGO })));

    expect(shownZone()).toBe(CHICAGO);
    expect(display().overrideActive).toBe(false);
    expect(storedRecords()["user-a"]).toEqual(lisbonOverride());
  });

  it("offers nothing when the browser zone is unknown", () => {
    browser.zone = "UTC";
    renderProbe();

    expect(display().differ).toBe(false);
    expect(display().browserZone).toEqual(None);

    act(() => display().showBrowserZone());
    expect(shownZone()).toBe(CHICAGO);
    expect(display().overrideActive).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("does not re-render consumers on a minute tick", () => {
    storeRecords({ "user-a": lisbonOverride() });
    renderProbe();
    const rendersBefore = seen.zones.length;

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(seen.zones).toHaveLength(rendersBefore);
  });

  it("shows the browser zone and stores nothing when signed out", () => {
    localStorage.clear();
    renderProbe();

    expect(shownZone()).toBe(LISBON);
    expect(display()).toMatchObject({ displayZone: LISBON, profileZone: LISBON, differ: false, overrideActive: false });

    act(() => {
      display().showBrowserZone();
      display().showProfileZone();
      display().markAnswered();
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("shows the profile zone over a malformed stored record", () => {
    localStorage.setItem(STORAGE_KEY, '{"state":{"byUser":{"user-a":{"override":7}}},"version":1}');

    expect(() => renderProbe()).not.toThrow();
    expect(shownZone()).toBe(CHICAGO);
  });

  it("keeps the override until the session is this user's", () => {
    localStorage.setItem(
      "auth-store",
      JSON.stringify({
        state: { userId: "user-a", userSession: createMockUser({ id: "", timezone: "UTC" }), isLoggedIn: true },
        version: 2,
      })
    );
    storeRecords({ "user-a": lisbonOverride() });

    expect(() => renderProbe()).not.toThrow();
    expect(storedRecords()["user-a"].override).toBe(LISBON);

    act(() => auth().syncUserSession("user-a", createMockUser({ id: "user-a", timezone: CHICAGO })));

    expect(shownZone()).toBe(LISBON);
    expect(display().overrideActive).toBe(true);
    expect(storedRecords()["user-a"].override).toBe(LISBON);
  });
});
