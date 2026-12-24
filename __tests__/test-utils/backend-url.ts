import { vi } from "vitest";

// Gives the reads a real address, so MSW answers them. Import it first.
vi.mock("@/site.config", async (importOriginal) => {
  const { siteConfig, ...rest } = await importOriginal<typeof import("@/site.config")>();
  return { ...rest, siteConfig: { ...siteConfig, env: { ...siteConfig.env, backendServiceURL: "http://localhost:4000" } } };
});
