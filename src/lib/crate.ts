import type { Album } from "../../shared/types";
import type { Group } from "./group";

/** One record in the crate, with the name of the group it sits in (label, letter, decade or month). */
export interface CrateItem { album: Album; group: string }

/** The shelf's groups flattened in display order: the crate walks the same order as the shelf. */
export function crateOrder(groups: Group[]): CrateItem[] {
  return groups.flatMap((g) => g.items.map((album) => ({ album, group: g.name })));
}

export function clampIndex(i: number, n: number): number {
  return n === 0 ? 0 : Math.min(Math.max(i, 0), n - 1);
}

/** Where the crate opens: the remembered record if it is still here, otherwise the first one. */
export function startIndex(order: CrateItem[], rememberedId: string | null): number {
  const i = rememberedId ? order.findIndex((x) => x.album.id === rememberedId) : -1;
  return i < 0 ? 0 : i;
}

/** Where one cover sits in a 390-px-wide stack. Offset 0 is the front, −1 the one that just left. */
export interface Slot { index: number; offset: number; width: number; top: number; left: number; dim: number; opacity: number; z: number }

const FRONT = 330;
const STEP_W = 18;
const STEP_TOP = 34;
const TOP = 132;
const BOX = 390;

/** At most five covers: the one that just left, the front and three behind it. */
export function stackSlots(current: number, n: number): Slot[] {
  const slots: Slot[] = [];
  for (let offset = -1; offset <= 3; offset++) {
    const index = current + offset;
    if (index < 0 || index >= n) continue;
    if (offset < 0) {
      slots.push({ index, offset, width: FRONT, top: -380, left: (BOX - FRONT) / 2, dim: 1, opacity: 0, z: 20 });
      continue;
    }
    const width = FRONT - STEP_W * offset;
    slots.push({
      index, offset, width,
      top: TOP - STEP_TOP * offset,
      left: (BOX - width) / 2,
      dim: Number((1 - 0.2 * offset).toFixed(2)),
      opacity: 1,
      z: 10 - offset,
    });
  }
  return slots;
}
