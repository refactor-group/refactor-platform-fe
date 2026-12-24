import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SheetTitle } from "@/components/ui/sheet";
import { None } from "@/types/option";

describe("BottomSheet", () => {
  it("leaves nothing in the DOM when closed", () => {
    render(
      <BottomSheet open={false} onClose={vi.fn()} trigger={None}>
        <SheetTitle>Choose one</SheetTitle>
        <p>Sheet body</p>
      </BottomSheet>
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Sheet body")).not.toBeInTheDocument();
  });
});
