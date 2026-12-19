import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMembersView } from "@/components/ui/members/list/use-members-view";
import { MembersView } from "@/lib/members-list/view";
import {
  UiPreferencesStoreProvider,
  useUiPreferencesHydrated,
} from "@/lib/providers/ui-preferences-state-store-provider";

const wrapper = ({ children }: { children: ReactNode }) => (
  <UiPreferencesStoreProvider>{children}</UiPreferencesStoreProvider>
);

describe("ui preferences with blocked storage", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")!;

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", original);
    vi.restoreAllMocks();
  });

  it("counts as hydrated", () => {
    const { result } = renderHook(() => useUiPreferencesHydrated(), { wrapper });
    expect(result.current).toBe(true);
  });

  it("falls back to the default Members view and still switches it", () => {
    const { result } = renderHook(() => useMembersView("jim"), { wrapper });
    expect(result.current.hydrated).toBe(true);
    expect(result.current.view).toBe(MembersView.Relationship);

    act(() => result.current.setView(MembersView.AllPeople));
    expect(result.current.view).toBe(MembersView.AllPeople);
  });
});
