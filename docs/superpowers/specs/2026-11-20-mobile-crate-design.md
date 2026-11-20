# Vinyl Shelf on a phone: the crate

Date: 2026-11-20. Status: approved in conversation; prototype on the design canvas, Mobile row,
"Crate + sleeve — prototype" (`MCrateFlow.dc.html`).

## Why

The owner uses the site on a phone to **browse the shelf for fun** and to **show the collection to someone**
sitting next to them. Today the site fits a 375 px screen but behaves like a squeezed desktop page: spines wrap
into short rows (a label takes a full screen height), the hover pull-out never happens on touch, the grid is one
350 px cover per row, and the record page starts with a huge cover and a details table.

What success looks like: on a phone, flicking through records feels like digging through a real crate, and
opening one feels like pulling the record out of its sleeve. Handing the phone to a friend needs no explanation.

## Goals

- A **crate view** for phones: records stacked and leaning, the front one in full, the tops of the next three
  behind it. Swipe up for the next record, down for the previous one. Tap the front record to open it.
- On phones the shelf **opens in the crate**. Spines and Grid stay one tap away.
- The **record page on a phone** starts with the **sleeve and the vinyl sliding out of it** (smooth animation),
  then title, details, fun facts and recommendations as you scroll. The record page *is* the detail screen;
  there is no separate "focus" layer.
- Phone layouts for the existing views:
  - **Spines:** one row per group, swiped sideways. The first tap on a spine pulls its cover out; a second tap
    opens the record.
  - **Grid:** two covers per row.
  - **Toolbar:** compact. View switch full width, sort pills in one row that scrolls sideways, search as a field
    that fits the width.
  - **Landing:** tidier; the record mark stays on the headline line.

## Non-goals

- Desktop does not change and gets no crate.
- No sharing by link (still "later, not v1"), no installable app (PWA), no offline mode.
- No new data. The crate shows only what the shelf already has.

## Anti-goals (a failure even if it works)

- Swiping fights the page: the crate scrolls the page, or the page can't be scrolled outside the crate.
- Animations that stutter on a phone, or that play when the visitor asked for reduced motion.
- A crate that loads all 150 covers at once.
- Any change to the desktop layout.

## Approaches considered

1. **Phone layouts only (A):** fix each existing view for phones. Cheapest, but it doesn't make browsing
   fun, which is the main phone use.
2. **A + crate view (B), chosen by the owner:** the phone layouts plus a new crate view and a sleeve header on the
   record page. Roughly twice the work of A, but it is the reason to open the site on a phone.
3. **Separate mobile app (installable PWA):** rejected. It adds installation, not browsing or showing.

The crate's look came from three mock-ups on the canvas (lean, swipe, sleeve). The owner picked **lean** for moving
between records and **sleeve** for the opened record, combined as a list–detail flow.

## Design

### What counts as a phone

Viewport width **≤ 640 px** (CSS media query plus a `useIsPhone()` hook on `matchMedia`, updated on resize). Above
that, everything stays as it is now.

### Shelf on a phone

- The view switch shows **Spines · Grid · Crate**. On desktop it stays Spines · Grid.
- The phone remembers its own view (`vs:view:phone`, default `crate`). Desktop keeps `vs:view`, so a phone choice
  never changes the desktop.
- Sort pills and search work the same in every view. The crate walks the records in the current sort order,
  across groups, and shows the current record's group name (label, letter, decade or month) in the top bar
  with a counter ("3 / 150").

### Crate view

- **Stack:** the front record is a square cover about 330 px wide. Behind it are the next three, each a bit
  smaller, higher and darker, so only their top strips show. Below the stack is the crate's front edge with the group
  name and record count, as in the prototype.
- **Only up to 5 covers are in the page at once:** the record that just left, the front one, and three behind.
  Records without a cover show the same colour tile as the grid.
- **Moving:**
  - Vertical swipe on the stack: up means next, down means previous, with a 30 px threshold.
  - Buttons ↓ (previous) and ↑ (next), each 46 px, with `aria-label`.
  - Arrow keys while the stack has focus.
  - The leaving record slides up and fades out; the ones behind move forward (CSS transitions, about 450 ms).
  - The stack sets `touch-action: none`, so swiping it never scrolls the page. The rest of the page scrolls as
    normal.
- **Opening:** a tap (pointer moved less than 30 px) on the stack opens the front record. So does Enter or Space
  on the focused stack, or the "Open record" link.
- **Remembering the place:** the current record id is kept in `sessionStorage` (`vs:crate`). Coming back from a
  record shows the same record in front. If that record is gone (removed, or filtered out by search), the crate
  starts at the first record.
- **Below the stack:** the artist, the title (32 px) and a mono line "year · label · cat. no.".

### Record page on a phone

- **Top:** the sleeve (the cover, about 290 px) with the vinyl behind it, sticking out to the right.
  - The vinyl is an inline SVG with grooves and the mark's scratch.
  - Its centre label uses the cover's dominant colour (`CoverInfo.color`, already stored) with `CoverInfo.ink`
    text: the artist on top, "label · year" below.
- **Animation, on arrival:**
  - The sleeve rises into place: from slightly lower and larger to its spot, 550 ms.
  - The vinyl then slides out from behind it while rotating, 800 ms, starting 280 ms in.
  - The text below fades up.
  - With `prefers-reduced-motion: reduce`: no animation, and everything is in its final position.
- **Then, in one column:** artist, title, the details table, "Remove from shelf", Fun facts, then "Not on your
  shelf yet" as a two-column grid.
- **Back link:** the phone shows "← Crate" when the shelf's phone view is the crate, otherwise "← Back to
  shelf". Both go to `/shelf`.
- **No cover:** the sleeve is the colour tile, and the vinyl label uses the same colour.

### Phone spines

- One row per group, with `overflow-x: auto` and scroll snapping off.
- The group name and count sit above the row with "swipe →", and a plank sits under each row.
- **Tap to pull out:**
  - First tap on a spine (on touch, or at phone width): the spine widens to show its cover, as on desktop hover,
    and the caption under it reads "Tap again to open".
  - A second tap opens the record. Tapping another spine moves the pulled-out state to that one.
  - Keyboard focus behaves as it does now.

### Phone grid, toolbar, landing

- **Grid:** `repeat(2, minmax(0, 1fr))` at phone width, with smaller captions.
- **Toolbar:**
  - The title line is "Shelf" plus the count.
  - The view switch is full width with 44 px tall buttons.
  - The pills sit in one row that scrolls sideways.
  - The search field takes the full width.
- **Landing:** the hero mark stays inline with "Your records" at phone width (smaller mark), and the steps row
  becomes a compact list.

## Constraints

- Same stack: React 18, plain CSS in `src/theme.css`, no new dependencies (no gesture or animation library).
- Tests stay offline in Vitest + jsdom. jsdom has no layout, so tests check behaviour (which record is in front,
  what a tap does, what is remembered). How it looks is checked in the browser at 375 px and at desktop width.
- Touch targets ≥ 44 px; text contrast as now.

## Left to the builder (my calls; the owner can overrule)

- Breakpoint 640 px.
- The shared-element move from the crate to the record page is approximated with the sleeve keyframe, as in the
  prototype. It does not use the View Transitions API.
- Swipe threshold 30 px. Crate transitions 450 ms, sleeve 550 ms, vinyl 800 ms.
- The crate keyboard: arrow keys only while the stack has focus, never page-wide.
- Exact sizes follow the prototype frames (390 × 844).
