import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { installMatchMedia, resetPhone } from "./phone";

installMatchMedia();

// Testing Library only auto-cleans with vitest globals; do it explicitly for jsdom tests.
afterEach(async () => {
  if (typeof document === "undefined") return;
  const { cleanup } = await import("@testing-library/react");
  cleanup();
  resetPhone();
});
