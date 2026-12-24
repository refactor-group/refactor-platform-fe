import { act, renderHook } from "@testing-library/react";
import { errAsync } from "neverthrow";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSendRequest } from "@/lib/hooks/use-send-request";
import { RequestAction } from "@/lib/request-sending";
import { toast } from "@/lib/toast";
import { EntityApiError } from "@/types/entity-api-error";
import { None } from "@/types/option";

vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/hooks/use-not-a-member-toast", () => ({ useNotAMemberToast: () => vi.fn() }));

const archived = new EntityApiError(
  "POST",
  "/x",
  Object.assign(new Error("no"), {
    isAxiosError: true,
    response: { status: 409, data: { error: "organization_archived" } },
  })
);
const rules = {
  noun: "request",
  failureOf: () => "other",
  messageFor: () => "Try again",
  closeOn: new Set<string>(),
  refreshOn: new Set<string>(),
};

beforeEach(() => vi.clearAllMocks());

describe("useSendRequest", () => {
  it.each(Object.values(RequestAction))("says the organization is archived, once, and closes (%s)", async (action) => {
    const [refresh, onClose, onSent, onRefused] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const { result } = renderHook(() => useSendRequest(rules, { nameOf: () => None, refresh, onClose, onRefused }));
    await act(async () => result.current.send(action, () => errAsync(archived), onSent));
    expect(vi.mocked(toast.error).mock.calls).toEqual([["This organization is archived · It can't be changed"]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onSent).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
    expect(result.current.sending).toEqual(None);
  });
});
