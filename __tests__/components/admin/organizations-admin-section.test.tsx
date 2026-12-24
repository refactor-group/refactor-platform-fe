import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OrganizationsAdminSection } from "@/components/ui/admin/organizations-admin-section";
import { useAllOrganizations } from "@/lib/api/organizations";
import { defaultOrganization, OrganizationStatusFilter } from "@/types/organization";

vi.mock("@/lib/api/organizations", () => ({ useAllOrganizations: vi.fn() }));
vi.mock("@/components/ui/admin/organization-row", () => ({
  OrganizationRow: ({ organization, showArchivedBadge }: { organization: { name: string }; showArchivedBadge: boolean }) => (
    <p>{`${organization.name}, badge: ${showArchivedBadge}`}</p>
  ),
}));
vi.mock("@/components/ui/admin/organization-form-dialog", () => ({ OrganizationFormDialog: () => null }));

const read = vi.mocked(useAllOrganizations);

describe("OrganizationsAdminSection", () => {
  it("offers All, which it starts on, and Archived", async () => {
    read.mockReturnValue({
      organizations: [{ ...defaultOrganization(), id: "o-1", name: "Acme" }],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });
    render(<OrganizationsAdminSection />);
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["All", "Archived"]);
    expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
    expect(read).toHaveBeenLastCalledWith(OrganizationStatusFilter.All);
    expect(screen.getByText("Acme, badge: true")).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("radio", { name: "Archived" }));
    expect(read).toHaveBeenLastCalledWith(OrganizationStatusFilter.Archived);
    expect(screen.getByText("Acme, badge: false")).toBeInTheDocument();
  });
});
