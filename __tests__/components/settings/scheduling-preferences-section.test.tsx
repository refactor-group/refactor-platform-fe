import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SchedulingPreferencesSection } from "@/components/ui/settings/scheduling-preferences-section";
import { EntityApiError } from "@/types/general";
import { createMockUser } from "../../test-utils";

const AUTOSAVE_DEBOUNCE_MS = 400;

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  }),
}));

const mockAuthStore = vi.fn();
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector(mockAuthStore()),
}));

const mockUpdate = vi.fn();
const mockRefresh = vi.fn();
let mockUserState = {
  user: createMockUser(),
  isLoading: false,
  isError: undefined,
  refresh: mockRefresh,
};

vi.mock("@/lib/api/users", () => ({
  useUser: () => mockUserState,
  useUserPreferencesMutation: () => ({
    update: mockUpdate,
    isLoading: false,
  }),
}));

function makeApiError(status: number, data: unknown): EntityApiError {
  const axiosLikeError = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, statusText: "Error", data },
  });
  return new EntityApiError("PUT", "/users/user-1", axiosLikeError);
}

describe("SchedulingPreferencesSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockUserState = {
      user: createMockUser({
        id: "user-1",
        default_coaching_session_duration_minutes: 75,
      }),
      isLoading: false,
      isError: undefined,
      refresh: mockRefresh,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("auth gating", () => {
    it("does not render the section for non-coaches", () => {
      mockAuthStore.mockReturnValue({ isACoach: false, canScheduleSessions: false, userId: "user-1" });
      const { container } = render(<SchedulingPreferencesSection />);
      expect(container.innerHTML).toBe("");
    });
  });

  describe("auto-save behavior", () => {
    beforeEach(() => {
      mockAuthStore.mockReturnValue({ isACoach: true, canScheduleSessions: true, userId: "user-1" });
    });

    it("calls useUserMutation().update with the new value after the debounce window", async () => {
      mockUpdate.mockResolvedValue(undefined);
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "45" } });

      // Before the debounce elapses, no save has fired.
      expect(mockUpdate).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });

      expect(mockUpdate).toHaveBeenCalledTimes(1);
      const [calledId, calledPayload] = mockUpdate.mock.calls[0];
      expect(calledId).toBe("user-1");
      expect(calledPayload).toEqual({ default_coaching_session_duration_minutes: 45 });
    });

    it("coalesces rapid changes into a single PUT (debounce)", async () => {
      mockUpdate.mockResolvedValue(undefined);
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "30" } });
      fireEvent.change(numericInput, { target: { value: "45" } });
      fireEvent.change(numericInput, { target: { value: "60" } });

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });

      // Only the last value should be saved — the earlier timers are
      // canceled by the useEffect cleanup.
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(
        mockUpdate.mock.calls[0][1].default_coaching_session_duration_minutes
      ).toBe(60);
    });

    it("does not save when the value is invalid (validation gate)", async () => {
      mockUpdate.mockResolvedValue(undefined);
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "999" } });

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });

      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("shows our duration copy, not the BE's validation_error message, on 422", async () => {
      mockUpdate.mockRejectedValue(
        makeApiError(422, {
          status_code: 422,
          error: "validation_error",
          message:
            "default_coaching_session_duration_minutes must be between 1 and 480 (got 999)",
        })
      );
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "45" } });

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        await Promise.resolve();
      });

      expect(mockToastError).toHaveBeenCalledWith(
        "That length isn't allowed · Choose a different duration"
      );
      expect(mockToastError).not.toHaveBeenCalledWith(
        "default_coaching_session_duration_minutes must be between 1 and 480 (got 999)"
      );
    });

    it("shows the permission-denied toast on a 403", async () => {
      mockUpdate.mockRejectedValue(
        makeApiError(403, { status_code: 403, error: "forbidden" })
      );
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "45" } });

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        await Promise.resolve();
      });

      expect(mockToastError).toHaveBeenCalledWith(
        "You don't have permission to do that"
      );
    });

    it("shows a generic fallback toast on non-422 errors", async () => {
      mockUpdate.mockRejectedValue(
        makeApiError(503, { status_code: 503, error: "service_unavailable" })
      );
      render(<SchedulingPreferencesSection />);

      const numericInput = screen.getByRole("combobox", { name: /duration in minutes/i });
      fireEvent.change(numericInput, { target: { value: "45" } });

      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        await Promise.resolve();
      });

      expect(mockToastError).toHaveBeenCalledWith(
        "Couldn't save your preferences · Try again"
      );
    });
  });

  describe("working hours", () => {
    beforeEach(() => {
      mockUpdate.mockResolvedValue(undefined);
      mockAuthStore.mockReturnValue({ isACoach: true, canScheduleSessions: true, userId: "user-1" });
      mockUserState = {
        ...mockUserState,
        user: createMockUser({ id: "user-1", working_hours_start: "08:00", working_hours_end: "17:30" }),
      };
    });

    const start = () => screen.getByRole("combobox", { name: "Working hours start" });
    const end = () => screen.getByRole("combobox", { name: "Working hours end" });

    it("shows the saved hours on half-hour steps", () => {
      render(<SchedulingPreferencesSection />);
      expect(start()).toHaveValue("08:00");
      expect(end()).toHaveValue("17:30");
      expect(screen.getAllByRole("option", { name: "8:30 AM" }).length).toBeGreaterThan(0);
      expect(start().querySelectorAll("option")).toHaveLength(48);
    });

    it("saves both hours together after the debounce", async () => {
      render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "09:00" } });
      expect(mockUpdate).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mockUpdate.mock.calls[0][1]).toEqual({
        working_hours_start: "09:00",
        working_hours_end: "17:30",
      });
      expect(mockRefresh).toHaveBeenCalled();
    });

    it("sends a change once, even if the saved user comes back unchanged", async () => {
      // A refresh returns a new user object with the old values, as a server that ignored the change would.
      mockRefresh.mockImplementation(() => {
        mockUserState = { ...mockUserState, user: { ...mockUserState.user } };
      });
      const { rerender } = render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "09:00" } });
      for (let i = 0; i < 4; i += 1) {
        await act(async () => {
          vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        });
        rerender(<SchedulingPreferencesSection />);
      }
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });

    it("sends a change once when the saved user keeps its identity and the save effect reruns", async () => {
      // SWR keeps the same user object when the server returns identical data, while the save
      // hooks hand back new values each render, so the effect reruns with the draft still dirty.
      mockRefresh.mockReset();
      const { rerender } = render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "09:00" } });
      for (let i = 0; i < 4; i += 1) {
        await act(async () => {
          vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        });
        mockUserState = { ...mockUserState, refresh: vi.fn() };
        rerender(<SchedulingPreferencesSection />);
      }
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });

    it("doesn't send the same change again while the save is still settling", async () => {
      const pending = vi.fn(() => new Promise<void>(() => {}));
      mockUserState = { ...mockUserState, refresh: pending };
      const { rerender } = render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "09:00" } });
      for (let i = 0; i < 3; i += 1) {
        await act(async () => {
          vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        });
        mockUserState = { ...mockUserState, refresh: vi.fn(() => new Promise<void>(() => {})) };
        rerender(<SchedulingPreferencesSection />);
      }
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });

    it("a failed save shows the saved value again, and picking the same value retries", async () => {
      mockUpdate.mockRejectedValue(makeApiError(403, { status_code: 403, error: "forbidden" }));
      const { rerender } = render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "09:00" } });
      for (let i = 0; i < 4; i += 1) {
        await act(async () => {
          vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
        });
        mockUserState = { ...mockUserState, refresh: vi.fn() };
        rerender(<SchedulingPreferencesSection />);
      }
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mockToastError).toHaveBeenCalledTimes(1);
      expect(start()).toHaveValue("08:00");
      fireEvent.change(start(), { target: { value: "09:00" } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });
      expect(mockUpdate).toHaveBeenCalledTimes(2);
    });

    it("doesn't save when the start isn't before the end, and says why", async () => {
      render(<SchedulingPreferencesSection />);
      fireEvent.change(start(), { target: { value: "18:00" } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS * 2);
      });
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(screen.getByText("Start must be before end.")).toBeInTheDocument();
    });

    it("shows its own copy on a 422", async () => {
      mockUpdate.mockRejectedValueOnce(
        makeApiError(422, { status_code: 422, error: "validation_error", message: "working_hours_start must be before working_hours_end" })
      );
      render(<SchedulingPreferencesSection />);
      fireEvent.change(end(), { target: { value: "16:00" } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });
      expect(mockToastError).toHaveBeenCalledWith("Those hours didn't save · Start must be before end");
    });

    it("on a 422 for a save of both, blames neither field alone", async () => {
      mockUpdate.mockRejectedValueOnce(
        makeApiError(422, { status_code: 422, error: "validation_error", message: "out of range" })
      );
      render(<SchedulingPreferencesSection />);
      fireEvent.change(screen.getByRole("combobox", { name: /duration in minutes/i }), { target: { value: "45" } });
      fireEvent.change(end(), { target: { value: "16:00" } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });
      expect(mockUpdate.mock.calls[0][1]).toEqual({
        default_coaching_session_duration_minutes: 45,
        working_hours_start: "08:00",
        working_hours_end: "16:00",
      });
      expect(mockToastError).toHaveBeenCalledWith("Your preferences didn't save · Check the duration and hours");
    });

    it("shows newly saved values when the user is read again", () => {
      const { rerender } = render(<SchedulingPreferencesSection />);
      mockUserState = {
        ...mockUserState,
        user: createMockUser({ id: "user-1", working_hours_start: "10:00", working_hours_end: "17:30" }),
      };
      rerender(<SchedulingPreferencesSection />);
      expect(start()).toHaveValue("10:00");
    });

    it("keeps an unsaved edit when the user is read again", () => {
      const { rerender } = render(<SchedulingPreferencesSection />);
      fireEvent.change(end(), { target: { value: "16:00" } });
      mockUserState = {
        ...mockUserState,
        user: createMockUser({
          id: "user-1",
          default_coaching_session_duration_minutes: 30,
          working_hours_start: "08:00",
          working_hours_end: "17:30",
        }),
      };
      rerender(<SchedulingPreferencesSection />);
      expect(end()).toHaveValue("16:00");
    });
  });

  describe("reschedule notice", () => {
    beforeEach(() => {
      mockUpdate.mockResolvedValue(undefined);
      mockAuthStore.mockReturnValue({ isACoach: true, canScheduleSessions: true, userId: "user-1" });
    });

    const notice = () => screen.getByRole("combobox", { name: "Minimum notice" });
    const pick = async (hours: string) => {
      fireEvent.change(notice(), { target: { value: hours } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      });
    };

    it("shows the saved notice, even one that isn't a usual choice", () => {
      mockUserState = { ...mockUserState, user: createMockUser({ id: "user-1", reschedule_notice_hours: 36 }) };
      render(<SchedulingPreferencesSection />);
      expect(notice()).toHaveDisplayValue("36 hours");
    });

    it("is hidden from someone who schedules but coaches no one", () => {
      mockAuthStore.mockReturnValue({ isACoach: false, canScheduleSessions: true, userId: "user-1" });
      render(<SchedulingPreferencesSection />);
      expect(screen.getByRole("combobox", { name: "Working hours start" })).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Minimum notice" })).not.toBeInTheDocument();
    });

    it("saves only the notice, with no success toast", async () => {
      render(<SchedulingPreferencesSection />);
      await pick("48");
      expect(mockUpdate).toHaveBeenCalledExactlyOnceWith("user-1", { reschedule_notice_hours: 48 });
      expect(mockToastSuccess).not.toHaveBeenCalled();
    });

    it("saves while the hours are invalid, which stay as typed", async () => {
      render(<SchedulingPreferencesSection />);
      const start = screen.getByRole("combobox", { name: "Working hours start" });
      fireEvent.change(start, { target: { value: "18:00" } });
      await pick("48");
      expect(mockUpdate).toHaveBeenCalledExactlyOnceWith("user-1", { reschedule_notice_hours: 48 });
      expect(start).toHaveValue("18:00");
      expect(screen.getByText("Start must be before end.")).toBeInTheDocument();
    });

    it("isn't sent twice when invalid hours change while its save is settling", async () => {
      mockRefresh.mockReturnValueOnce(new Promise(() => {}));
      render(<SchedulingPreferencesSection />);
      const start = screen.getByRole("combobox", { name: "Working hours start" });
      fireEvent.change(start, { target: { value: "18:00" } });
      await pick("48");
      fireEvent.change(start, { target: { value: "19:00" } });
      await act(async () => {
        vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS * 2);
      });
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });

    it("saves None as zero hours", async () => {
      render(<SchedulingPreferencesSection />);
      expect(screen.getByRole("option", { name: "None" })).toHaveValue("0");
      await pick("0");
      expect(mockUpdate).toHaveBeenCalledExactlyOnceWith("user-1", { reschedule_notice_hours: 0 });
    });

    it("shows the saved notice again when a save fails, blaming no other field", async () => {
      mockUpdate.mockRejectedValue(
        makeApiError(422, { status_code: 422, error: "validation_error", message: "out of range" })
      );
      render(<SchedulingPreferencesSection />);
      await pick("48");
      expect(mockToastError).toHaveBeenCalledWith("Couldn't save your preferences · Try again");
      expect(notice()).toHaveDisplayValue("24 hours");
    });
  });
});
