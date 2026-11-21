// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilmBackdrop } from "../../src/components/FilmBackdrop";
import { LOOPS } from "../../src/lib/film";

function reducedMotion(on: boolean) {
  window.matchMedia = vi.fn((q: string) => ({ matches: on && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
}

afterEach(() => vi.restoreAllMocks());

describe("FilmBackdrop", () => {
  it("offers a set of loops, all with a credit", () => {
    expect(LOOPS.length).toBeGreaterThanOrEqual(5);
    expect(LOOPS.every((l) => l.credit.length > 0)).toBe(true);
  });

  it("plays the loop picked at random, muted and looping, with a WebM and an MP4 source", () => {
    reducedMotion(false);
    const { container } = render(<FilmBackdrop random={() => 0.99} />);
    const last = LOOPS[LOOPS.length - 1]!;
    const video = container.querySelector("video")!;
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.getAttribute("poster")).toBe(`/film/${last.id}.jpg`);
    expect([...video.querySelectorAll("source")].map((s) => s.getAttribute("src"))).toEqual([`/film/${last.id}.webm`, `/film/${last.id}.mp4`]);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("shows a still instead of moving film when the visitor prefers reduced motion", () => {
    reducedMotion(true);
    const { container } = render(<FilmBackdrop random={() => 0} />);
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(`/film/${LOOPS[0]!.id}.jpg`);
  });

  it("credits the film it shows", () => {
    reducedMotion(false);
    const { getByText } = render(<FilmBackdrop random={() => 0} />);
    expect(getByText(LOOPS[0]!.credit)).toBeInTheDocument();
  });
});

describe("film credits", () => {
  it("names author and licence for every CC BY loop and links each source (all but the site author's own)", () => {
    for (const l of LOOPS) {
      if (!l.credit.includes("the site's author")) expect(l.href).toMatch(/^https:\/\//);
      if (/CC BY/.test(l.credit)) expect(l.credit.split(" · ").length).toBeGreaterThanOrEqual(3);
    }
  });

  it("includes the swan, from the site author's own photograph, credited without a link", () => {
    reducedMotion(false);
    const i = LOOPS.findIndex((l) => l.id === "swan");
    expect(i).toBeGreaterThanOrEqual(0);
    const { getByText } = render(<FilmBackdrop random={() => (i + 0.5) / LOOPS.length} />);
    const credit = getByText(/Swan on the lake/);
    expect(credit.closest("a")).toBeNull();
  });

  it("includes the blurred-motion study, also the site author's own, credited without a link", () => {
    reducedMotion(false);
    const i = LOOPS.findIndex((l) => l.id === "blur");
    expect(i).toBeGreaterThanOrEqual(0);
    const { getByText } = render(<FilmBackdrop random={() => (i + 0.5) / LOOPS.length} />);
    expect(getByText(/In motion · photograph by the site's author/).closest("a")).toBeNull();
  });
});
