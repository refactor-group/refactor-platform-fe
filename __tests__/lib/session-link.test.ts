import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyCoachingSessionLinkWithToast } from "@/lib/session-link";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

describe("copyCoachingSessionLinkWithToast", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("copies the session's link and says so", async () => {
    writeText.mockResolvedValue(undefined);
    await copyCoachingSessionLinkWithToast("session-1");
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/coaching-sessions/session-1`);
    expect(toast).toHaveBeenCalledWith("Session link copied");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows an error toast without throwing when the copy fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    writeText.mockRejectedValue(new Error("denied"));
    await expect(copyCoachingSessionLinkWithToast("session-1")).resolves.toBeUndefined();
    expect(toast.error).toHaveBeenCalledWith("Couldn't copy the session link");
    expect(toast).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });
});
