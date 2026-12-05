// The Sandbox's scratch level (QA-061): what a fresh browser starts with, what is kept, and what a bad value under the key does.
import { describe, expect, it } from "vitest";
import { memoryStorage } from "../storage.fake";
import { draftToLevelData } from "./levelData";
import { resize } from "./edit";
import { followPiece, scratch as sharedStore, ScratchStore, scratchStart } from "./scratch";
import { readStarter, setSolution, setStarter } from "./rules";
import type { Draft } from "./draft";

const KEY = "rank-and-file:sandbox";
const ABILITIES = ["move", "turn_left", "turn_right", "look"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

describe("a fresh browser", () => {
  it("starts with an open 8 x 8, the piece bottom-left facing north, a goal top-right and every ability", () => {
    const draft = new ScratchStore(memoryStorage()).load(ABILITIES);
    expect([draft.width, draft.height, draft.facing]).toEqual([8, 8, "north"]);
    expect([draft.start, draft.goal]).toEqual([[0, 0], [7, 7]]);
    expect(draft.api).toEqual(ABILITIES);
    expect(draft.enemies).toEqual([]);
    expect(draft.cells.flat().every((cell) => cell.tile === "floor")).toBe(true);
  });

  it("is a level named Sandbox with a brief and starter code, and none of what publishing a level needs", () => {
    const draft = scratchStart(ABILITIES);
    expect([draft.id, draft.title, draft.trains]).toEqual(["sandbox", "Sandbox", ""]);
    expect(draft.brief.length).toBeGreaterThan(0);
    const data = draftToLevelData(draft);
    expect(typeof data.starter).toBe("string");
    for (const key of ["hints", "solution", "difficulty"]) expect(key in data).toBe(false);
  });

  it("has no code kept", () => {
    expect(new ScratchStore(memoryStorage()).code()).toBeUndefined();
  });

  it("reads nothing when the browser has no storage", () => {
    const store = new ScratchStore(null);
    expect(store.load(ABILITIES).width).toBe(8);
    expect(() => (store.save(scratchStart(ABILITIES)), store.setCode("x"))).not.toThrow();
  });
});

describe("a round trip", () => {
  it("keeps the board a player changed, under the Sandbox's own key", () => {
    const storage = memoryStorage();
    const store = new ScratchStore(storage);
    const wide = resize(scratchStart(ABILITIES), 10, 6).draft;
    store.save({ ...wide, api: ["move"], facing: "east" });
    const back = new ScratchStore(storage).load(ABILITIES);
    expect([back.width, back.height, back.facing, back.api]).toEqual([10, 6, "east", ["move"]]);
    expect(same(draftToLevelData(back), draftToLevelData({ ...wide, api: ["move"], facing: "east" }))).toBe(true);
    expect(storage.getItem(KEY)).not.toBeNull();
  });

  it("keeps the code beside the board without either undoing the other", () => {
    const storage = memoryStorage();
    const store = new ScratchStore(storage);
    store.setCode("pawn.move()\n");
    store.save(resize(scratchStart(ABILITIES), 5, 5).draft);
    store.setCode("pawn.move()\npawn.move()\n");
    const back = new ScratchStore(storage);
    expect(back.code()).toBe("pawn.move()\npawn.move()\n");
    expect(back.load(ABILITIES).width).toBe(5);
  });

  it("keeps an empty code as an empty code, not as none", () => {
    const store = new ScratchStore(memoryStorage());
    store.setCode("");
    expect(store.code()).toBe("");
  });

  it("is always the Sandbox, whatever the draft saved said", () => {
    const store = new ScratchStore(memoryStorage());
    store.save(setSolution({ ...scratchStart(ABILITIES), id: "abc", title: "Mine", trains: "loops" }, "pawn.move()"));
    const back = store.load(ABILITIES);
    expect([back.id, back.title, back.trains]).toEqual(["sandbox", "Sandbox", ""]);
    expect("solution" in draftToLevelData(back)).toBe(false);
  });

  it("is a different store from the app's: nothing is written outside its key", () => {
    const storage = memoryStorage();
    new ScratchStore(storage).save(scratchStart(ABILITIES));
    expect(storage.getItem("rank-and-file:editor")).toBeNull();
    expect(sharedStore).toBeInstanceOf(ScratchStore);
  });
});

describe("the starting code follows the piece", () => {
  const starterOf = (draft: Draft) => readStarter(draft);
  const reload = (piece: string, from = scratchStart(ABILITIES)) => {
    const store = new ScratchStore(memoryStorage());
    store.save({ ...from, piece });
    return store.load(ABILITIES);
  };

  it("is the knight's once the piece is the knight, and the pawn's again when changed back", () => {
    const pawn = starterOf(scratchStart(ABILITIES));
    const storage = memoryStorage();
    const store = new ScratchStore(storage);
    store.save({ ...scratchStart(ABILITIES), piece: "knight" });
    const knight = store.load(ABILITIES);
    expect(starterOf(knight)).toBe("# Try anything: change the board to make it yours.\nknight.jump(1, 2)\n");
    store.save({ ...knight, piece: "pawn" });
    expect(starterOf(store.load(ABILITIES))).toBe(pawn);
  });

  it("leaves a starter the player changed alone through a piece change, a save and a load", () => {
    const own = setStarter(scratchStart(ABILITIES), "# mine\npawn.move()\n");
    expect(starterOf(reload("knight", own))).toBe("# mine\npawn.move()\n");
    expect(starterOf(reload("pawn", own))).toBe("# mine\npawn.move()\n");
  });

  it("never touches the code kept apart from the level", () => {
    const store = new ScratchStore(memoryStorage());
    store.setCode("pawn.move()\n");
    store.save({ ...scratchStart(ABILITIES), piece: "knight" });
    expect(store.code()).toBe("pawn.move()\n");
    store.save({ ...store.load(ABILITIES), piece: "pawn" });
    expect(store.code()).toBe("pawn.move()\n");
  });

  it("start over gives the pawn's level and code, and clears what was kept", () => {
    const store = new ScratchStore(memoryStorage());
    store.save({ ...scratchStart(ABILITIES), piece: "knight" });
    store.setCode("x");
    const fresh = store.startOver(ABILITIES);
    expect(same(fresh, scratchStart(ABILITIES))).toBe(true);
    expect([fresh.piece, store.code()]).toEqual(["pawn", undefined]);
  });
});

describe("followPiece", () => {
  const knightsStarter = "# Try anything: change the board to make it yours.\nknight.jump(1, 2)\n";
  it("gives an untouched starter the piece's, either way round", () => {
    const pawn = scratchStart(ABILITIES);
    expect(readStarter(followPiece({ ...pawn, piece: "knight" }))).toBe(knightsStarter);
    expect(readStarter(followPiece({ ...followPiece({ ...pawn, piece: "knight" }), piece: "pawn" }))).toBe(readStarter(pawn));
  });
  it("leaves a starter the player changed alone, and a draft that already has its piece's", () => {
    const own = setStarter({ ...scratchStart(ABILITIES), piece: "knight" }, "# mine\npawn.move()\n");
    expect(followPiece(own)).toBe(own);
    const pawn = scratchStart(ABILITIES);
    expect(same(followPiece(pawn), pawn)).toBe(true);
  });
});

describe("a value that is not a scratch level", () => {
  const damaged: Array<[string, string]> = [
    ["the old Sandbox's code, as a string", JSON.stringify("pawn.move()")],
    ["an empty string, as Reset progress left it", JSON.stringify("")],
    ["a number", "7"],
    ["a list", "[1, 2]"],
    ["text that is not JSON", "{not json"],
    ["a level that is not an object", JSON.stringify({ level: "nope", code: 3 })],
    ["a level whose board is broken", JSON.stringify({ level: { id: "sandbox", map: 5 }, code: "x" })],
  ];
  for (const [what, value] of damaged) {
    it(`starts again from ${what}, and never throws`, () => {
      const store = new ScratchStore(memoryStorage({ [KEY]: value }));
      const draft = store.load(ABILITIES);
      expect([draft.width, draft.height, draft.id]).toEqual([8, 8, "sandbox"]);
      expect(draft.api).toEqual(ABILITIES);
      expect(["string", "undefined"]).toContain(typeof store.code());
      expect(() => (store.save(draft), store.setCode("a"))).not.toThrow();
      expect(store.code()).toBe("a");
    });
  }

  it("ignores a code that is not text", () => {
    expect(new ScratchStore(memoryStorage({ [KEY]: JSON.stringify({ code: 3 }) })).code()).toBeUndefined();
  });
});

describe("start over", () => {
  it("brings back the starting board and code, and the kept ones go", () => {
    const storage = memoryStorage();
    const store = new ScratchStore(storage);
    store.save(resize(scratchStart(ABILITIES), 4, 4).draft);
    store.setCode("pawn.move()\n");
    const fresh = store.startOver(ABILITIES);
    expect(same(fresh, scratchStart(ABILITIES))).toBe(true);
    expect(store.code()).toBeUndefined();
    expect(store.load(ABILITIES).width).toBe(8);
  });
});
