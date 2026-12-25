import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const BASE = "https://app.test";

const redirectOf = async (path: string, signedIn: boolean) => {
  const headers = signedIn ? { cookie: "id=session" } : undefined;
  const response = await proxy(new NextRequest(new URL(path, BASE), { headers }));
  return response.headers.get("location");
};
const signInFor = (path: string) => `/?callbackUrl=${encodeURIComponent(path)}`;

describe("proxy", () => {
  it.each([
    ["the page it names", signInFor("/coaching-sessions/1?tab=notes"), "/coaching-sessions/1?tab=notes"],
    ["the dashboard when it names none", "/", "/dashboard"],
    ["the dashboard when it names another site", signInFor("https://other.test/x"), "/dashboard"],
    ["the dashboard when it names another site after //", signInFor("//other.test/x"), "/dashboard"],
    ["the dashboard when it names itself", signInFor("/"), "/dashboard"],
  ])("sends a signed-in visit to the sign-in page to %s", async (_, from, to) => {
    expect(await redirectOf(from, true)).toBe(BASE + to);
  });

  it("leaves a signed-out visit to the sign-in page alone", async () => {
    expect(await redirectOf(signInFor("/members"), false)).toBeNull();
  });

  it("sends a signed-out visit to sign in, then back", async () => {
    expect(await redirectOf("/dashboard?session_request=1", false)).toBe(
      BASE + signInFor("/dashboard?session_request=1")
    );
  });
});
