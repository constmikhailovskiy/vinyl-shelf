import { Link } from "react-router-dom";
import { Footer, Header } from "./Header";

// Where people can reach whoever runs the site. Replace with an email address before launch if you prefer one.
const CONTACT_URL = "https://github.com/constmikhailovskiy/vinyl-shelf/issues";

/** /privacy: what the site keeps, where, for how long, and how to remove it. Plain words, no legalese. */
export function PrivacyPage() {
  return (
    <div className="page">
      <Header />
      <main className="prose">
        <h1>Privacy</h1>
        <p className="lead">
          Reshelved has no accounts, no cookies and no analytics. Your shelf lives in your own browser. The only things
          our server keeps are a shelf you choose to share and, if you link devices, a copy they keep in step.
        </p>

        <h2>In your browser</h2>
        <p>
          Your shelf (the records you import or add), their covers, your view and sort settings, your place in the crate
          and the shelves you saved to Liked are stored in this browser only (IndexedDB, localStorage and sessionStorage).
          They never leave it unless you share your shelf or link another device. Clearing this site's data in your browser removes all of it.
        </p>

        <h2>On our server</h2>
        <p>
          When you press <strong>Share</strong>, we store a copy of your shelf: the name you give it and, for each record,
          the artist, title, year, label, catalogue number, format and the date you added it. Anyone with the link can see
          it. Links are random and not listed anywhere, and search engines are asked not to index them.
        </p>
        <p>
          A shared shelf is deleted automatically one year after you last update it. To prove the link is yours, your
          browser keeps a secret key; we store only a scrambled form of it (a hash).
        </p>
        <p>
          A shared shelf includes your wishlist. When a friend taps <strong>I'll bring this</strong> on it, we store only
          that the record is claimed, with a scrambled key (a hash) that lets the same browser undo it. No name, no
          account. A claim disappears after 60 days, when the record leaves the wishlist, or when you stop sharing. The
          site never shows you claims unless you ask to see what's taken.
        </p>
        <p>
          Covers, fun facts and recommendations are cached on our server per album, for everyone. That cache holds
          nothing about you.
        </p>

        <section>
          <h2>Linked devices</h2>
          <p>
            When you link devices (Devices, at the foot of any page), we store a compressed copy of your shelf and wishlist
            so they stay the same on each of them. It's filed under a scrambled form (a hash) of a key that only your linked
            devices hold. It holds nothing that identifies you: no name, no email, no account.
          </p>
          <p>
            Anyone with that key, or with a code while it lasts, can read and change the copy, so treat a code like a
            password; codes work once and expire after 10 minutes. <strong>Stop syncing everywhere</strong> on the Devices
            page deletes the copy at once; your devices keep their own records. A copy nobody has synced for 365 days is
            deleted.
          </p>
        </section>

        <h2>Other services</h2>
        <ul>
          <li><strong>Cloudflare</strong> hosts the site. It handles every request, including your IP address, and we use
            your IP address only to limit how many requests one visitor can make per minute. We don't store it.</li>
          <li><strong>Deezer and Apple</strong>: your browser loads album covers straight from their servers, so they see
            your IP address. Our server asks them for covers and links by artist and title only.</li>
          <li><strong>MusicBrainz and the Cover Art Archive</strong>: our server asks MusicBrainz, by artist and title
            only, for each record's original release year and a missing label, and for a cover when Deezer and Apple
            have none. Your browser loads such covers from the Internet Archive, which sees your IP address.</li>
          <li><strong>Fonts</strong>: the fonts are served by this site itself, so no font service sees your visit.</li>
          <li><strong>Discogs and Wikipedia</strong>: our server asks them about albums (release details, the album's
            article). Nothing about you is sent.</li>
          <li><strong>Anthropic</strong> (Claude): our server sends it an album's Wikipedia article or a list of candidate
            albums to write fun facts and pick recommendations. Nothing about you is sent.</li>
          <li><strong>Listen on</strong> buttons open Apple Music, Spotify, YouTube Music, Deezer or Bandcamp in a new tab;
            from then on their own privacy policies apply.</li>
        </ul>

        <h2>Deleting your data</h2>
        <p>
          On your shelf, open <strong>Shared</strong> and press <strong>Stop sharing</strong>: the copy on our server is
          deleted at once. People who saved your shelf to Liked keep the copy already in their own browser; we can't reach
          it. Everything else lives in your browser and goes when you clear this site's data.
        </p>

        <h2>Contact</h2>
        <p>
          Questions or a deletion request you can't do yourself (for example, you lost the browser that shared a shelf):
          {" "}<a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.
          Send the shelf's link and we'll remove it.
        </p>
        <p className="muted"><Link to="/">← Reshelved</Link></p>
      </main>
      <Footer />
    </div>
  );
}
