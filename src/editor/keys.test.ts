import { describe, expect, it } from "vitest";
import type { Cell, Draft } from "./draft";
import { keyNames, typedName } from "./keys";

describe("typedName", () => {
  it("keeps digits as a number and anything else as text", () => {
    expect(typedName("12")).toBe(12);
    expect(typedName("brass")).toBe("brass");
    expect(typedName("k2")).toBe("k2");
    expect(typedName("-3")).toBe("-3");
    expect(typedName("1.5")).toBe("1.5");
    expect(typedName("")).toBe("");
  });
  it("reads a leading zero as the number it spells", () => {
    expect(typedName("007")).toBe(7);
  });
});

const row = (...cells: Cell[]): Cell[] => cells;
const key = (name: string | number): Cell => ({ tile: "key", name }) as Cell;
const floor = { tile: "floor" } as Cell;

describe("keyNames", () => {
  it("collects each name once, from every board", () => {
    const level = {
      cells: [row(key("brass"), floor), row(key(12), key("brass"))],
      boards: [{ cells: [row(key("iron"), key(12))] }, { cells: [row(floor)] }],
    } as unknown as Pick<Draft, "cells" | "boards">;
    expect(keyNames(level)).toEqual(["brass", 12, "iron"]);
  });
  it("skips doors, empty names and floors", () => {
    const level = { cells: [row({ tile: "door", key: "brass" } as Cell, key(""), floor)], boards: [] } as unknown as Pick<Draft, "cells" | "boards">;
    expect(keyNames(level)).toEqual([]);
  });
});
