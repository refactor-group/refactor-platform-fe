import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";

import { useHasLoadedOnce } from "@/lib/hooks/use-has-loaded-once";

function render(active: boolean, isLoading: boolean) {
  return renderHook(({ s, a, l }) => useHasLoadedOnce(s, a, l), {
    initialProps: { s: "org-1", a: active, l: isLoading },
  });
}

describe("useHasLoadedOnce", () => {
  it("is false while inactive and not loading", () => {
    expect(render(false, false).result.current).toBe(false);
  });

  it("is false while active and loading", () => {
    expect(render(true, true).result.current).toBe(false);
  });

  it("is true once active and not loading", () => {
    expect(render(true, false).result.current).toBe(true);
  });

  it("stays true through a later refetch or going inactive", () => {
    const { result, rerender } = render(true, false);

    rerender({ s: "org-1", a: true, l: true });
    expect(result.current).toBe(true);

    rerender({ s: "org-1", a: false, l: false });
    expect(result.current).toBe(true);
  });

  it("is false again in a new scope until that scope loads", () => {
    const { result, rerender } = render(true, false);

    rerender({ s: "org-2", a: true, l: true });
    expect(result.current).toBe(false);

    rerender({ s: "org-2", a: true, l: false });
    expect(result.current).toBe(true);
  });
});
