import { Link } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { CoverInfo } from "../../shared/types";
import type { Group } from "../lib/group";
import { OWN_PATHS, type ShelfPaths } from "../lib/paths";
import { rememberScroll } from "./SpinesView";
import { shownYear } from "../lib/meta";
import { count } from "../lib/plural";

export function GridView({ groups, covers, paths = OWN_PATHS }: { groups: Group[]; covers: Record<string, CoverInfo>; paths?: ShelfPaths }) {
  return (
    <div data-testid="grid-view">
      {groups.map((g) => (
        <section key={g.name}>
          <div className="group-head" data-testid="group-divider">
            <h2>{g.name}</h2>
            <span className="mono muted">{count(g.items.length, "record")}</span>
          </div>
          <div className="grid">
            {g.items.map((a) => {
              const cover = covers[a.id];
              const tone = cover ?? colorFromString(a.labels[0] ?? a.artist);
              return (
                <Link key={a.id} to={paths.record(a)} onClick={() => rememberScroll(paths.scrollKey)} className="cell">
                  {cover?.url ? (
                    <img src={cover.url} alt={`${a.title} by ${a.artist}`} loading="lazy" />
                  ) : (
                    <div className="placeholder" style={{ background: tone.color, color: tone.ink }}>
                      <span>{a.title}</span>
                    </div>
                  )}
                  <div className="cell-meta">
                    <div className="cell-text">
                      <span className="cell-artist">{a.artist}</span>
                      <i>{a.title}</i>
                      <span className="muted">{[shownYear(a), a.labels[0]].filter(Boolean).join(" · ")}</span>
                    </div>
                    <span className="mono muted cell-cat">{a.catalogNos[0]}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
