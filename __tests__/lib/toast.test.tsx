import { fireEvent, render, screen } from "@testing-library/react";
import { Globe } from "lucide-react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { custom, dismiss } = vi.hoisted(() => {
  let next = 0;
  return {
    custom: vi.fn((_jsx: unknown, data?: { id?: string | number }) => data?.id ?? `generated-${++next}`),
    dismiss: vi.fn(),
  };
});

vi.mock("sonner", () => ({ toast: { custom, dismiss } }));

import { errorToastShowing, handleToastEscape, subscribeToErrorToasts, toast } from "@/lib/toast";

type Factory = (id: string | number) => ReactElement;

function renderLastToast() {
  const factory = custom.mock.calls.at(-1)![0] as Factory;
  return render(factory("rendered-id")).container;
}

/** Renders the newest toast under the id it was shown with, so its close reaches the record. */
function renderShownToast() {
  const factory = custom.mock.calls.at(-1)![0] as Factory;
  return render(factory(custom.mock.results.at(-1)!.value));
}

const escape = () => handleToastEscape(new KeyboardEvent("keydown", { key: "Escape" }));

const ringDuration = (container: HTMLElement) =>
  container.querySelector<SVGCircleElement>('[data-slot="toast-ring"]')?.style.animationDuration;

describe("toast", () => {
  beforeEach(() => {
    toast.dismiss();
    custom.mockClear();
    dismiss.mockClear();
  });

  it("renders success through sonner's custom toast with its timer disabled", () => {
    toast.success("Saved");
    expect(custom).toHaveBeenCalledTimes(1);
    expect(custom.mock.calls[0][1]).toEqual({ id: undefined, duration: Infinity });
    const container = renderLastToast();
    expect(container).toHaveTextContent("Saved");
    expect(container.querySelector(".text-toast-check")).not.toBeNull();
  });

  it("passes the id option through", () => {
    toast.error("x", { id: "abc" });
    expect(custom.mock.calls[0][1]).toEqual({ id: "abc", duration: Infinity });
  });

  it("renders no ring for loading or infinite toasts", () => {
    toast.loading("Working");
    expect(ringDuration(renderLastToast())).toBeUndefined();
    toast("x", { duration: Infinity });
    expect(ringDuration(renderLastToast())).toBeUndefined();
  });

  it("runs the ring for 6000ms by default and honours duration", () => {
    toast("x");
    expect(ringDuration(renderLastToast())).toBe("6000ms");
    toast("x", { duration: 15000 });
    expect(ringDuration(renderLastToast())).toBe("15000ms");
  });

  it("passes dismiss through to sonner", () => {
    toast.dismiss("abc");
    expect(dismiss).toHaveBeenCalledWith("abc");
  });

  describe("handleToastEscape", () => {
    it("dismisses the newest toast on Escape", () => {
      toast("first", { id: "one" });
      toast("second", { id: "two" });
      dismiss.mockClear();
      expect(handleToastEscape(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(true);
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledWith("two");
    });

    it("keeps a re-shown toast's place, so Escape still closes the newest", () => {
      toast("A", { id: "a" });
      toast("B", { id: "b" });
      toast("A again", { id: "a" });
      dismiss.mockClear();
      expect(escape()).toBe(true);
      expect(dismiss).toHaveBeenCalledWith("b");
    });

    it("leaves an Escape from a field to the field", () => {
      const onDismiss = vi.fn();
      toast("Moved", { id: "moved", onDismiss });
      const input = document.createElement("input");
      document.body.append(input);
      const escapeFrom = (target: EventTarget) => {
        const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
        target.dispatchEvent(event);
        return handleToastEscape(event);
      };

      expect(escapeFrom(input)).toBe(false);
      expect(onDismiss).not.toHaveBeenCalled();
      expect(escapeFrom(document.body)).toBe(true);
      expect(onDismiss).toHaveBeenCalledTimes(1);
      input.remove();
    });

    it("returns false when no toast is showing", () => {
      expect(handleToastEscape(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it("leaves the toast when another layer already handled Escape", () => {
      toast("first", { id: "one" });
      dismiss.mockClear();
      const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      event.preventDefault();
      expect(handleToastEscape(event)).toBe(false);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it("ignores other keys", () => {
      toast("first", { id: "one" });
      expect(handleToastEscape(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(false);
    });
  });
  it("renders the given icon in place of the kind's", () => {
    toast.success("Saved", { icon: Globe });
    const container = renderLastToast();
    expect(container.querySelector(".lucide-globe")).not.toBeNull();
    expect(container.querySelector(".text-toast-check")).toBeNull();
  });

  describe("onDismiss", () => {
    it("runs once when the person cancels", () => {
      const onDismiss = vi.fn();
      toast("Moved", { id: "moved", cancel: { label: "Keep", onClick: vi.fn() }, onDismiss });
      renderShownToast();
      fireEvent.click(screen.getByRole("button", { name: "Keep" }));
      expect(escape()).toBe(false);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("runs once on Escape", () => {
      const onDismiss = vi.fn();
      toast("Moved", { id: "moved", onDismiss });
      expect(escape()).toBe(true);
      expect(escape()).toBe(false);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("does not run when code dismisses or replaces the toast", () => {
      const onDismiss = vi.fn();
      toast("Moved", { id: "moved", onDismiss });
      toast("Moved again", { id: "moved" });
      toast("Moved", { id: "other", onDismiss });
      toast.dismiss("other");
      expect(onDismiss).not.toHaveBeenCalled();
    });
  });

  it("tracks whether an error toast is showing and notifies only on a change", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToErrorToasts(listener);

    toast.error("Failed", { id: "save" });
    expect(errorToastShowing()).toBe(true);
    toast("Moved", { id: "moved" });
    toast.dismiss("moved");
    expect(listener).toHaveBeenCalledTimes(1);

    escape();
    expect(errorToastShowing()).toBe(false);
    toast.error("Failed", { id: "save" });
    toast.dismiss("save");
    expect(errorToastShowing()).toBe(false);
    toast.error("Failed", { id: "save" });
    toast.success("Saved", { id: "save" });
    expect(errorToastShowing()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(6);

    unsubscribe();
  });
});
