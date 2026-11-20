import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { loadLiked } from "../lib/sharedStore";
import { Mark } from "./Mark";

export function Header() {
  const { pathname, search } = useLocation();
  const adding = search.includes("add=1");
  // "Liked" appears once there is something in it (or while you are on it).
  const [hasLiked, setHasLiked] = useState(false);
  useEffect(() => { loadLiked().then((l) => setHasLiked(l.length > 0)).catch(() => {}); }, [pathname]);
  return (
    <header className="header">
      <Link to="/" className="wordmark">
        <Mark size={22} />
        Dewey Decks
      </Link>
      <nav className="nav" aria-label="Main">
        <NavLink to="/shelf" end aria-current={pathname.startsWith("/shelf") && !adding ? "page" : undefined}>
          Shelf
        </NavLink>
        {(hasLiked || pathname === "/liked") && (
          <Link to="/liked" aria-current={pathname === "/liked" ? "page" : undefined}>Liked</Link>
        )}
        <Link to="/shelf?add=1" aria-current={adding ? "page" : undefined}>Add</Link>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      Data from Discogs, Deezer, iTunes and Wikipedia. <Link to="/privacy">Privacy</Link>
    </footer>
  );
}
