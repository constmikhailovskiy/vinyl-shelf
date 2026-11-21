# Reshelved: album pages for suggestions and wishes

Date: 2026-11-21. Status: approved in conversation (owner picked "hide suggestions too"). Items marked *(my call)*
were filled in by Claude and can be overruled.

## Why

Suggestions ("Not on your shelf yet") are dead-end cards, and wishlist cards have no page. People want to open any
album they meet, see its details, and file it: on the shelf, on the wishlist, or nowhere. The model-made parts
(fun facts and suggestions) cost money per album, so they appear only for albums someone has kept.

## Goals

- **Suggestions are tappable.** A tap opens the album's page. Also on a friend's shared record page, where the page
  is about *your* lists *(my call)*.
- **Wishlist cards are tappable** and open the same page *(my call, matching "as for the shelf and wishlist")*.
- **One record page, three states**, decided by where the album is, matched by artist and title (`albumKey`):
  - **On your shelf:** "Remove from shelf" (as today). Fun facts and suggestions, as today.
  - **On your wishlist:** "Got it" (moves it to the shelf; the page stays, now in the shelf state) and
    "Remove from wishlist" (back to the wishlist, as "Remove from shelf" goes back to the shelf *(my call)*).
    Fun facts load; suggestions don't *(changed 2026-11-21 at the owner's request: "Not on your shelf yet" is for
    shelf records only)*.
  - **In neither:** "Add to shelf" and "Add to wishlist". Cover, details (original year and label via
    `/api/meta`) and listen links. **No fun facts and no suggestions**, and no requests for them. A quiet line says
    "Add it to your shelf or wishlist to see fun facts and suggestions." Adding switches the state and loads both.
- An album is in at most one list, as the store already guarantees (a shelved album leaves the wishlist).

## Non-goals

- Pages for a friend's wishlist records (the shared Wishlist tab keeps its claim cards).
- Fetching facts or suggestions for an album in neither list, in any way.

## Design

- **Finding the album for a suggestion:** on tap, the existing Deezer search finds the match by `albumKey` (as
  "＋ Wish" does now). If you already have that album (by artist and title, any id), the tap opens *your* copy's
  page. With no match the card says "Couldn't find this one" and stays.
- **Route:** the existing `/r/:id`. It looks the id up in the shelf, then the wishlist; a `deezer-…` id found in
  neither is fetched from a new Worker route `GET /api/album/:deezerId` (Deezer's album: title, artist, label;
  year left to `/api/meta`, since Deezer's date is often a reissue's). The tap passes the album in router state, so
  there is no extra request then; the route makes reloads and shared links work.
- **Back link:** to the page you came from (router state `from`), else the shelf or wishlist by state.
- **Cost guard:** `RecordView` gets `saved: boolean`; when false it neither renders nor requests facts and
  suggestions. A test fails if `fetchFacts` or `fetchRecs` is called for an unsaved album.

## Left to the builder

Button styling within the current look; exact quiet copy for a failed album fetch ("Couldn't load this album right
now.").
