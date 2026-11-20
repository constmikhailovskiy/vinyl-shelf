# Mobile Crate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Vinyl Shelf good on a phone. Add a crate view to flip through records, a record page that opens
with the sleeve and the vinyl sliding out, and phone layouts for spines, grid, toolbar and landing.

**Architecture:**
- A `useIsPhone()` hook (viewport ≤ 640 px) decides which views the shelf offers and which record header it
  draws.
- Crate order and stack geometry are pure functions in `src/lib/crate.ts`, so they can be tested without
  layout. `CrateView` only renders and handles gestures.
- Every animation is CSS in `src/theme.css` and is switched off under `prefers-reduced-motion`.

**Tech Stack:** React 18, react-router-dom 6, plain CSS, Vitest + jsdom + Testing Library. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-20-mobile-crate-design.md`. The prototype is the "Crate + sleeve —
prototype" board on the design canvas (`MCrateFlow.dc.html`).

## Global Constraints

- Phone means viewport width ≤ 640 px. Above that, nothing visible changes.
- No new dependencies: no gesture or animation library.
- The phone's view preference lives in `localStorage` key `vs:view:phone` (values `crate | spines | grid`,
  default `crate`). The desktop key `vs:view` is untouched by the phone.
- The crate position lives in `sessionStorage` key `vs:crate` (an album id).
- Swipe threshold: 30 px vertical. Crate transitions 450 ms; sleeve 550 ms; vinyl 800 ms starting at 280 ms.
- Touch targets ≥ 44 px. Crate step buttons are 46 px, with `aria-label` "Previous record" and "Next record".
- At most 5 crate covers in the DOM at once.
- `prefers-reduced-motion: reduce` turns off every new animation and transition.
- Storage access is wrapped in try/catch, as in `Shelf.tsx` (`readPref`, `writePref`).
- Copy, exactly:
  - "Crate" (view button)
  - "Swipe up · tap to open" (crate hint)
  - "Open record →" (crate link)
  - "Tap again to open" (pulled-out spine)
  - "← Crate" and "← Back to shelf" (back links)
  - "swipe →" (spine row hint)

## Review Focus

1. **Search narrows the list while the crate is deep in it.** The front record must clamp to the new list, never
   blank. Test in Task 2 (`startIndex`) and Task 3.
2. **The remembered crate record was removed, or is filtered out.** The crate starts at the first record. Test in
   Task 2.
3. **The phone is rotated or the window resized across 640 px.** The view and the record header switch live,
   and both stored preferences survive. Test in Task 1.
4. **A record with no cover in the crate or the sleeve.** It shows a colour tile (from `colorFromString`), never a
   broken image. Tests in Tasks 3 and 4.
5. **A shelf of one record.** Both crate step buttons are disabled, and swiping does nothing. Test in Task 3.

---

### Task 1: Phone detection and the phone view switch

**Files:**
- Create: `src/lib/useIsPhone.ts`
- Modify: `src/components/Shelf.tsx` (view state, segmented buttons, render branch)
- Modify: `test/setup.ts` (a `matchMedia` stub that tests can control)
- Test: `test/ui/phone.test.tsx`

**Interfaces:**
- Produces:
  - `useIsPhone(): boolean`
  - `PHONE_QUERY = "(max-width: 640px)"`
  - In `test/setup.ts`: `setPhone(on: boolean)`, which flips the stubbed `matchMedia` and fires `change`
    listeners.
  - `type View = "spines" | "grid" | "crate"`, exported from `Shelf.tsx`.
- Consumes: nothing new.

- [ ] **Step 1: Add the `matchMedia` stub to `test/setup.ts`**

Back `window.matchMedia` with a module-level flag. It returns `{ matches, media, addEventListener("change", fn),
removeEventListener }`. Export `setPhone(on)`, which sets the flag and calls every registered listener with
`{ matches: on }` inside `act()`. Reset the flag to `false` in the existing `afterEach`.

- [ ] **Step 2: Write the failing tests in `test/ui/phone.test.tsx`**

```tsx
it("offers Crate only on a phone and opens the shelf in it", () => {
  setPhone(true); renderShelf();
  expect(screen.getByRole("button", { name: "Crate" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByTestId("crate-view")).toBeInTheDocument();
});
it("keeps the phone choice apart from the desktop one", async () => {
  localStorage.setItem("vs:view", "grid");
  setPhone(true); renderShelf();
  await userEvent.click(screen.getByRole("button", { name: "Spines" }));
  expect(localStorage.getItem("vs:view:phone")).toBe("spines");
  expect(localStorage.getItem("vs:view")).toBe("grid");
});
it("has no Crate button on desktop", () => {
  setPhone(false); renderShelf();
  expect(screen.queryByRole("button", { name: "Crate" })).toBeNull();
});
it("switches live when the window crosses 640 px", () => {
  setPhone(false); renderShelf();
  expect(screen.getByTestId("spines-view")).toBeInTheDocument();
  setPhone(true);
  expect(screen.getByTestId("crate-view")).toBeInTheDocument();
  setPhone(false);
  expect(screen.getByTestId("spines-view")).toBeInTheDocument();
});
```

`renderShelf` is the same helper as in `test/ui/shelf.test.tsx`: the fixture collection inside a `MemoryRouter`.
Until Task 3, use a placeholder `<div data-testid="crate-view" />`, so this task stays self-contained.

- [ ] **Step 3: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/phone.test.tsx`
Expected: FAIL. No "Crate" button, and `useIsPhone` doesn't exist yet.

- [ ] **Step 4: Implement**

- `useIsPhone` uses `useSyncExternalStore` over `matchMedia(PHONE_QUERY)`. The server snapshot is `false`.
- In `ShelfView`, keep two states: `deskView` from `vs:view` (`spines | grid`) and `phoneView` from
  `vs:view:phone` (`crate | spines | grid`, default `crate`).
- The effective view is `isPhone ? phoneView : deskView`. `pick` writes to the key that belongs to the current
  device.
- Render the Crate button only when `isPhone`.

- [ ] **Step 5: Run the whole suite**

Run: `pnpm test && pnpm typecheck`
Expected: all pass, including the existing shelf tests, since the stub defaults to desktop.

- [ ] **Step 6: Commit**

```bash
git add src/lib/useIsPhone.ts src/components/Shelf.tsx test/setup.ts test/ui/phone.test.tsx
git commit -m "feat: phone detection and a separate phone view preference"
```

### Task 2: Crate model (pure functions)

**Files:**
- Create: `src/lib/crate.ts`
- Test: `test/lib/crate.test.ts`

**Interfaces:**
- Consumes: `Group` from `src/lib/group.ts`.
- Produces:
  - `interface CrateItem { album: Album; group: string }`
  - `crateOrder(groups: Group[]): CrateItem[]`: the groups flattened in display order.
  - `startIndex(order: CrateItem[], rememberedId: string | null): number`: the index of the remembered id, or 0.
  - `clampIndex(i: number, n: number): number`: kept within 0…n−1; returns 0 when n = 0.
  - `interface Slot { index: number; offset: number; width: number; top: number; left: number; dim: number;
    opacity: number; z: number }`
  - `stackSlots(current: number, n: number): Slot[]`: only offsets −1…3 that exist.
    - Offset `o` ≥ 0: `width = 330 − 18·o`, `top = 132 − 34·o`, `left = (390 − width) / 2`,
      `dim = 1 − 0.2·o`, `opacity = 1`, `z = 10 − o`.
    - Offset −1 (just left): `width = 330`, `top = −380`, `opacity = 0`, `z = 20`.
    - These are the prototype's numbers. CSS centres the stack, so `left` is relative to a 390-px-wide box.

- [ ] **Step 1: Write the failing tests**

```ts
it("walks the groups in display order", () => {
  const order = crateOrder(groupAlbums(albums, "label"));
  expect(order).toHaveLength(150);
  expect(order[0]!.group).toBe("4AD");
  expect(order[12]!.group).not.toBe("4AD");
});
it("starts at the remembered record, or at the first one if it is gone", () => {
  const order = crateOrder(groupAlbums(albums, "label"));
  expect(startIndex(order, order[7]!.album.id)).toBe(7);
  expect(startIndex(order, "discogs:does-not-exist")).toBe(0);
  expect(startIndex(order, null)).toBe(0);
});
it("clamps into the list, including an empty one", () => {
  expect(clampIndex(9, 3)).toBe(2);
  expect(clampIndex(-1, 3)).toBe(0);
  expect(clampIndex(4, 0)).toBe(0);
});
it("keeps at most five covers: the one that left, the front and three behind", () => {
  expect(stackSlots(5, 150).map((s) => s.offset)).toEqual([-1, 0, 1, 2, 3]);
  expect(stackSlots(0, 2).map((s) => s.offset)).toEqual([0, 1]);
  const front = stackSlots(0, 4).find((s) => s.offset === 0)!;
  expect(front).toMatchObject({ width: 330, top: 132, left: 30, dim: 1, z: 10 });
  expect(stackSlots(0, 4).find((s) => s.offset === 3)!).toMatchObject({ width: 276, top: 30, dim: 0.4 });
});
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/lib/crate.test.ts`
Expected: FAIL, because the module is not found.

- [ ] **Step 3: Implement `src/lib/crate.ts`**

The signatures above are the whole module. Round `dim` to two decimals (`Number((1 - 0.2 * o).toFixed(2))`).

- [ ] **Step 4: Run the tests and check that they pass**

Run: `pnpm vitest run test/lib/crate.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/crate.ts test/lib/crate.test.ts
git commit -m "feat: crate order and stack geometry"
```

### Task 3: CrateView

**Files:**
- Create: `src/components/CrateView.tsx`
- Modify: `src/components/Shelf.tsx` (swap the Task 1 placeholder for `<CrateView groups={groups} covers={covers} />`)
- Modify: `src/theme.css` (a new `/* Crate */` block)
- Modify: `test/setup.ts`: if `window.PointerEvent` is missing, add
  `class PointerEvent extends MouseEvent {}` so `clientY` reaches the handlers.
- Test: `test/ui/crate.test.tsx`

**Interfaces:**
- Consumes:
  - `crateOrder`, `startIndex`, `clampIndex`, `stackSlots` (Task 2).
  - `recordPath` (`src/lib/paths.ts`) and `colorFromString` (`shared/normalize.ts`).
- Produces:
  - `CrateView({ groups, covers }: { groups: Group[]; covers: Record<string, CoverInfo> })`, root
    `data-testid="crate-view"`.
  - `CRATE_KEY = "vs:crate"`.

- [ ] **Step 1: Write the failing tests in `test/ui/crate.test.tsx`**

Render the view inside a `MemoryRouter`, with Routes for `/shelf` (the CrateView) and `/r/:id`
(`<p>record {id}</p>`). The `swipe` helper sends `fireEvent.pointerDown(stack, { clientY: from })`, then
`pointerUp` with `clientY: to`. `stack` is `screen.getByRole("group", { name: "Crate" })`.

```tsx
it("shows the first record of the first group, with the group and a counter", () => {
  renderCrate();
  expect(screen.getByText("4AD")).toBeInTheDocument();
  expect(screen.getByText("1 / 150")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(order[0]!.album.title);
});
it("flips forward with a swipe up and back with a swipe down, and remembers the place", () => {
  renderCrate();
  swipe(300, 200);
  expect(screen.getByText("2 / 150")).toBeInTheDocument();
  expect(sessionStorage.getItem("vs:crate")).toBe(order[1]!.album.id);
  swipe(200, 300);
  expect(screen.getByText("1 / 150")).toBeInTheDocument();
});
it("steps with the buttons and the arrow keys", async () => {
  renderCrate();
  await userEvent.click(screen.getByRole("button", { name: "Next record" }));
  expect(screen.getByText("2 / 150")).toBeInTheDocument();
  screen.getByRole("group", { name: "Crate" }).focus();
  await userEvent.keyboard("{ArrowUp}");
  expect(screen.getByText("3 / 150")).toBeInTheDocument();
});
it("opens the front record on a tap", () => {
  renderCrate();
  swipe(300, 290);
  expect(screen.getByText(`record ${order[0]!.album.id.replace(":", "-")}`)).toBeInTheDocument();
});
it("comes back to the remembered record", () => {
  sessionStorage.setItem("vs:crate", order[9]!.album.id);
  renderCrate();
  expect(screen.getByText("10 / 150")).toBeInTheDocument();
});
it("keeps at most five covers in the page", () => {
  renderCrate(); swipe(300, 200); swipe(300, 200);
  expect(screen.getByTestId("crate-view").querySelectorAll("[data-slot]")).toHaveLength(5);
});
it("draws a colour tile for a record without a cover", () => {
  renderCrate({ covers: {} });
  expect(screen.getByTestId("crate-view").querySelector("img")).toBeNull();
});
it("disables both steps when the shelf has one record", () => {
  renderCrate({ albums: [order[0]!.album] });
  expect(screen.getByRole("button", { name: "Next record" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Previous record" })).toBeDisabled();
});
it("clamps when search shrinks the list under the current record", () => {
  sessionStorage.setItem("vs:crate", order[140]!.album.id);
  renderCrate({ albums: order.slice(0, 5).map((x) => x.album) });
  expect(screen.getByText("1 / 5")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/crate.test.tsx`
Expected: FAIL, because `CrateView` doesn't exist.

- [ ] **Step 3: Implement `CrateView` and its CSS**

- **State:** `index`, initialised from `startIndex(order, sessionStorage[CRATE_KEY])`.
  - Recompute the clamped index whenever `order` changes.
  - Write `CRATE_KEY` each time the index changes.
- **Markup:**
  - Header row: group name, then `${i+1} / ${n}`.
  - The stack: `div role="group" aria-label="Crate" tabIndex={0}`, with `touch-action: none` in CSS.
    - One element per `stackSlots` entry, keyed by `album.id`, so transitions run. Each has `data-slot` and
      inline `left/top/width/height/opacity/filter/z-index`.
    - Covers are `<img draggable={false}>`. A record without a cover gets a placeholder tile coloured by
      `colorFromString(labels[0] ?? artist)`.
  - The crate's front edge, showing the group and "N records".
  - The artist, then an `h2` with the title, then a mono line "year · label · cat. no.".
  - The hint, then the ↓/↑ buttons (disabled at the ends), then the `Link` "Open record →".
- **Gestures:**
  - Pointer down stores `clientY`.
  - On pointer up, `dy < −30` goes to the next record, `dy > 30` to the previous one.
  - Anything smaller is a tap: `navigate(recordPath(front))`.
  - `onKeyDown` on the stack: ArrowUp/ArrowRight is next, ArrowDown/ArrowLeft is previous, Enter or Space opens.
- **CSS:**
  - `.crate-stack` is 390 px wide, centred, 470 px tall.
  - `.crate-rec` transitions `left, top, width, height, opacity, filter` over 450 ms
    `cubic-bezier(.2,.7,.2,1)`, with `transition: none` under reduced motion.

- [ ] **Step 4: Run the tests and check that they pass, then run the whole suite**

Run: `pnpm vitest run test/ui/crate.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/CrateView.tsx src/components/Shelf.tsx src/theme.css test/setup.ts test/ui/crate.test.tsx
git commit -m "feat: crate view for phones"
```

### Task 4: Sleeve header on the phone record page

**Files:**
- Create: `src/components/Sleeve.tsx`
- Modify: `src/components/RecordView.tsx`
  - On a phone, draw `<Sleeve>` in place of `.record-cover`, above the title.
  - Set the back link text.
- Modify: `src/theme.css` (a `/* Sleeve */` block: `.sleeve`, `.vinyl`, keyframes, reduced motion)
- Test: `test/ui/record.test.tsx` (new `describe("on a phone")`)

**Interfaces:**
- Consumes:
  - `useIsPhone` and `setPhone` (Task 1).
  - The `vs:view:phone` key (Task 1).
  - `colorFromString`.
- Produces: `Sleeve({ album, cover }: { album: Album; cover: CoverInfo | undefined })`, with root
  `data-testid="sleeve"`.

- [ ] **Step 1: Write the failing tests**

```tsx
describe("on a phone", () => {
  beforeEach(() => setPhone(true));
  it("opens with the sleeve and a vinyl labelled in the cover's colour", () => {
    renderRecord(heaven, [heaven], undefined, { url: "x.jpg", color: "#c8432b", ink: "light", resolvedAt: 0 });
    const sleeve = screen.getByTestId("sleeve");
    expect(within(sleeve).getByRole("img", { name: "Heaven Or Las Vegas by Cocteau Twins" })).toBeInTheDocument();
    expect(sleeve.querySelector(".vinyl-label")).toHaveAttribute("fill", "#c8432b");
    expect(sleeve).toHaveTextContent("COCTEAU TWINS");
    expect(sleeve).toHaveTextContent("4AD · 1990");
  });
  it("uses a colour tile as the sleeve when there is no cover", () => {
    renderRecord(heaven);
    expect(within(screen.getByTestId("sleeve")).queryByRole("img")).toBeNull();
  });
  it("says ← Crate when the phone shelf is the crate", () => {
    renderRecord(heaven);
    expect(screen.getByRole("link", { name: "← Crate" })).toHaveAttribute("href", "/shelf");
  });
  it("says ← Back to shelf when the phone shelf is spines", () => {
    localStorage.setItem("vs:view:phone", "spines");
    renderRecord(heaven);
    expect(screen.getByRole("link", { name: "← Back to shelf" })).toBeInTheDocument();
  });
});
```

Extend `renderRecord` with an optional fourth `cover` argument. The existing desktop tests keep passing
`undefined`.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/record.test.tsx`
Expected: FAIL, because there is no `sleeve` test id.

- [ ] **Step 3: Implement**

- **`Sleeve`:** a 322 px tall `div.sleeve-wrap`, containing:
  - `svg.vinyl` (viewBox 0 0 100 100, 250 px) with the disc, six groove circles and the scratch path from the
    prototype.
  - `circle.vinyl-label` (r 16) with `fill` = `cover?.color ?? colorFromString(...).color`.
  - Two `<text>` lines: `artist.toUpperCase()` and `${labels[0]} · ${year}`. Their fill comes from `ink`:
    "light" is `#f4e9da`, "dark" is `#1c1b19`.
  - The hole.
  - Then the 290 px sleeve image (or the tile) with `alt` "{title} by {artist}".
- **CSS animations:**
  - `.sleeve-img`: `sleeveIn` 550 ms, from `translate(14px,108px) scale(1.138)`.
  - `.vinyl`: `discOut` 800 ms, delay 280 ms, from `translateX(-130px) rotate(-140deg)` to `rotate(18deg)`.
  - `.record-title` on a phone: `rise` 450 ms, delay 400 ms.
  - All of them off under reduced motion, with `.vinyl` resting at `rotate(18deg)`.
- **`RecordView`:**
  - When `isPhone`, render `<Sleeve>` and hide `.record-cover`.
  - Back link text: `isPhone && readPhoneView() === "crate" ? "← Crate" : "← Back to shelf"`.
  - `readPhoneView` uses the same `readPref` helper. Move `readPref` from `Shelf.tsx` to `src/lib/prefs.ts`
    and import it in both files.

- [ ] **Step 4: Run the tests and check that they pass**

Run: `pnpm vitest run test/ui/record.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/Sleeve.tsx src/components/RecordView.tsx src/components/Shelf.tsx src/lib/prefs.ts src/theme.css test/ui/record.test.tsx
git commit -m "feat: sleeve and vinyl header on the phone record page"
```

### Task 5: Phone spines, swiped rows and tap to pull out

**Files:**
- Modify: `src/components/SpinesView.tsx`
- Modify: `src/theme.css` (phone spine rows under `@media (max-width: 640px)`)
- Test: `test/ui/phone.test.tsx` (new `describe("phone spines")`)

**Interfaces:**
- Consumes: `useIsPhone` (Task 1).
- Produces:
  - On a phone, `SpinesView` renders one `section[data-testid="spine-row"]` per group.
  - Each section has a header with the name, then "{n} records · swipe →", then the row
    (`.spine-row-track`, `overflow-x: auto`).

- [ ] **Step 1: Write the failing tests**

```tsx
describe("phone spines", () => {
  beforeEach(() => { setPhone(true); localStorage.setItem("vs:view:phone", "spines"); });
  it("draws one swipeable row per group", () => {
    renderShelfWithRoutes();
    expect(screen.getAllByTestId("spine-row")[0]).toHaveTextContent("4AD");
  });
  it("pulls the cover out on the first tap and opens on the second", async () => {
    renderShelfWithRoutes();
    const spine = screen.getAllByRole("link", { name: /Cocteau Twins — Heaven Or Las Vegas/ })[0]!;
    await userEvent.click(spine);
    expect(spine).toHaveAttribute("data-out", "true");
    expect(screen.getByText("Tap again to open")).toBeInTheDocument();
    await userEvent.click(spine);
    expect(screen.getByText(/^record /)).toBeInTheDocument();
  });
  it("moves the pulled-out state to the next spine tapped", async () => {
    renderShelfWithRoutes();
    const [a, b] = screen.getAllByRole("link", { name: /Cocteau Twins/ });
    await userEvent.click(a!); await userEvent.click(b!);
    expect(a).not.toHaveAttribute("data-out");
    expect(b).toHaveAttribute("data-out", "true");
  });
});
```

`renderShelfWithRoutes` renders `ShelfView` at `/shelf`, plus `/r/:id` as `<p>record {id}</p>`.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/phone.test.tsx`
Expected: FAIL, because there is no `spine-row`.

- [ ] **Step 3: Implement**

- Keep `pulled: string | null` in `SpinesView`.
- On a phone, a spine's `onClick`:
  - If `pulled !== album.id`, call `preventDefault()` and set `pulled = album.id`.
  - Otherwise, let the link navigate (after `rememberScroll`).
- Desktop rendering and hover stay exactly as they are.
- Phone CSS:
  - `.spine[data-out="true"]` gets `width: 176px` and shows `.spine-cover`.
  - The caption "Tap again to open" sits under the pulled spine, in mono and accent.
  - Rows are 248 px tall with a plank.

- [ ] **Step 4: Run the tests and check that they pass**

Run: `pnpm vitest run test/ui/phone.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/SpinesView.tsx src/theme.css test/ui/phone.test.tsx
git commit -m "feat: phone spines in swipeable rows with tap to pull out"
```

### Task 6: Phone CSS for the grid, toolbar, record column and landing

**Files:**
- Modify: `src/theme.css` (one `@media (max-width: 640px)` block)
- Modify: `src/components/Shelf.tsx`, only if the toolbar needs a wrapper class for the pills row

**Interfaces:** none. This task is CSS only, and the browser check proves it.

- [ ] **Step 1: Write the CSS**

- **Grid:** `.grid { grid-template-columns: repeat(2, minmax(0, 1fr)) }`, with captions at 12 px.
- **Toolbar:**
  - `.segmented` is full width, with 44 px tall buttons.
  - `.pills` is `flex-wrap: nowrap; overflow-x: auto`.
  - `.find` takes the full width, and `.find input` gets `flex: 1; width: auto`.
- **Record:**
  - `.record-side` loses its right border.
  - `.recs` becomes `repeat(2, minmax(0, 1fr))`.
- **Landing:**
  - `.hero h1` gets `flex-wrap: nowrap; font-size: clamp(44px, 13vw, 56px)`, with the mark at `0.7em`.
  - `.steps` becomes a single column with 10 px padding and no right borders.

- [ ] **Step 2: Check it in the browser at 375 × 812 and at desktop width**

Run: start the dev server (`pnpm dev`, port 5199), import `test/fixtures/collection.csv`, and look at the
landing, shelf (crate, spines, grid) and a record at both widths.

Expected at 375 px:
- No sideways page scroll.
- The headline and the mark sit on one line.
- The pills scroll inside their row.
- The grid shows two covers per row.

Expected at desktop width: identical to `main`.

- [ ] **Step 3: Run the whole suite**

Run: `pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/theme.css src/components/Shelf.tsx
git commit -m "style: phone layouts for grid, toolbar, record and landing"
```

### Task 7: Check the whole flow on a phone

**Files:** none, unless a fix is needed. A fix gets a failing test first, in the task file that owns the code.

- [ ] **Step 1: Walk the flow at 375 × 812 in the browser**

1. The shelf opens in the crate.
2. Swipe up three times. The stack moves forward, and the page doesn't scroll.
3. Tap the front record. The sleeve rises, the vinyl slides out with the cover's colour, then the title fades up.
4. Use "← Crate". You come back to the same record.
5. Search "cocteau". The crate shows "1 / 5", or however many match.
6. Switch to Spines. Tap once and the cover comes out; tap again and the record opens.
7. With reduced motion emulated, open a record: no animation, and the vinyl sits in its final place.

- [ ] **Step 2: Check desktop width**

Expected: the shelf shows Spines · Grid only, the record page has no sleeve, and everything looks as on `main`.

- [ ] **Step 3: Run the final suite**

Run: `pnpm test && pnpm typecheck`
Expected: all tests pass (119 existing + the new ones).
