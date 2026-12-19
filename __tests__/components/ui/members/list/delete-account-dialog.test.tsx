import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { DeleteAccountDialog } from "@/components/ui/members/list/delete-account-dialog";

function renderDialog(pending = false) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <DeleteAccountDialog
      name="Ada Lovelace"
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
  return { onConfirm, onCancel };
}

describe("DeleteAccountDialog", () => {
  it("names the person in the title and body", () => {
    renderDialog();

    expect(
      screen.getByRole("heading", { name: "Delete Ada Lovelace's account" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This deletes Ada Lovelace's account in every organization and it can't be undone."
      )
    ).toBeInTheDocument();
  });

  it("Cancel calls onCancel", async () => {
    const user = userEvent.setup();
    const { onCancel, onConfirm } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Delete account calls onConfirm", async () => {
    const user = userEvent.setup();
    const { onCancel, onConfirm } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Delete account" }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("while pending, reads Deleting…, disables both buttons and ignores Escape", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderDialog(true);

    expect(screen.getByRole("button", { name: "Deleting…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    await user.keyboard("{Escape}");

    expect(onCancel).not.toHaveBeenCalled();
  });
});
