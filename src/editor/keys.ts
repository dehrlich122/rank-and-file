// Names of keys, as the editor's fields write them (M5.5-5). A key's name is text ("brass") or a whole number (12); the engine
// is the judge of which names are acceptable, so nothing here refuses anything.
import type { Draft } from "./draft";

/** What was typed in a name field, as the level keeps it: a number when it is digits only (`007` is 7), otherwise the text as typed. */
export const typedName = (typed: string): string | number => (/^\d+$/.test(typed) ? Number(typed) : typed);

/** The names of the keys on every board of the level, each once, in the order they are first met (first board first, bottom rank first). */
export function keyNames(level: Pick<Draft, "cells" | "boards">): Array<string | number> {
  const names: Array<string | number> = [];
  for (const cells of [level.cells, ...level.boards.map((board) => board.cells)]) {
    for (const row of cells) {
      for (const cell of row) {
        if (cell.tile === "key" && cell.name !== undefined && cell.name !== "" && !names.includes(cell.name)) names.push(cell.name);
      }
    }
  }
  return names;
}
