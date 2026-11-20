import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanArticle, findArticle } from "../../worker/wikipedia";
import { routeFetch } from "./fakes";

const fx = (n: string) => readFileSync(`test/fixtures/${n}`, "utf8");
const ARTICLE = JSON.parse(fx("wiki-extract-heaven.json")).query.pages[0].extract as string;

describe("cleanArticle", () => {
  it("drops list sections: track listing, personnel, charts, certifications, references, links", () => {
    const text = cleanArticle(ARTICLE);
    for (const h of ["Track listing", "Personnel", "Charts", "Certifications", "References", "External links"]) {
      expect(text).not.toContain(`== ${h} ==`);
    }
  });

  it("keeps the prose: the lead, every story section and their subsections", () => {
    const text = cleanArticle(ARTICLE);
    expect(text.startsWith("Heaven or Las Vegas is the sixth studio album")).toBe(true);
    for (const h of ["Background", "Recording and production", "Songwriting", "Release and artwork", "Legacy", "Recognition"]) {
      expect(text).toContain(`= ${h} =`);
    }
  });

  it("drops a list section's own subsections too, but not the next prose section", () => {
    const text = cleanArticle("Lead sentence here.\n\n== Charts ==\n\n=== Weekly charts ===\nUK 7\n\n== Legacy ==\nStill loved.");
    expect(text).not.toContain("Weekly charts");
    expect(text).not.toContain("UK 7");
    expect(text).toContain("Still loved.");
  });

  it("is what findArticle hands to the model", async () => {
    const f = routeFetch([
      [/rest\.php\/v1\/search\/page/, () => new Response(fx("wiki-search-heaven.json"))],
      [/action=query/, () => new Response(fx("wiki-extract-heaven.json"))],
    ]);
    const a = await findArticle("Cocteau Twins", "Heaven Or Las Vegas", f);
    expect(a!.text).not.toContain("== Track listing ==");
    expect(a!.text).toContain("== Background ==");
  });
});
