import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SheetTitle } from "@/components/ui/sheet";
import { None } from "@/types/option";

function renderSheet(open: boolean) {
  const onClose = vi.fn();
  render(
    <BottomSheet open={open} onClose={onClose} trigger={None}>
      <SheetTitle>Pick one</SheetTitle>
      <p>Sheet body</p>
    </BottomSheet>
  );
  return { onClose };
}

describe("BottomSheet", () => {
  it("renders its children when open", () => {
    renderSheet(true);
    expect(screen.getByRole("dialog", { name: "Pick one" })).toBeInTheDocument();
    expect(screen.getByText("Sheet body")).toBeInTheDocument();
  });

  it("closes on Escape", () => {
    const { onClose } = renderSheet(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves nothing in the DOM when closed", () => {
    renderSheet(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Sheet body")).not.toBeInTheDocument();
  });
});
