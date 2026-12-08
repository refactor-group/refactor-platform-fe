import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { YourTasksDialogHost } from "@/components/ui/dashboard/your-tasks-dialog-host";
import { TaskWindow } from "@/lib/briefing-window";
import {
  YourTasksDialogStoreProvider,
  useYourTasksDialogStore,
} from "@/lib/providers/your-tasks-dialog-store-provider";
import type { YourTasksDialogStore } from "@/lib/stores/your-tasks-dialog-store";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import { None } from "@/types/option";

vi.mock("@/components/ui/dashboard/your-tasks-dialog", () => ({
  YourTasksDialog: ({ request, onClose, locale }: { request: YourTasksRequest; onClose: () => void; locale: string }) => (
    <div data-testid="your-tasks-dialog" data-kind={request.kind} data-locale={locale}>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

function setup() {
  const store = { current: undefined as unknown as YourTasksDialogStore };
  function Capture() {
    store.current = useYourTasksDialogStore((s) => s);
    return null;
  }
  render(
    <YourTasksDialogStoreProvider>
      <Capture />
      <YourTasksDialogHost />
    </YourTasksDialogStoreProvider>
  );
  return store;
}

describe("YourTasksDialogHost", () => {
  it("renders the dialog for an open request and removes it on close", () => {
    const store = setup();
    expect(screen.queryByTestId("your-tasks-dialog")).not.toBeInTheDocument();
    act(() => store.current.openWindow(TaskWindow.Today, None));
    const dialog = screen.getByTestId("your-tasks-dialog");
    expect(dialog).toHaveAttribute("data-kind", "window");
    expect(dialog).toHaveAttribute("data-locale", "us");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("your-tasks-dialog")).not.toBeInTheDocument();
  });

  it("ignores a close from an earlier request", () => {
    const store = setup();
    act(() => store.current.openWindow(TaskWindow.Today, None));
    const stale = store.current.open.some ? store.current.open.val.id : -1;
    act(() => store.current.openWindow(TaskWindow.ThisWeek, None));
    act(() => store.current.close(stale));
    expect(screen.getByTestId("your-tasks-dialog")).toBeInTheDocument();
  });
});
