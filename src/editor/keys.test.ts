import { describe, expect, it } from "vitest";
import type { Cell, Draft } from "./draft";
import { keyNames, namesInLevel, typedName } from "./keys";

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
  it("takes the value of a name already in the level that reads the same, text included", () => {
    expect(typedName("12", ["12"])).toBe("12");
    expect(typedName("007", ["007"])).toBe("007");
    expect(typedName("12", [12])).toBe(12);
    expect(typedName("brass", ["brass", 12])).toBe("brass");
  });
  it("keeps the digits' number when no name reads the same", () => {
    expect(typedName("12", ["007", "brass"])).toBe(12);
    expect(typedName("007", [7])).toBe(7);
  });
  it("keeps the text as typed beyond a safe integer", () => {
    expect(typedName("1234567890123456789012")).toBe("1234567890123456789012");
    expect(typedName("9007199254740993")).toBe("9007199254740993");
    expect(typedName("9007199254740991")).toBe(9007199254740991);
  });
  it("is the first that reads the same when a text and a number both do", () => {
    expect(typedName("12", [12, "12"])).toBe(12);
    expect(typedName("12", ["12", 12])).toBe("12");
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

describe("namesInLevel", () => {
  const door = (wants: string | number): Cell => ({ tile: "door", key: wants }) as Cell;
  it("lists every key's name, then every door's key, over every board, each once", () => {
    const level = {
      cells: [row(key("brass"), door("iron"), floor)],
      boards: [{ cells: [row(door("brass"), key(12), door(12))] }],
    } as unknown as Pick<Draft, "cells" | "boards">;
    expect(namesInLevel(level)).toEqual(["brass", 12, "iron"]);
  });
  it("leaves out the cell being edited, and empty names", () => {
    const mine = door("12");
    const level = { cells: [row(key(""), mine, door(""))], boards: [{ cells: [row(key("12"))] }] } as unknown as Pick<Draft, "cells" | "boards">;
    expect(namesInLevel(level, mine)).toEqual(["12"]);
    expect(namesInLevel({ ...level, boards: [] }, mine)).toEqual([]);
  });
});
