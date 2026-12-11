import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PersonHeader } from "@/components/ui/person-header";
import { None, Some } from "@/types/option";

const PERSON = { userId: "u1", initials: "PR", fullName: "Priya Raman", detail: Some("Tue, Aug 18 · 4:30 PM") };

describe("PersonHeader", () => {
  it("truncates the detail line when nothing follows it", () => {
    render(<PersonHeader {...PERSON} trailing={None} />);
    const detail = screen.getByText("Tue, Aug 18 · 4:30 PM");
    expect(detail.tagName).toBe("P");
    expect(detail).toHaveClass("truncate", "text-xs", "text-muted-foreground");
  });

  it("puts trailing content after the detail, on its line", () => {
    render(<PersonHeader {...PERSON} trailing={Some(<span>Lisbon time</span>)} />);
    const detail = screen.getByText("Tue, Aug 18 · 4:30 PM");
    const trailing = screen.getByText("Lisbon time");
    expect(detail).toHaveClass("truncate");
    expect(detail.parentElement).toContainElement(trailing);
    expect(detail.compareDocumentPosition(trailing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
