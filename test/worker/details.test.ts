import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const body = readFileSync("test/fixtures/discogs-138667.json", "utf8");

describe("GET /api/details/:releaseId", () => {
  it("returns genres, styles and release date and sends the token", async () => {
    let auth = "";
    const fetchFn = routeFetch([[/api\.discogs\.com\/releases\/138667/, () => new Response(body)]]);
    const app = createApp({
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        auth = new Headers(init?.headers).get("authorization") ?? "";
        return fetchFn(input);
      }) as typeof fetch,
    });
    const res = await app.request("/api/details/138667", {}, fakeEnv({ DISCOGS_TOKEN: "tok" }));
    expect(await res.json()).toEqual({
      status: "ok",
      data: { genres: ["Electronic", "Rock"], styles: ["Dream Pop", "Ethereal"], released: "1990-09-17" },
    });
    expect(auth).toBe("Discogs token=tok");
  });

  it("rejects a non-numeric id", async () => {
    const res = await createApp({ fetch: routeFetch([]) }).request("/api/details/abc", {}, fakeEnv());
    expect(res.status).toBe(400);
  });

  it("reports an error when Discogs fails", async () => {
    const fetchFn = routeFetch([[/discogs/, () => new Response("", { status: 500 })]]);
    const res = await createApp({ fetch: fetchFn }).request("/api/details/1", {}, fakeEnv());
    expect(await res.json()).toEqual({ status: "error" });
  });
});
