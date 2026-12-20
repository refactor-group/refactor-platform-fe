import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSearchParams } from "next/navigation";
import { PasswordUpdateForm } from "@/components/ui/members/password-update-form";
import { MemberProfileContainer } from "@/components/ui/members/member-profile-container";
import { toast } from "@/lib/toast";
import { EntityApiError } from "@/types/general";
import { createMockUser } from "../../../test-utils";

const updatePassword = vi.fn();
vi.mock("@/lib/api/users", () => ({
  useUser: () => ({ user: createMockUser({ id: "user-1" }), isLoading: false, refresh: vi.fn() }),
  useUserProfileMutation: () => ({ update: vi.fn(), isLoading: false }),
  useUserPasswordMutation: () => ({ update: updatePassword }),
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: "user-1", setTimezone: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-logout-user", () => ({ useLogoutUser: () => vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

const fill = (password: string) => {
  fireEvent.change(screen.getByLabelText("Current Password"), { target: { value: "old-password" } });
  fireEvent.change(screen.getByLabelText("New Password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm New Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
};

beforeEach(() => vi.clearAllMocks());

describe("password change", () => {
  it("refuses a new password under 12 characters", async () => {
    const onSubmit = vi.fn();
    render(<PasswordUpdateForm onSubmit={onSubmit} isSubmitting={false} />);
    fill("a".repeat(11));
    expect(await screen.findByText("Password must be at least 12 characters")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits a 12 character password", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PasswordUpdateForm onSubmit={onSubmit} isSubmitting={false} />);
    fill("a".repeat(12));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("toasts the backend's policy message on a 422", async () => {
    const message = "Password must be at most 128 characters";
    updatePassword.mockRejectedValue(
      new EntityApiError(
        "PUT",
        "/users/user-1/password",
        Object.assign(new Error("Request failed"), {
          isAxiosError: true,
          response: { status: 422, statusText: "Error", data: { error: "validation_error", message } },
        })
      )
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
    render(<MemberProfileContainer userId="user-1" />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "Password" }));
    fill("a".repeat(12));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(message));
    expect(logged).toHaveBeenCalledWith("Error updating password:", 422);
  });
});
