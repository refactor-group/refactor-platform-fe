import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ProfileInfoUpdateForm } from "@/components/ui/members/profile-info-update-form";
import { MemberProfileContainer } from "@/components/ui/members/member-profile-container";
import { toast } from "@/lib/toast";
import { EntityApiError } from "@/types/general";
import { createMockUser } from "../../../test-utils";

const USER = createMockUser({
  id: "user-1",
  email: "jim@example.com",
  first_name: "Jim",
  last_name: "Hodapp",
  display_name: "Jim",
  timezone: "America/Chicago",
  default_coaching_session_duration_minutes: 45,
  working_hours_start: "09:00",
  working_hours_end: "17:00",
});
const PROFILE = {
  email: "jim@example.com",
  first_name: "James",
  last_name: "Hodapp",
  display_name: "Jim",
  timezone: "America/Chicago",
};

const updateProfile = vi.fn();
vi.mock("@/lib/api/users", () => ({
  useUser: () => ({ user: USER, isLoading: false, refresh: vi.fn() }),
  useUserProfileMutation: () => ({ update: updateProfile, isLoading: false }),
  useUserPasswordMutation: () => ({ update: vi.fn() }),
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: "user-1", setTimezone: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-logout-user", () => ({ useLogoutUser: () => vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

const rename = () => {
  fireEvent.change(screen.getByLabelText("First Name"), { target: { value: "James" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Profile" }));
};

beforeEach(() => vi.clearAllMocks());

describe("profile saves", () => {
  it("the form submits only the fields it edits", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProfileInfoUpdateForm user={USER} onSubmit={onSubmit} isSubmitting={false} />);
    rename();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual(PROFILE);
  });

  it("saving the profile sends only those fields", async () => {
    updateProfile.mockResolvedValue(USER);
    render(<MemberProfileContainer userId="user-1" />);
    rename();
    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(updateProfile).toHaveBeenCalledWith("user-1", PROFILE);
  });
});

describe("changing the email", () => {
  const NEW_EMAIL = "james@example.com";
  const changeEmail = () =>
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: NEW_EMAIL } });
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save Profile" }));

  it("asks for the current password only when the email differs", () => {
    render(<ProfileInfoUpdateForm user={USER} onSubmit={vi.fn()} isSubmitting={false} />);
    expect(screen.queryByLabelText("Current Password")).toBeNull();
    changeEmail();
    expect(screen.getByLabelText("Current Password")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: USER.email } });
    expect(screen.queryByLabelText("Current Password")).toBeNull();
  });

  it("drops the typed password when the field hides", () => {
    render(<ProfileInfoUpdateForm user={USER} onSubmit={vi.fn()} isSubmitting={false} />);
    changeEmail();
    fireEvent.change(screen.getByLabelText("Current Password"), { target: { value: "old-password" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: USER.email } });
    changeEmail();
    expect(screen.getByLabelText("Current Password")).toHaveValue("");
  });

  it("won't save without the current password", async () => {
    const onSubmit = vi.fn();
    render(<ProfileInfoUpdateForm user={USER} onSubmit={onSubmit} isSubmitting={false} />);
    changeEmail();
    save();
    expect(await screen.findByText("Enter your current password to change your email")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends the current password with the new email", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProfileInfoUpdateForm user={USER} onSubmit={onSubmit} isSubmitting={false} />);
    changeEmail();
    fireEvent.change(screen.getByLabelText("Current Password"), { target: { value: "old-password" } });
    save();
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        ...PROFILE,
        first_name: "Jim",
        email: NEW_EMAIL,
        current_password: "old-password",
      })
    );
  });

  it("toasts the backend's refusal and logs only its status", async () => {
    const message = "Current password is incorrect";
    updateProfile.mockRejectedValue(
      new EntityApiError(
        "PUT",
        "/users/user-1",
        Object.assign(new Error("Request failed"), {
          isAxiosError: true,
          response: {
            status: 422,
            statusText: "Error",
            data: { error: "validation_error", message, details: { reason: "current_password_incorrect" } },
          },
        })
      )
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
    render(<MemberProfileContainer userId="user-1" />);
    changeEmail();
    fireEvent.change(screen.getByLabelText("Current Password"), { target: { value: "wrong-password" } });
    save();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(message));
    expect(logged).toHaveBeenCalledWith("Error updating profile:", 422);
  });
});

describe("the time zone field", () => {
  const renderWith = (search: string) => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(search) as ReturnType<typeof useSearchParams>);
    return render(<ProfileInfoUpdateForm user={USER} onSubmit={vi.fn()} isSubmitting={false} />);
  };

  it("has focus when the URL asks for it", () => {
    renderWith("focus=timezone");
    expect(screen.getByLabelText("Time Zone")).toHaveFocus();
  });

  it("does not take focus otherwise", () => {
    renderWith("");
    expect(screen.getByLabelText("Time Zone")).not.toHaveFocus();
  });

  it("drops the ask from the URL once focused, keeping the other params", () => {
    const replace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace } as unknown as ReturnType<typeof useRouter>);
    vi.mocked(usePathname).mockReturnValue("/members/user-1/profile");
    renderWith("focus=timezone&fill=browser&from=menu");
    expect(replace).toHaveBeenCalledWith("/members/user-1/profile?from=menu", { scroll: false });
  });

  it("opens the profile form when the link is followed from the Password tab", async () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
    const { rerender } = render(<MemberProfileContainer userId="user-1" />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "Password" }));
    expect(screen.queryByLabelText("Time Zone")).toBeNull();

    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("focus=timezone") as ReturnType<typeof useSearchParams>);
    rerender(<MemberProfileContainer userId="user-1" />);
    expect(screen.getByRole("tab", { name: "Profile Information" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Time Zone")).toHaveFocus();
  });

  describe("asked to fill in the browser's zone", () => {
    const zoneShown = () => screen.getByLabelText("Time Zone");
    const inBrowser = (zone: string) =>
      vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
        ...new Intl.DateTimeFormat().resolvedOptions(),
        timeZone: zone,
      });

    afterEach(() => vi.restoreAllMocks());

    it("picks it, unsaved, and saves it only on Save", async () => {
      inBrowser("Asia/Tokyo");
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useSearchParams).mockReturnValue(
        new URLSearchParams("focus=timezone&fill=browser") as ReturnType<typeof useSearchParams>
      );
      render(<ProfileInfoUpdateForm user={USER} onSubmit={onSubmit} isSubmitting={false} />);
      expect(zoneShown()).toHaveTextContent("Tokyo");
      expect(onSubmit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Save Profile" }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ ...PROFILE, first_name: "Jim", timezone: "Asia/Tokyo" }));
    });

    it("picks it when the link is followed from the profile page itself", () => {
      inBrowser("Asia/Tokyo");
      const { rerender } = renderWith("");
      expect(zoneShown()).toHaveTextContent("Chicago");
      vi.mocked(useSearchParams).mockReturnValue(
        new URLSearchParams("focus=timezone&fill=browser") as ReturnType<typeof useSearchParams>
      );
      rerender(<ProfileInfoUpdateForm user={USER} onSubmit={vi.fn()} isSubmitting={false} />);
      expect(zoneShown()).toHaveTextContent("Tokyo");
    });

    it("keeps the saved zone in the list to pick again", async () => {
      inBrowser("Europe/Lisbon");
      vi.mocked(useSearchParams).mockReturnValue(
        new URLSearchParams("focus=timezone&fill=browser") as ReturnType<typeof useSearchParams>
      );
      const knox = { ...USER, timezone: "America/Indiana/Knox" };
      render(<ProfileInfoUpdateForm user={knox} onSubmit={vi.fn()} isSubmitting={false} />);
      expect(zoneShown()).toHaveTextContent("Lisbon");
      await userEvent.setup().click(zoneShown());
      expect(screen.getByRole("option", { name: /^Knox/ })).toBeInTheDocument();
    });

    it.each([
      ["a focus-only link", "focus=timezone", "Asia/Tokyo"],
      ["a browser in UTC", "focus=timezone&fill=browser", "UTC"],
    ])("keeps the saved zone for %s", (_case, search, zone) => {
      inBrowser(zone);
      renderWith(search);
      expect(zoneShown()).toHaveTextContent("Chicago");
    });
  });
});
