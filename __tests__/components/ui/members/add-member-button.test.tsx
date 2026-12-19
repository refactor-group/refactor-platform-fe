import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  AddMemberButton,
  AddMemberDialogHost,
  useAddMemberDialog,
} from "@/components/ui/members/add-member-button";
import { AddMemberMode } from "@/lib/add-member-dialog-model";
import { None, Some, type Option } from "@/types/option";
import { Role } from "@/types/user";

vi.mock("@/components/ui/members/add-member-dialog", () => ({
  AddMemberDialog: ({ initialMode, onClose }: { initialMode: AddMemberMode; onClose: () => void }) => (
    <div role="dialog" aria-label={`Add member ${initialMode}`}>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));

function AddMember({ request, onDialogClose }: { request: Option<AddMemberMode>; onDialogClose: () => void }) {
  const state = useAddMemberDialog(request, onDialogClose);
  return (
    <>
      <AddMemberButton label="Add member" narrowLabel={None} onClick={state.openFromButton} />
      <AddMemberDialogHost
        state={state}
        onMemberAdded={vi.fn()}
        currentUserRoleState={{ status: "success", role: Role.Admin, hasAccess: true }}
        organizationMembers={[]}
        relationships={[]}
        canAddExistingMembers
      />
    </>
  );
}

function renderButton(request: Option<AddMemberMode>) {
  const onDialogClose = vi.fn();
  const view = render(<AddMember request={request} onDialogClose={onDialogClose} />);
  const rerender = (next: Option<AddMemberMode>) =>
    view.rerender(<AddMember request={next} onDialogClose={onDialogClose} />);
  return { onDialogClose, rerender };
}

describe("AddMemberButton", () => {
  it("opens for each new request, in its mode, even while the page stays put", () => {
    const { rerender, onDialogClose } = renderButton(None);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(Some(AddMemberMode.Existing));
    expect(screen.getByRole("dialog", { name: "Add member existing" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onDialogClose).toHaveBeenCalledTimes(1);

    rerender(Some(AddMemberMode.Existing));
    expect(screen.getByRole("dialog", { name: "Add member existing" })).toBeInTheDocument();
  });

  it("keeps an open dialog open when the request clears", () => {
    const { rerender } = renderButton(Some(AddMemberMode.Existing));
    rerender(None);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens in create mode from the button", () => {
    renderButton(None);
    fireEvent.click(screen.getByRole("button", { name: /Add member/ }));
    expect(screen.getByRole("dialog", { name: "Add member create" })).toBeInTheDocument();
  });

  it("turns into a 44px plus named by the narrow label below 380px", () => {
    render(<AddMemberButton label="Add" narrowLabel={Some("Add member")} onClick={vi.fn()} />);
    expect(screen.getByText("Add")).toHaveClass("max-[379px]:hidden");
    expect(screen.getByText("Add member")).toHaveClass("sr-only", "hidden", "max-[379px]:inline");
    expect(screen.getByRole("button")).toHaveClass("max-[379px]:h-11", "max-[379px]:w-11");
  });
});
