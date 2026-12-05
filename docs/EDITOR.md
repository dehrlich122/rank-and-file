# The level editor

Read this before changing anything under `src/editor/` or the editor's screens. The spec and build notes are
`docs/M4/M4.2.md` (the editor) and `docs/M4/M4.3.md` (the solvability check); the UI conventions it shares with
the rest of the app are in `docs/UI.md`.

- The level editor (M4.2, `docs/M4/M4.2.md`; routes `#/editor`, `#/editor/<id>`, `#/editor/<id>/play`):
  - `src/editor/` is plain data and logic: `draft.ts` (the `Draft`, and `draftToLevelInfo`, which draws
    with no rules), `edit.ts` (pure changes that return a new draft or say why not), `history.ts`
    (undo and redo), `levelData.ts` (draft ⇄ level file and YAML; keys the editor doesn't edit stay in
    `draft.extra`), `checker.ts` (asks the engine), `drafts.ts` (My levels, saved under their own key,
    apart from progress), `starts.ts` (copy a lesson level, never its hints; test-play's `LevelSource`).
  - **The engine is the only judge.** The editor never re-implements a rule: it exports the draft and
    sends it to `loadLevel`. A refusal carries `at` (`LevelError.at`: a square or several, an enemy's
    number, or a field), which `problems.ts` turns into marks on the board. What it may offer
    comes from the `editorOptions` request. A new tile or enemy reaches the palette by being added to
    the sprite registry.
  - The board draws from the engine's own description when it accepted the current draft (that has the
    squares a rook attacks), and from the draft otherwise.
  - Test-play is `mountLevel(…, testPlaySource(draft), testPlayHost(…))` (`src/ui/levelHost.ts`): no lesson and
    no progress kept; the level's own hints, its stars, and the offer of a solution once one is kept.
- **The Knight tier in the editor** (M5.5, `docs/M5/M5.5.md`):
  - **A level's piece is chosen on the Level tab** (`withPiece` in `edit.ts`: the ticks both pieces share
    stay, the piece's way of moving, the first name in the engine's list, is ticked). Nothing on the board is
    removed: what no longer fits the piece is the engine's to say, in Problems (`at: {field: "piece"}`).
  - **Keys and doors** are two palette tools outside `TILE_SPRITE` (the board draws them with
    `src/ui/keyDoor.ts`, and so does the palette). A `Cell` keeps a key's `name` and a door's `key` with
    the type the file gave. A typed name that reads the same as one the level already has takes that
    name's value, kind included; otherwise digits are a number (when JavaScript holds it exactly) and
    anything else is text (`typedName`, `namesInLevel` in `src/editor/keys.ts`). The door's field suggests
    the key names of every board; it never judges one.
  - **The words follow the piece:** `editor_options()["landing"]` says which pieces land on squares, and
    the palette's hints are rebuilt when the level's piece changes. No text in the editor names a piece.
  - **The solvability search plays the level's own piece** (`search.py`: the actions come from the piece's
    class). It still declines examiner levels and code clocks. An examiner's block is not edited anywhere:
    it rides in `draft.extra` (M5.5 decision 3).
  - **Nothing in the editor reads progress** *(Designer, 2026-11-17)*: every piece, ability and tile is open
    to every player. Keep it so.
- **The Sandbox's scratch level** (QA-061, `docs/M4/M4.4-QA-061.md`; routes `#/free/sandbox` and
  `#/free/sandbox/board`) is the editor and the level screen opened on one level of the player's own:
  - `src/editor/scratch.ts` keeps that level and the code typed against it under the Sandbox's own key, apart
    from My levels, so it is never listed, named or shared. Reset progress leaves it alone; Start over (in the
    editor) puts back the starting 8 × 8 with every ability on, and the starting code. A starting code
    nobody changed follows the board's piece (M5.5): `followPiece` swaps it in the draft, in the same change
    as the piece (one Undo step), and again when the level is saved or loaded.
  - `#/free/sandbox` is `mountLevel(…, testPlaySource(draft), sandboxHost(scratch))`: no lesson, tier, hints,
    solution or stars. A scratch level the engine refuses opens the editor instead, where Problems says why.
  - `#/free/sandbox/board` is `mountEditor(…, scratch)`. `PropsContext.scratch` hides what is about naming and
    publishing (title, brief, "what it trains", difficulty, the Hints tab, Par, "Your solution", Share, Export,
    Save to the repo, the solvability check, "← My levels"); what changes how the level plays stays.
    **A new control about publishing or scoring is hidden for the scratch level too.**
  - `engine/tests/test_editor_levels.py` and `src/editor/roundtrip.test.ts` (every level through a
    draft and the real engine, `scripts/compare_levels.py`) guard it. Keep new `LevelInfo` fields in
    step with `draftToLevelInfo`.

## What bites

- A field in the properties panel changes the draft through an update function
  (`ctx.change((d) => ...)`, QA-043).
- `draft()` in `editorScreen.ts` is the board being edited and `whole()` the
  level: save, check, export and test-play use `whole()`.
- `levelData.ts` assigns legend symbols across all boards
  together.
- `edit.ts` functions return `{refused}`; they never throw.
- Never let a test print a level: compare level data as `JSON.stringify(a) === JSON.stringify(b)`.
- In the browser the solver reaches its 200,000-position cap in about
  13 s on a 12 x 12 board with ten gems.
