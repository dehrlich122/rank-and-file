// Names of keys, as the editor's fields write them (M5.5-5). A key's name is text ("brass") or a whole number (12); the engine
// is the judge of which names are acceptable, so nothing here refuses anything.
import type { Cell, Draft } from "./draft";

/**
 * What was typed in a name field, as the level keeps it. A name already in the level that reads the same (`known`, first met first)
 * is kept as it is, text or number; otherwise digits become a number when it is a whole number JavaScript holds exactly (`007` is 7),
 * and anything else stays the text as typed.
 */
export function typedName(typed: string, known: Array<string | number> = []): string | number {
  const same = known.find((name) => String(name) === typed);
  if (same !== undefined) return same;
  return /^\d+$/.test(typed) && Number.isSafeInteger(Number(typed)) ? Number(typed) : typed;
}

/** The names set in one `field` of every `tile` of the level (every board), each once, in the order they are first met (first board first, bottom rank first). */
function namesOf(level: Pick<Draft, "cells" | "boards">, tile: "key" | "door", field: "name" | "key", except?: Cell): Array<string | number> {
  const names: Array<string | number> = [];
  for (const cells of [level.cells, ...level.boards.map((board) => board.cells)]) {
    for (const row of cells) {
      for (const cell of row) {
        const name = cell[field];
        if (cell !== except && cell.tile === tile && name !== undefined && name !== "" && !names.includes(name)) names.push(name);
      }
    }
  }
  return names;
}

/** The names of the keys on every board of the level, each once, in the order they are first met. */
export const keyNames = (level: Pick<Draft, "cells" | "boards">): Array<string | number> => namesOf(level, "key", "name");

/** Every name the level already uses, a key's own or a door's wish, other than on the square `except`: what a typed name may read the same as. */
export function namesInLevel(level: Pick<Draft, "cells" | "boards">, except?: Cell): Array<string | number> {
  const names = namesOf(level, "key", "name", except);
  for (const name of namesOf(level, "door", "key", except)) if (!names.includes(name)) names.push(name);
  return names;
}
