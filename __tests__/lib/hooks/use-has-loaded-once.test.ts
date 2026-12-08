import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";

import { useHasLoadedOnce } from "@/lib/hooks/use-has-loaded-once";

function render(active: boolean, isLoading: boolean) {
  return renderHook(({ a, l }) => useHasLoadedOnce(a, l), { initialProps: { a: active, l: isLoading } });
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

    rerender({ a: true, l: true });
    expect(result.current).toBe(true);

    rerender({ a: false, l: false });
    expect(result.current).toBe(true);
  });
});
