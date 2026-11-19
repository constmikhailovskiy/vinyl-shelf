import { Link, NavLink, useLocation } from "react-router-dom";
import { Mark } from "./Mark";

export function Header() {
  const { pathname, search } = useLocation();
  const adding = search.includes("add=1");
  return (
    <header className="header">
      <Link to="/" className="wordmark">
        <Mark size={22} />
        Vinyl Shelf
      </Link>
      <nav className="nav" aria-label="Main">
        <NavLink to="/shelf" end aria-current={pathname.startsWith("/shelf") && !adding ? "page" : undefined}>
          Shelf
        </NavLink>
        <Link to="/shelf?add=1" aria-current={adding ? "page" : undefined}>Add</Link>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      Data from Discogs, MusicBrainz, Cover Art Archive, Wikipedia and Last.fm.
    </footer>
  );
}
