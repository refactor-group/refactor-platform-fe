import type { ReactNode } from "react";
import { AuthStoreProvider } from "@/lib/providers/auth-store-provider";
import { TimezoneDisplayProvider } from "@/lib/providers/timezone-display-provider";
import { TIMEZONE_DISPLAY_STORAGE_KEY } from "@/lib/stores/timezone-display-store";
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
