import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("fonts", () => {
  it("are not loaded from Google: no request to Google leaves the visitor's browser", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).not.toMatch(/googleapis|gstatic/);
  });

  it("are bundled with the site: Space Grotesk 400 and 500, and Space Mono", () => {
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toContain('import "@fontsource/space-grotesk/400.css"');
    expect(main).toContain('import "@fontsource/space-grotesk/500.css"');
    expect(main).toContain('import "@fontsource/space-mono/400.css"');
  });
});
