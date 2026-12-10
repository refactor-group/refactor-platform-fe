import type { ReactNode } from "react";
import { vi } from "vitest";
import { AuthStoreProvider } from "@/lib/providers/auth-store-provider";
import { type TimezoneDisplayContextValue, TimezoneDisplayProvider } from "@/lib/providers/timezone-display-provider";
import { TIMEZONE_DISPLAY_STORAGE_KEY } from "@/lib/stores/timezone-display-store";
import { Some } from "@/types/option";
import { createMockUser } from "../test-utils";

/** The hoisted state a file's `getBrowserTimezone` mock reads; set `zone` to move the browser. */
export interface BrowserZone {
  zone: string;
}

export interface StoredRecord {
  override: string | null;
  answered: string[];
}

/** Signs `userId` in as a reload would find them, through the persisted auth store. */
export function signIn(userId: string, timezone: string) {
  const userSession = createMockUser({ id: userId, timezone });
  localStorage.setItem("auth-store", JSON.stringify({ state: { userId, userSession, isLoggedIn: true }, version: 2 }));
}

export function storeRecords(byUser: Record<string, StoredRecord>) {
  localStorage.setItem(TIMEZONE_DISPLAY_STORAGE_KEY, JSON.stringify({ state: { byUser }, version: 1 }));
}

export function TimezoneProviders({ children }: { children: ReactNode }) {
  return (
    <AuthStoreProvider>
      <TimezoneDisplayProvider>{children}</TimezoneDisplayProvider>
    </AuthStoreProvider>
  );
}

/** A Chicago profile in a Lisbon browser, showing Chicago time, for a mocked `useTimezoneDisplay`. */
export function mockTimezoneDisplay(overrides: Partial<TimezoneDisplayContextValue> = {}): TimezoneDisplayContextValue {
  return {
    displayZone: "America/Chicago",
    profileZone: "America/Chicago",
    browserZone: Some("Europe/Lisbon"),
    differ: true,
    overrideActive: false,
    answered: [],
    showBrowserZone: vi.fn(),
    showProfileZone: vi.fn(),
    markAnswered: vi.fn(),
    ...overrides,
  };
}
