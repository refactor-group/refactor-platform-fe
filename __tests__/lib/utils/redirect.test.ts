import { describe, expect, it } from "vitest";
import { sanitizeCallbackUrl } from "@/lib/utils/redirect";

const BASE = "https://app.test";

describe("sanitizeCallbackUrl", () => {
  it.each([
    ["/dashboard?session_request=1", "/dashboard?session_request=1"],
    ["%2Factions%3Ffilter%3Ddue%23top", "/actions?filter=due#top"],
    ["https://app.test/actions", "/actions"],
    ["/actions//older", "/actions//older"],
  ])("keeps %s, on this site", (url, path) => {
    expect(sanitizeCallbackUrl(url, BASE)).toBe(path);
  });

  it.each([
    "https://other.test/x",
    "//other.test/x",
    "/\\other.test/x",
    "/.//other.test/x",
    "/a/..//other.test/x",
    "/.\\/other.test/x",
    "%2F.%2F%2Fother.test",
    "https://app.test//other.test/x",
    "javascript:alert(1)",
    "/",
    "%",
    null,
  ])("rejects %s", (url) => {
    expect(sanitizeCallbackUrl(url, BASE)).toBeNull();
  });
});
