import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("static headers", () => {
  it("marks /s/* pages noindex", () =>
    expect(readFileSync("public/_headers", "utf8")).toMatch(/^\/s\/\*\n\s+X-Robots-Tag: noindex$/m));
});
