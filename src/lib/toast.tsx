import type { LucideIcon } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { ToastActionsLayout, ToastPill, type ToastAction, type ToastKind } from "@/components/ui/toast-pill";
import { type Option, None, Some } from "@/types/option";

export { ToastActionsLayout };
export type { ToastAction, ToastKind };

type ToastId = string | number;
type ToastMessage = string;

export interface ToastOptions {
  id?: ToastId;
  /** Milliseconds; Infinity keeps the toast until dismissed. */
  duration?: number;
  action?: ToastAction;
  cancel?: ToastAction;
  /** Replaces the kind's leading icon. */
  icon?: LucideIcon;
  /** Defaults to Inline. */
  actionsLayout?: ToastActionsLayout;
  /** Runs once when the person closes the toast or its countdown ends; never on `toast.dismiss` or a replacement. */
  onDismiss?: () => void;
}

interface ShownToast {
  id: ToastId;
  kind: ToastKind;
  onDismiss: () => void;
}

const DEFAULT_DURATION_MS = 6000;
const noop = () => {};

let shown: ShownToast[] = [];
const errorListeners = new Set<() => void>();

export function errorToastShowing(): boolean {
  return shown.some((toast) => toast.kind === "error");
}

export function subscribeToErrorToasts(listener: () => void): () => void {
  errorListeners.add(listener);
  return () => {
    errorListeners.delete(listener);
  };
}

const setShown = (next: ShownToast[]) => {
  const wasShowingError = errorToastShowing();
  shown = next;
  if (errorToastShowing() !== wasShowingError) errorListeners.forEach((listener) => listener());
};

const without = (id: ToastId) => shown.filter((toast) => toast.id !== id);

const fromOptional = <T,>(value: T | undefined): Option<T> =>
  value === undefined ? None : Some(value);

const countdownFor = (kind: ToastKind, duration: number | undefined): Option<number> => {
  if (kind === "loading") return None;
  const ms = duration ?? DEFAULT_DURATION_MS;
  return Number.isFinite(ms) ? Some(ms) : None;
};

function dismiss(id?: ToastId): void {
  setShown(id === undefined ? [] : without(id));
  sonnerToast.dismiss(id);
}

/** The person closed the toast. */
function close(id: ToastId): void {
  const closing = shown.find((toast) => toast.id === id);
  dismiss(id);
  closing?.onDismiss();
}

function show(kind: ToastKind, message: ToastMessage, options: ToastOptions = {}): ToastId {
  const id = sonnerToast.custom(
    (toastId) => (
      <ToastPill
        kind={kind}
        message={message}
        icon={fromOptional(options.icon)}
        durationMs={countdownFor(kind, options.duration)}
        action={fromOptional(options.action)}
        cancel={fromOptional(options.cancel)}
        actionsLayout={options.actionsLayout ?? ToastActionsLayout.Inline}
        onDismiss={() => close(toastId)}
      />
    ),
    { id: options.id, duration: Infinity }
  );
  const record = { id, kind, onDismiss: options.onDismiss ?? noop };
  // A re-show keeps its place, so Escape still closes the newest toast.
  const replaced = shown.some((toast) => toast.id === id);
  setShown(replaced ? shown.map((toast) => (toast.id === id ? record : toast)) : [...shown, record]);
  return id;
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** Dismisses the newest toast on Escape; returns whether it did. */
export function handleToastEscape(event: KeyboardEvent): boolean {
  const newest = shown.at(-1);
  // A Radix layer that already handled this Escape calls preventDefault; a field owns its own Escape.
  if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target) || newest === undefined) return false;
  close(newest.id);
  return true;
}

type ToastFn = (message: ToastMessage, options?: ToastOptions) => ToastId;

export const toast: ToastFn & {
  success: ToastFn;
  error: ToastFn;
  info: ToastFn;
  warning: ToastFn;
  loading: ToastFn;
  dismiss: (id?: ToastId) => void;
} = Object.assign((message: ToastMessage, options?: ToastOptions) => show("neutral", message, options), {
  success: (message: ToastMessage, options?: ToastOptions) => show("success", message, options),
  error: (message: ToastMessage, options?: ToastOptions) => show("error", message, options),
  info: (message: ToastMessage, options?: ToastOptions) => show("info", message, options),
  warning: (message: ToastMessage, options?: ToastOptions) => show("warning", message, options),
  loading: (message: ToastMessage, options?: ToastOptions) => show("loading", message, options),
  dismiss,
});
