import { act, renderHook } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/test-utils/msw-server";
import { useMemberActions } from "@/components/ui/members/list/use-member-actions";
import { MemberIntentKind } from "@/components/ui/members/list/member-intent";
import { memberEntries } from "@/lib/members-list/people";
import { Role } from "@/types/user";
import { PERMISSION_DENIED_MESSAGE } from "@/types/general";
import { toast } from "@/lib/toast";
import { ORG, person } from "../../../../lib/members-list/fixtures";

vi.mock("@/site.config", () => ({
  siteConfig: {
    env: {
      backendServiceURL: "http://localhost:4000",
      backendApiVersion: "1.0.0-test",
    },
  },
}));

vi.mock("@/lib/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const ADA = memberEntries(
  [person("user-1", "Ada", "Lovelace", { email: "ada@example.com" })],
  [],
  ORG,
  "me"
).get("user-1")!;

const OK = () => HttpResponse.json({ status_code: 200, data: null });
const conflict = (body: Record<string, unknown>) => () =>
  HttpResponse.json(body, { status: 409 });
const forbidden = () => new HttpResponse("FORBIDDEN", { status: 403 }) as Response;
const serverError = () => HttpResponse.json({}, { status: 500 });

const ARCHIVED = conflict({
  error: "organization_archived",
  message: "This organization is archived.",
  status_code: 409,
});
const ARCHIVED_COPY = "This organization is archived · It can't be changed";

const LAST_ADMIN_BODY = {
  details: { organization_id: ORG },
  error: "last_organization_admin",
  message:
    "This user is the only admin of this organization. Grant another member the Admin role first.",
  status_code: 409,
};
const LAST_ADMIN_COPY =
  "They're this organization's only admin · Make someone else an admin first";

function renderActions() {
  const onRefresh = vi.fn();
  const open = vi.fn();
  const { result } = renderHook(() => useMemberActions(ORG, onRefresh, open));
  return { result, onRefresh, open };
}

function captureRolePuts(response: () => Response) {
  const bodies: unknown[] = [];
  const urls: string[] = [];
  server.use(
    http.put("*/organizations/:organizationId/users/:userId/role", async ({ request }) => {
      urls.push(new URL(request.url).pathname);
      bodies.push(await request.json());
      return response();
    })
  );
  return { bodies, urls };
}

/** Records both DELETEs, so removing the account instead of the membership shows. */
function captureDeletes(membership: () => Response, account: () => Response = OK) {
  const roleCalls: string[] = [];
  const accountCalls: string[] = [];
  server.use(
    http.delete("*/organizations/:organizationId/users/:userId/role", ({ request }) => {
      roleCalls.push(request.url);
      return membership();
    }),
    http.delete("*/organizations/:organizationId/users/:userId", ({ request }) => {
      accountCalls.push(request.url);
      return account();
    })
  );
  return { roleCalls, accountCalls };
}

function captureResends(response: () => Response) {
  const urls: string[] = [];
  server.use(
    http.post("*/organizations/:organizationId/users/:userId/resend-invite", ({ request }) => {
      urls.push(new URL(request.url).pathname);
      return response();
    })
  );
  return urls;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("useMemberActions – changeRole", () => {
  it("promoting issues one PUT of Admin to the membership sub-route", async () => {
    const { bodies, urls } = captureRolePuts(OK);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.Admin));

    expect(bodies).toEqual([{ role: "Admin" }]);
    expect(urls).toEqual(["/organizations/org-1/users/user-1/role"]);
  });

  it("demoting issues one PUT of User", async () => {
    const { bodies } = captureRolePuts(OK);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.User));

    expect(bodies).toEqual([{ role: "User" }]);
  });

  it("issues one PUT when called twice for the same person", async () => {
    const { bodies } = captureRolePuts(OK);
    const { result } = renderActions();

    await act(() =>
      Promise.all([
        result.current.changeRole(ADA, Role.Admin),
        result.current.changeRole(ADA, Role.Admin),
      ])
    );

    expect(bodies).toHaveLength(1);
  });

  it("is pending for that person only while the PUT is in flight", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.put("*/organizations/:organizationId/users/:userId/role", async () => {
        await gate;
        return OK();
      })
    );
    const { result } = renderActions();

    let done = Promise.resolve();
    act(() => {
      done = result.current.changeRole(ADA, Role.Admin);
    });

    expect(result.current.rolePending(ADA.id)).toBe(true);
    expect(result.current.rolePending("user-2")).toBe(false);

    release();
    await act(() => done);
    expect(result.current.rolePending(ADA.id)).toBe(false);
  });

  it("toasts the new role by name after a promotion", async () => {
    captureRolePuts(OK);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.Admin));

    expect(toast.success).toHaveBeenCalledWith("Ada Lovelace is now an organization Admin");
  });

  it("toasts the new role by name after a demotion", async () => {
    captureRolePuts(OK);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.User));

    expect(toast.success).toHaveBeenCalledWith("Ada Lovelace is no longer an organization Admin");
  });

  it("toasts the last-admin 409 with our copy", async () => {
    captureRolePuts(conflict(LAST_ADMIN_BODY));
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.User));

    expect(toast.error).toHaveBeenCalledExactlyOnceWith(LAST_ADMIN_COPY);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("keys the last-admin refusal off the slug, not the message prose", async () => {
    const lorem = "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";
    captureRolePuts(conflict({ ...LAST_ADMIN_BODY, message: lorem }));
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.User));

    expect(toast.error).toHaveBeenCalledExactlyOnceWith(LAST_ADMIN_COPY);
  });

  it("toasts the archived-organization 409 with our copy", async () => {
    captureRolePuts(ARCHIVED);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.Admin));

    expect(toast.error).toHaveBeenCalledExactlyOnceWith(ARCHIVED_COPY);
  });

  it("reports a bare-string 403 as a permission error", async () => {
    captureRolePuts(forbidden);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.Admin));

    expect(toast.error).toHaveBeenCalledWith(PERMISSION_DENIED_MESSAGE);
  });

  it("falls back to the generic message for other errors", async () => {
    captureRolePuts(serverError);
    const { result } = renderActions();

    await act(() => result.current.changeRole(ADA, Role.Admin));

    expect(toast.error).toHaveBeenCalledWith("Error changing member role");
  });
});

describe("useMemberActions – removeFromOrganization", () => {
  it("deletes the membership sub-route, never the account, and resolves true", async () => {
    const { roleCalls, accountCalls } = captureDeletes(OK);
    const { result, onRefresh } = renderActions();

    let removed = false;
    await act(async () => {
      removed = await result.current.removeFromOrganization(ADA);
    });

    expect(removed).toBe(true);
    expect(roleCalls).toEqual(["http://localhost:4000/organizations/org-1/users/user-1/role"]);
    expect(accountCalls).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith("Ada Lovelace removed from this organization");
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["the last-admin conflict", conflict(LAST_ADMIN_BODY), LAST_ADMIN_COPY],
    ["the archived conflict", ARCHIVED, ARCHIVED_COPY],
    ["a 403", forbidden, PERMISSION_DENIED_MESSAGE],
    ["other errors", serverError, "Error removing member from this organization"],
  ])("toasts %s and resolves false", async (_, response, copy) => {
    captureDeletes(response);
    const { result, onRefresh } = renderActions();

    let removed = true;
    await act(async () => {
      removed = await result.current.removeFromOrganization(ADA);
    });

    expect(removed).toBe(false);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(copy);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("useMemberActions – deleteAccount", () => {
  async function deleteAda(account: () => Response) {
    const calls = captureDeletes(OK, account);
    const rendered = renderActions();
    let deleted = true;
    await act(async () => {
      deleted = await rendered.result.current.deleteAccount(ADA);
    });
    return { ...rendered, ...calls, deleted };
  }

  it("deletes the account, toasts and refreshes", async () => {
    const { deleted, accountCalls, roleCalls, onRefresh } = await deleteAda(OK);

    expect(deleted).toBe(true);
    expect(accountCalls).toEqual(["http://localhost:4000/organizations/org-1/users/user-1"]);
    expect(roleCalls).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith("Member deleted");
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("offers removal when the account has coaching history", async () => {
    const { deleted, open, onRefresh } = await deleteAda(
      conflict({
        error: "conflict",
        details: { reason: "user_has_coaching_history", user_id: "user-1", relationship_count: 1 },
      })
    );

    expect(deleted).toBe(false);
    expect(onRefresh).not.toHaveBeenCalled();
    const [message, options] = vi.mocked(toast.error).mock.calls[0];
    expect(message).toBe(
      "Ada Lovelace has coaching history · Remove them from this organization instead"
    );
    const { action } = options as { action: { label: string; onClick: () => void } };
    expect(action.label).toBe("Remove from organization");

    action.onClick();
    expect(open).toHaveBeenCalledExactlyOnceWith({
      kind: MemberIntentKind.Remove,
      personId: "user-1",
    });
  });

  it.each([
    [
      "the multiple-organizations conflict",
      conflict({ error: "user_belongs_to_multiple_organizations" }),
      "They belong to other organizations · Remove them from this one instead",
    ],
    ["the archived conflict", ARCHIVED, ARCHIVED_COPY],
    ["a 403", forbidden, PERMISSION_DENIED_MESSAGE],
    ["other errors", serverError, "Error deleting member"],
  ])("toasts %s and resolves false", async (_, response, copy) => {
    const { deleted, onRefresh } = await deleteAda(response);

    expect(deleted).toBe(false);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(copy);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("useMemberActions – resendInvite", () => {
  it("toasts the email it was resent to and refreshes", async () => {
    const urls = captureResends(OK);
    const { result, onRefresh } = renderActions();

    await act(() => result.current.resendInvite(ADA));

    expect(urls).toEqual(["/organizations/org-1/users/user-1/resend-invite"]);
    expect(toast.success).toHaveBeenCalledWith("Invitation resent to ada@example.com");
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("shows the permission-denied toast on a 403", async () => {
    captureResends(forbidden);
    const { result } = renderActions();

    await act(() => result.current.resendInvite(ADA));

    expect(toast.error).toHaveBeenCalledWith(PERMISSION_DENIED_MESSAGE);
  });

  it("falls back to the generic message for other errors", async () => {
    captureResends(serverError);
    const { result } = renderActions();

    await act(() => result.current.resendInvite(ADA));

    expect(toast.error).toHaveBeenCalledWith("Couldn't resend the invitation");
  });
});
