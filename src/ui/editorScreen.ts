// The level editor (M4.2): `#/editor/<id>`. Palette on the left, the real board in the middle, properties on the
// right. The board is drawn from the draft straight away; the engine decides whether the draft is a level
// (editor/checker.ts), and its problems are marked where they belong. Keyboard first: one tab stop on the board,
// arrow keys move a cursor, Enter paints, and the status line says where you are.
import { Checker, type Verdict } from "../editor/checker";
import { draftToLevelInfo, squareName, type Draft } from "../editor/draft";
import { drafts } from "../editor/drafts";
import { addBoard, boardCount, boardName, commitBoard, removeBoard, viewOf, type BoardEdit } from "../editor/boards";
import { clearBoard, enemyAt, erase, extendRoute, fill, moveEnemy, occupantOf, paint, placeEnemy, placeGoal, placeStart, resize, rotateStart, toggleSpot, type Edit } from "../editor/edit";
import { History } from "../editor/history";
import { startSolve, type SolveRun } from "../editor/solve";
import { draftToLevelData, draftToYaml } from "../editor/levelData";
import { editorOptions } from "../editor/options";
import { readSolution, setPar } from "../editor/rules";
import { SAVE_PATH } from "../editor/saveRequest";
import type { Problem } from "../editor/problems";
import type { PyClient } from "../py/client";
import type { EditorOptions, Enemy, LevelInfo, Pos, TileKind } from "../py/protocol";
import { sound } from "../sound";
import { BoardView } from "./board";
import { confirmStep } from "./dialog";
import { downloadLevel } from "./download";
import { h } from "./dom";
import { renderProblems, renderProps, type Selection, type Tab } from "./editorProps";
import { readAloud } from "./editorRules";
import { renderSolve, type SolveState } from "./editorSolve";
import { openShareDialog } from "./shareDialog";
import { ENEMY_SPRITE, enemy as enemySprite, goal as goalSprite, hero, TILE_SPRITE, tile as tileSprite } from "./sprites";
import { M, S } from "./sprites/floor";
import { doorArt, keyArt } from "./keyDoor";
import { svg } from "./svg";
import { wornPiece } from "../promotion";

/** The tab a problem with a field of the level belongs on: the rules and the hints have tabs of their own. */
const TAB_OF_FIELD: Record<string, Tab> = { objectives: "rules", constraints: "rules", par: "rules", starter: "rules", hints: "hints" };

// -- tools ----------------------------------------------------------------------------------------------------------

type Action =
  | { kind: "select" }
  | { kind: "erase" }
  | { kind: "tile"; tile: TileKind }
  | { kind: "start" }
  | { kind: "goal" }
  | { kind: "spot" }
  | { kind: "enemy"; enemy: Enemy["kind"] }
  | { kind: "route" };

interface Tool {
  id: string;
  label: string;
  hint: string;
  group: string;
  action: Action;
  art: () => SVGElement;
}

/** What each tool says about itself; some words follow the level's piece, and what it does to a square (a knight lands on it). */
const hints = (piece: string, lands: boolean): Record<string, string> => ({
  wall: "Blocks the way",
  sign: "Blocks the way, and says something",
  rune: `Floor with words on it, read by the ${piece}`,
  gate: "A guard: it asks, and opens for the right answer",
  timed_gate: "Opens and shuts on a clock",
  pit: lands ? "Landing in it loses the run" : "Stepping in loses the run",
  plank: "Picked up, then laid over a pit",
  waypoint: lands ? "Must be landed on" : "Must be crossed",
  gem: lands ? "Collected by landing on it" : "Collected by walking over it",
  key: "Picked up with pick_up(), and kept in the satchel",
  door: "Opens only for a piece carrying its key",
  patrol: "Walks a route, or stands guard",
  chaser: `Steps toward the ${piece}`,
  rook: "Stands still and attacks along its rank and file",
  bishop: "Stands still and attacks along its diagonals",
});
const title = (text: string) => text.replace("_", " ").replace(/^./, (c) => c.toUpperCase());
const glyph = (text: string) => (): SVGElement => svg("text", { x: 0, y: 12, "text-anchor": "middle", class: "pal-glyph" }, text) as unknown as SVGElement;

/** The palette: the sprite registry's tiles and enemies (a new one appears here by being added there), and the rest. */
function buildTools(options: EditorOptions, piece: string): Tool[] {
  const HINTS = hints(piece, options.landing.includes(piece));
  const tileTool = (kind: TileKind, art: () => SVGElement): Tool => ({
    id: kind,
    label: title(kind),
    hint: HINTS[kind] ?? "",
    group: (options.tiles[kind]?.needs.length ?? 0) > 0 ? "Words" : "Ground",
    action: { kind: "tile", tile: kind },
    art,
  });
  // the key and the door are drawn by their own code (keyDoor.ts), not as a plain tile sprite
  const tiles = [
    ...(Object.keys(TILE_SPRITE) as Array<keyof typeof TILE_SPRITE>).map((kind) => tileTool(kind, () => tileSprite(TILE_SPRITE[kind]))),
    tileTool("key", () => keyArt("key")),
    tileTool("door", () => doorArt("key", false)),
  ];
  const enemies = (Object.keys(ENEMY_SPRITE) as Array<Enemy["kind"]>).map((kind): Tool => ({
    id: kind,
    label: title(kind),
    hint: HINTS[kind] ?? "",
    group: "Enemies",
    action: { kind: "enemy", enemy: kind },
    art: () => enemySprite(ENEMY_SPRITE[kind], "rest"),
  }));
  return [
    { id: "select", label: "Select", hint: "Pick a square or an enemy to change it; drag the start, goal or an enemy to move it", group: "Tools", action: { kind: "select" }, art: glyph("↖") },
    { id: "erase", label: "Erase", hint: "Takes away what's on a square", group: "Tools", action: { kind: "erase" }, art: glyph("✕") },
    ...tiles.filter((tool) => tool.group === "Ground"),
    ...tiles.filter((tool) => tool.group === "Words"),
    { id: "start", label: "Start", hint: `Where the ${piece} begins (R turns it)`, group: "Start and goal", action: { kind: "start" }, art: () => hero(wornPiece(piece), "north") },
    { id: "goal", label: "Goal", hint: "Where the run must end", group: "Start and goal", action: { kind: "goal" }, art: () => goalSprite() },
    { id: "spot", label: "Hidden goal", hint: "Squares the goal might be on: the code must work whichever it is", group: "Start and goal", action: { kind: "spot" }, art: glyph("?") },
    ...enemies,
    { id: "route", label: "Route", hint: "Click squares to add corners to the chosen patrol's route", group: "Enemies", action: { kind: "route" }, art: glyph("⤳") },
  ];
}

// -- the screen -----------------------------------------------------------------------------------------------------

/**
 * The Sandbox's scratch level (QA-061) opened in the editor: `first` is the level, `save` keeps it (in place of My levels), and
 * `startOver` gives the starting level back. Without what is about naming and publishing a level: no title, brief, difficulty,
 * hints, solvability check, Export, Save to the repo, Share or way back to My levels, and the main button goes to the level screen.
 */
interface ScratchMode {
  first: Draft;
  save(draft: Draft): void;
  startOver(): Draft;
}

export function mountEditor(root: HTMLElement, client: PyClient, id: string, onTitle: (title: string) => void, scratch?: ScratchMode): () => void {
  const first = scratch ? scratch.first : drafts.load(id);
  const persist = scratch ? scratch.save : (draft: Draft) => drafts.save(draft);
  if (!first) {
    root.replaceChildren(h("div", { class: "editor-missing" }, h("h1", {}, "No such level"), h("p", {}, "This level isn't saved in this browser."), h("a", { class: "btn", href: "#/editor" }, "← My levels")));
    return () => {};
  }

  const history = new History<Draft>(first);
  let revision = 0;
  let options: EditorOptions | null = null;
  let tools: Tool[] = [];
  let toolsPiece = first.piece; // the piece the palette's words and Start picture were made for
  let tool: Tool | null = null;
  let cursor: Pos = first.start;
  let anchor: Pos | null = null; // one corner of a rectangle, with the cursor the other (Shift + arrows)
  let selection: Selection = null;
  let tab: Tab = "level";
  let verdict: Verdict | null = null;
  let board: BoardView | null = null;
  let message = "";
  let painting: { button: number; last: string } | null = null;
  let dragging: { what: "start" | "goal" | "enemy"; index: number } | null = null;
  let fromPanel = false; // the change came from a field in the properties panel: leave that panel alone
  let solveState: SolveState = { kind: "idle" }; // the solvability check (M4.3)
  let solveRun: SolveRun | null = null;
  let boardIndex = 0; // the board being edited, from 0 (M4.3): the draft's own board, or one of its `boards`
  const whole = () => history.current; // the level, every board: what is saved, checked and exported
  let view: { of: Draft; index: number; draft: Draft } | null = null;
  /** The level as the board being edited is: every editing function works on this, and `commit` puts the result back. */
  const draft = (): Draft => {
    if (!view || view.of !== whole() || view.index !== boardIndex) view = { of: whole(), index: boardIndex, draft: viewOf(whole(), boardIndex) };
    return view.draft;
  };

  const host = h("div", { class: "ed-board", tabindex: "0", role: "group", "aria-label": "Level board", "aria-describedby": "ed-status" });
  const status = h("p", { class: "ed-status", id: "ed-status", "aria-live": "polite" });
  const keysHelp = h("p", { class: "ed-keys muted small" }, "Arrows move · Enter paints · Shift+arrows pick a rectangle · 1–9 choose a tool · R turns the start · Ctrl+Z undoes");
  const paletteHost = h("aside", { class: "panel ed-left", "aria-label": "Palette" });
  const propsHost = h("aside", { class: "panel ed-right", "aria-label": "Properties" });
  const confirmHost = h("div", { class: "ed-confirm" });
  const undoButton = h("button", { class: "btn btn-small", onClick: () => undo() }, "Undo");
  const redoButton = h("button", { class: "btn btn-small", onClick: () => redo() }, "Redo");
  const clearButton = h("button", { class: "btn btn-small", onClick: () => askToClear() }, "Clear board");
  const startOverButton = scratch ? h("button", { class: "btn btn-small", onClick: () => askToStartOver() }, "Start over") : null;
  // publishing: not for the Sandbox's scratch level
  const exportButton = scratch ? null : h("button", { class: "btn btn-small", onClick: () => downloadLevel(whole()) }, "Export");
  // dev only (`vite dev` serves the endpoint; a build has neither the button nor the path)
  const saveButton = import.meta.env.DEV && !scratch ? h("button", { class: "btn btn-small", onClick: () => void saveToRepo(false) }, "Save to the repo") : null;
  const shareButton = scratch
    ? null
    : h(
        "button",
        { class: "btn btn-small", "aria-haspopup": "dialog", onClick: () => openShareDialog(client, whole, (lines) => commit(setPar(draft(), lines), `Par is ${lines} lines.`)) },
        "Share…",
      );
  const testButton = h("button", { class: "btn btn-small btn-primary", onClick: () => (location.hash = scratch ? "#/free/sandbox" : `#/editor/${id}/play`) }, scratch ? "Write code" : "Test-play");
  const widthInput = h("input", { type: "number", min: "2", "aria-label": "Width in squares" });
  const heightInput = h("input", { type: "number", min: "2", "aria-label": "Height in squares" });
  widthInput.addEventListener("change", () => resizeTo(Number(widthInput.value), draft().height));
  heightInput.addEventListener("change", () => resizeTo(draft().width, Number(heightInput.value)));
  const toolbar = h(
    "div",
    { class: "toolbar ed-toolbar" },
    scratch ? null : h("a", { class: "btn btn-small", href: "#/editor" }, "← My levels"),
    undoButton,
    redoButton,
    h("span", { class: "ed-sep" }),
    h("span", { class: "ed-size" }, "Size ", widthInput, " × ", heightInput),
    clearButton,
    startOverButton,
    h("span", { class: "grow" }),
    h("span", { class: "muted small" }, "Saved in this browser"),
    exportButton,
    saveButton,
    shareButton,
    testButton,
  );
  const boardRow = h("div", { class: "board-row", role: "group", "aria-label": "Boards" });
  const middle = h("div", { class: "ed-middle" }, boardRow, host, status, keysHelp);
  root.replaceChildren(h("div", { class: "level-editor" }, toolbar, confirmHost, h("div", { class: "ed ed-a" }, paletteHost, middle, propsHost)));
  host.replaceChildren(h("p", { class: "muted" }, "Setting up the editor…"));

  const checker = new Checker(client, (next) => {
    verdict = next;
    if (drawnFromEngine !== (!!verdict.level && verdict.revision === revision)) renderBoard();
    else renderMarks(); // only the problem rings can have changed
    renderToolbar();
    renderBoardRow();
    refreshSolve();
    renderProblemsOnly(); // not the whole panel: a field being typed in keeps its focus
  });

  // -- changing the draft ------------------------------------------------------------------------------------------

  function say(text: string): void {
    message = text;
    renderStatus();
  }

  function commit(next: Draft, note?: string, burst?: string): void {
    history.set(commitBoard(whole(), boardIndex, next), burst);
    changed(note);
  }

  /** A change to the level as a whole (a board added or removed), and the board to be on afterwards. */
  function commitBoards(edit: BoardEdit): void {
    if ("refused" in edit) return say(edit.refused);
    boardIndex = edit.index;
    selection = null;
    anchor = null;
    history.set(edit.draft);
    changed(edit.note);
    drawProps();
  }

  function switchBoard(index: number): void {
    if (index === boardIndex || index >= boardCount(whole())) return;
    boardIndex = index;
    selection = null;
    anchor = null;
    keepInside();
    message = `Editing ${boardName(index)}.`;
    renderBoard();
    renderStatus();
    renderToolbar();
    renderBoardRow();
    drawProps();
    host.focus();
  }

  function renderBoardRow(): void {
    const total = boardCount(whole());
    const problemOn = verdict?.problem && verdict.revision === revision ? verdict.problem.board : 0;
    boardRow.replaceChildren(
      h("span", { class: "field-label" }, "Boards"),
      ...Array.from({ length: total }, (_, i) =>
        h(
          "button",
          { class: "board-tab", "aria-pressed": String(i === boardIndex), onClick: () => switchBoard(i) },
          boardName(i),
          problemOn === i + 1 ? h("span", { class: "problem-badge", "aria-hidden": "true" }, "!") : null,
          problemOn === i + 1 ? h("span", { class: "sr-only" }, " has a problem") : null,
        ),
      ),
      h("button", { class: "btn btn-small", onClick: () => commitBoards(addBoard(whole(), boardIndex, options?.max_boards ?? 6)) }, "+ Add a board"),
      h("span", { class: "grow" }),
      h("button", { class: "btn btn-small btn-danger", disabled: total < 2, onClick: askToRemove }, "Remove this board"),
    );
  }

  // -- the solvability check ---------------------------------------------------------------------------------------

  const refreshSolve = () => propsHost.querySelector(".solve-box")?.replaceWith(propsContext().solve());

  /** The check is now in this state, with this search running (none, once it has ended), and the box shows it. */
  function settle(state: SolveState, run: SolveRun | null = null): void {
    solveRun = run;
    solveState = state;
    refreshSolve();
  }

  function startCheck(): void {
    if (!verdict?.level || verdict.revision !== revision) return;
    solveRun?.cancel();
    const about = revision;
    settle({ kind: "searching", progress: null });
    solveRun = startSolve(client, draftToLevelData(whole()), {
      progress: (progress) => settle({ kind: "searching", progress }, solveRun),
      done: (progress) => settle({ kind: "done", revision: about, progress }),
      failed: (message) => settle({ kind: "failed", message }),
    });
  }

  function cancelCheck(note?: string): void {
    solveRun?.cancel();
    settle({ kind: "idle", note });
  }

  function askToRemove(): void {
    const index = boardIndex;
    ask(`Remove ${boardName(index)}? You can undo it.`, "Yes, remove it", "Keep it", () => commitBoards(removeBoard(whole(), index)));
  }

  /** The draft is different now (a change, an undo or a redo): save it, ask the engine, redraw. */
  function changed(note?: string): void {
    revision++;
    persist(whole());
    onTitle(whole().title);
    checker.ask(whole(), revision);
    if (note !== undefined) message = note;
    boardIndex = Math.min(boardIndex, boardCount(whole()) - 1); // an undo can take a board away
    keepInside();
    if (options && whole().piece !== toolsPiece) {
      // the palette's words and the Start picture follow the piece; the chosen tool stays chosen
      tools = buildTools(options, whole().piece);
      toolsPiece = whole().piece;
      tool = tools.find((t) => t.id === tool?.id) ?? null;
      renderPalette();
    }
    renderBoard();
    renderStatus();
    renderToolbar();
    renderBoardRow();
    if (fromPanel) renderProblemsOnly();
    else drawProps();
    if (solveState.kind === "searching") cancelCheck("The level changed, so the search stopped.");
    else refreshSolve(); // an answer for an older level says so
  }

  /** After a change (a smaller board, an undo) the cursor, rectangle and selection must still be on the board. */
  function keepInside(): void {
    const { width, height } = draft();
    const clamp = ([x, y]: Pos): Pos => [Math.min(x, width - 1), Math.min(y, height - 1)];
    cursor = clamp(cursor);
    if (anchor) anchor = clamp(anchor);
    if (selection?.kind === "enemy" && !draft().enemies[selection.index]) selection = null;
    if (selection?.kind === "square" && (selection.pos[0] >= width || selection.pos[1] >= height)) selection = null;
  }

  /** Undo or redo one step (a question waiting to be answered is dropped: it was about the draft before). */
  function step(go: () => Draft | null, note: string): void {
    if (!go()) return;
    confirmHost.replaceChildren();
    changed(note);
  }
  const undo = () => step(() => history.undo(), "Undone.");
  const redo = () => step(() => history.redo(), "Redone.");

  /** A question in the page with a yes and a no; the board gets the focus back once it's answered. */
  function ask(question: string, yes: string, no: string, onYes: () => void, onNo?: () => void, escKeeps = false): void {
    const step = confirmStep(question, yes, no, (confirmed) => {
      confirmHost.replaceChildren();
      if (confirmed) onYes();
      else onNo?.();
      host.focus();
    });
    // Esc answers the "no" (and is not left for the app's Esc, which opens Settings)
    if (escKeeps) step.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      step.querySelectorAll("button")[1]?.click();
    });
    confirmHost.replaceChildren(step);
  }

  /** Save the whole level (and its kept solution) as drafts/<id>.yaml, asking before it replaces one. Dev only. */
  async function saveToRepo(overwrite: boolean): Promise<void> {
    if (!import.meta.env.DEV) return;
    const solution = readSolution(whole());
    try {
      const response = await fetch(SAVE_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, yaml: draftToYaml(whole()), ...(solution ? { solution } : {}), overwrite }),
      });
      const result = (await response.json().catch(() => ({}))) as { saved?: string[]; removed?: string[]; exists?: boolean; reason?: string };
      if (response.ok && result.exists) return ask(`drafts/${id}.yaml exists. Replace it?`, "Yes, replace it", "Keep it", () => void saveToRepo(true), () => say("Not saved."), true);
      if (response.ok && result.saved) {
        // a draft is work in progress, so a level the engine refuses is saved too, with a word about it
        const refused = verdict?.problem && verdict.revision === revision;
        return say(
          `Saved ${result.saved.join(" and ")}.` +
            (result.removed?.length ? ` Removed the old ${result.removed.join(" and ")}.` : "") +
            (refused ? " The engine refuses this level as it stands (see Problems)." : ""),
        );
      }
      say(`Not saved: ${result.reason ?? `the server said ${response.status}`}`);
    } catch {
      say("Not saved: the dev server didn't answer.");
    }
  }

  const askToClear = () => ask("Clear every tile, enemy and ? square? The start and the goal stay. You can undo it.", "Yes, clear the board", "Keep it", () => commit(clearBoard(draft()), "Cleared the board."));

  /** The Sandbox's own reset: the starting board and the starting code (the kept ones go), from the first board. */
  const askToStartOver = () =>
    ask("Start over with an empty 8 × 8 board and the starting code? Your code goes too.", "Yes, start over", "Keep it", () => {
      boardIndex = 0;
      selection = null;
      anchor = null;
      history.set(scratch!.startOver());
      changed("Started over.");
      drawProps();
    });

  function resizeTo(width: number, height: number): void {
    const max = options?.max_side ?? 12;
    const [w, h2] = [Math.min(max, Math.max(2, Math.round(width) || 2)), Math.min(max, Math.max(2, Math.round(height) || 2))];
    if (w === draft().width && h2 === draft().height) return renderToolbar();
    const { draft: next, lost } = resize(draft(), w, h2);
    if (!lost.length) return commit(next, `The board is ${w} × ${h2}.`);
    ask(`A ${w} × ${h2} board drops ${lost.join(", ")}. Make it smaller anyway?`, "Yes, make it smaller", "Keep the size", () => commit(next, `The board is ${w} × ${h2}.`), renderToolbar);
  }

  // -- tools applied -----------------------------------------------------------------------------------------------

  const needs = (tile: TileKind) => options?.tiles[tile]?.needs ?? [];

  function editFor(d: Draft, pos: Pos, action: Action): Edit {
    switch (action.kind) {
      case "erase":
        return erase(d, pos);
      case "tile":
        return paint(d, pos, action.tile, needs(action.tile));
      case "start":
        return placeStart(d, pos);
      case "goal":
        return placeGoal(d, pos);
      case "spot":
        return boardIndex > 0 ? { refused: "Hidden-goal squares (?) are only on Board 1." } : toggleSpot(d, pos);
      case "enemy":
        return placeEnemy(d, pos, action.enemy);
      case "route":
        return selection?.kind === "enemy" ? extendRoute(d, selection.index, pos) : { refused: "Choose a patrol first: use the Select tool on it." };
      case "select":
        return { refused: "" };
    }
  }

  /** Apply the tool (or `override`, for a right-click erase) to one square. */
  function applyAt(pos: Pos, override?: Action): void {
    const action = override ?? tool?.action;
    if (!action) return;
    if (action.kind === "select") return selectAt(pos);
    const edit = editFor(draft(), pos, action);
    if ("refused" in edit) return say(edit.refused);
    commit(edit.draft, edit.note);
    if (action.kind === "enemy") select({ kind: "enemy", index: edit.draft.enemies.length - 1 });
    else if (action.kind === "tile" && needs(action.tile).length > 0) select({ kind: "square", pos });
  }

  /** The tool across the rectangle between the anchor and the cursor (only tiles and erasing make sense over many squares). */
  function applyRectangle(override?: Action): void {
    const action = override ?? tool?.action;
    if (!anchor) return applyAt(cursor, override);
    if (action?.kind !== "tile" && action?.kind !== "erase") return say("Only a tile or Erase can fill a rectangle.");
    const edit = fill(draft(), anchor, cursor, (d, pos) => editFor(d, pos, action));
    if ("refused" in edit) say(edit.refused);
    else commit(edit.draft, edit.note);
    anchor = null;
    renderMarks();
  }

  function selectAt(pos: Pos): void {
    const enemy = enemyAt(draft(), pos);
    select(enemy >= 0 ? { kind: "enemy", index: enemy } : { kind: "square", pos });
  }

  function select(next: Selection): void {
    selection = next;
    if (next?.kind === "enemy") tab = "enemy";
    else if (next?.kind === "square") tab = "square";
    renderMarks();
    drawProps();
    renderStatus();
  }

  function chooseTool(next: Tool): void {
    tool = next;
    anchor = null;
    renderPalette();
    renderMarks();
    say(`${next.label}: ${next.hint}.`);
  }

  // -- drawing -----------------------------------------------------------------------------------------------------

  /** What the board shows: the engine's own description when it has accepted this very draft (it knows what attacks what), else the draft's. */
  function levelToDraw(): LevelInfo {
    const accepted = verdict?.level && verdict.revision === revision ? verdict.level : null;
    return (boardIndex > 0 ? accepted?.boards[boardIndex] : accepted) ?? draftToLevelInfo(draft());
  }

  let marksLayer: SVGGElement | null = null;

  /** Only the marks over the board: where the cursor, the selection and a rectangle are. */
  function renderMarks(): void {
    if (!marksLayer?.isConnected) return renderBoard();
    const next = marks(draft());
    marksLayer.replaceWith(next);
    marksLayer = next;
  }

  let drawnFromEngine = false;

  function renderBoard(): void {
    if (!options) return;
    const d = draft();
    drawnFromEngine = !!verdict?.level && verdict.revision === revision;
    board?.dispose();
    board = new BoardView(levelToDraw());
    marksLayer = marks(d);
    board.element.append(marksLayer);
    host.replaceChildren(board.element);
  }

  const square = ([x, y]: Pos, height: number): [number, number] => [M + x * S, (height - 1 - y) * S];
  const box = (pos: Pos, height: number, className: string, inset = 3) => {
    const [x, y] = square(pos, height);
    return svg("rect", { x: x + inset, y: y + inset, width: S - 2 * inset, height: S - 2 * inset, class: className });
  };

  /** The cursor, the selection, a rectangle in progress and the problems, drawn over the board. */
  function marks(d: Draft): SVGGElement {
    const layer = svg("g", { class: "ed-marks", "aria-hidden": "true" });
    if (anchor) {
      const [x0, y0] = [Math.min(anchor[0], cursor[0]), Math.min(anchor[1], cursor[1])];
      const [x1, y1] = [Math.max(anchor[0], cursor[0]), Math.max(anchor[1], cursor[1])];
      const [left, top] = square([x0, y1], d.height);
      layer.append(svg("rect", { x: left, y: top, width: (x1 - x0 + 1) * S, height: (y1 - y0 + 1) * S, class: "ed-rectangle" }));
    }
    const target = selection?.kind === "square" ? selection.pos : selection?.kind === "enemy" ? d.enemies[selection.index]?.start : undefined;
    if (target) {
      const [x, y] = square(target, d.height);
      const b = 12;
      layer.append(
        box(target, d.height, "ed-selected", 2),
        svg("path", { d: `M ${x + 2} ${y + 2 + b} V ${y + 2} H ${x + 2 + b} M ${x + S - 2 - b} ${y + 2} H ${x + S - 2} V ${y + 2 + b} M ${x + S - 2} ${y + S - 2 - b} V ${y + S - 2} H ${x + S - 2 - b} M ${x + 2 + b} ${y + S - 2} H ${x + 2} V ${y + S - 2 - b}`, class: "ed-brackets" }),
      );
    }
    layer.append(box(cursor, d.height, "ed-cursor"));
    const problem = verdict?.problem;
    if (problem && problem.board === boardIndex + 1) {
      const rung = [...problem.squares, ...(problem.enemy !== null && d.enemies[problem.enemy] ? [d.enemies[problem.enemy]!.start] : [])];
      for (const pos of rung) {
        const [x, y] = square(pos, d.height);
        layer.append(box(pos, d.height, "ed-problem", 1), svg("circle", { cx: x + S - 10, cy: y + 10, r: 9, class: "ed-badge" }), svg("text", { x: x + S - 10, y: y + 15, "text-anchor": "middle", class: "ed-badge-mark" }, "!"));
      }
    }
    return layer;
  }

  function renderPalette(): void {
    const groups = [...new Set(tools.map((t) => t.group))];
    paletteHost.replaceChildren(
      ...groups.map((group) =>
        h(
          "section",
          { class: "pal-group" },
          h("h3", { class: "pal-title" }, group),
          h(
            "div",
            { class: "pal-tools" },
            ...tools
              .filter((t) => t.group === group)
              .map((t) => {
                const number = tools.indexOf(t) + 1;
                const on = tool === t;
                return h(
                  "button",
                  { class: `tool${on ? " active" : ""}`, "aria-pressed": String(on), title: `${t.label}: ${t.hint}`, onClick: () => (sound.play("menu_move"), chooseTool(t), host.focus()) },
                  h("span", { class: "pal-art", "aria-hidden": "true" }, svg("svg", { viewBox: "-32 -32 64 64", class: "pal-sprite" }, t.art()) as unknown as Node),
                  h("span", { class: "tool-name" }, t.label),
                  number <= 9 ? h("kbd", { "aria-hidden": "true" }, String(number)) : null,
                );
              }),
          ),
        ),
      ),
    );
  }

  function describeSquare(pos: Pos): string {
    const d = draft();
    const here = occupantOf(d, pos);
    const cell = d.cells[pos[1]]![pos[0]]!;
    const parts = [here === "start" ? `start, facing ${d.facing}` : here === "goal" ? "goal" : here === "spot" ? "a square the goal might be on" : here === "enemy" ? `enemy ${enemyAt(d, pos) + 1}: ${d.enemies[enemyAt(d, pos)]!.kind}` : ""];
    if (cell.tile !== "floor") parts.push(cell.tile.replace("_", " "));
    return parts.filter(Boolean).join(", ") || "floor";
  }

  function renderStatus(): void {
    const where = `${boardCount(whole()) > 1 ? `${boardName(boardIndex)} · ` : ""}${squareName(cursor)} · ${describeSquare(cursor)}`;
    const doing = anchor ? ` · rectangle to ${squareName(anchor)}: Enter fills it` : tool ? ` · Enter: ${tool.label.toLowerCase()}` : "";
    status.replaceChildren(h("strong", {}, where), doing, ...(message ? [h("span", { class: "ed-note" }, ` — ${message}`)] : []));
  }

  function renderToolbar(): void {
    undoButton.disabled = !history.canUndo;
    redoButton.disabled = !history.canRedo;
    widthInput.max = heightInput.max = String(options?.max_side ?? 12);
    widthInput.value = String(draft().width);
    heightInput.value = String(draft().height);
    // test-play opens the level the engine has accepted, so it waits for the engine's answer to this very draft
    const checked = verdict && verdict.revision === revision;
    testButton.disabled = !checked || !verdict?.level;
    testButton.title = !verdict || !checked ? "Checking the level…" : verdict.problem ? `Fix the problem first: ${verdict.problem.message}` : scratch ? "Write code against this board" : "Play this level, with the real level screen";
  }

  // -- the kept solution's length, which only the engine counts ----------------------------------------------------

  let counted: { text: string; lines: number | null } = { text: "", lines: null };

  /** The engine's line count for the kept solution, when it is known for the text kept now; asks for it otherwise. */
  function solutionLines(): number | null {
    const text = readSolution(whole());
    if (!text) return null;
    if (counted.text === text) return counted.lines;
    counted = { text, lines: null };
    void client.call("codeLines", { code: text }).then(
      (lines) => {
        if (!live || counted.text !== text) return; // the solution has changed since: that answer is stale
        counted = { text, lines };
        drawProps();
      },
      () => {}, // no count: the panel keeps saying "counting"
    );
    return null;
  }

  const propsContext = () => ({
    draft: draft(),
    level: whole(),
    solutionLines: solutionLines(),
    options: options!,
    scratch: !!scratch,
    selection,
    tab,
    problem: verdict?.problem ?? null,
    checking: !!verdict && verdict.revision !== revision,
    info: verdict?.level && verdict.revision === revision ? verdict.level : null,
    change: (next: Draft | ((current: Draft) => Draft), burst?: string, redraw = false) => {
      fromPanel = !redraw;
      commit(typeof next === "function" ? next(draft()) : next, undefined, burst);
      fromPanel = false;
    },
    current: draft,
    solve: () =>
      renderSolve({
        state: solveState,
        revision,
        canCheck: !!verdict?.level && verdict.revision === revision,
        whyNot: verdict?.problem ? `Fix the problem first: ${verdict.problem.message}` : "Checking the level…",
        start: startCheck,
        cancel: () => cancelCheck(),
      }),
    select,
    say,
    setTab: (next: Tab) => {
      tab = next;
      drawProps();
    },
    goTo: (problem: Problem) => {
      if (problem.board - 1 !== boardIndex && problem.board <= boardCount(whole())) switchBoard(problem.board - 1);
      const pos = problem.squares[0] ?? (problem.enemy !== null ? draft().enemies[problem.enemy]?.start : undefined);
      if (problem.field === "goal" && !pos) {
        const goal = tools.find((t) => t.id === "goal");
        if (goal) chooseTool(goal);
        host.focus();
      } else if (pos) {
        cursor = pos;
        select(problem.enemy !== null && draft().enemies[problem.enemy] ? { kind: "enemy", index: problem.enemy } : { kind: "square", pos });
        host.focus();
      } else {
        tab = TAB_OF_FIELD[problem.field ?? ""] ?? "level";
        drawProps();
        propsHost.querySelector<HTMLElement>(`[data-field="${problem.field ?? ""}"] :is(input, textarea, select)`)?.focus();
      }
    },
  });

  function drawProps(): void {
    if (options) propsHost.replaceChildren(renderProps(propsContext()));
  }

  /** Only the problems list and what the player will read: what a verdict or a change made in a field can alter, so the field keeps its focus. */
  function renderProblemsOnly(): void {
    if (!options) return;
    propsHost.querySelector(".ed-problems")?.replaceWith(renderProblems(propsContext()));
    propsHost.querySelector(".rules-read")?.replaceWith(readAloud(propsContext()));
  }

  // -- the mouse ---------------------------------------------------------------------------------------------------

  function squareAtPointer(event: PointerEvent): Pos | null {
    const element = board?.element;
    const matrix = element?.getScreenCTM();
    if (!element || !matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const x = Math.floor((point.x - M) / S);
    const y = draft().height - 1 - Math.floor(point.y / S);
    return x >= 0 && y >= 0 && x < draft().width && y < draft().height ? [x, y] : null;
  }

  host.addEventListener("pointerdown", (event) => {
    const pos = squareAtPointer(event);
    if (!pos || !options) return;
    host.focus();
    cursor = pos;
    anchor = null;
    host.setPointerCapture(event.pointerId);
    if (event.button === 2) {
      history.begin();
      painting = { button: 2, last: pos.join(",") };
      applyAt(pos, { kind: "erase" });
      return;
    }
    if (event.button !== 0) return;
    if (tool?.action.kind === "select") {
      const d = draft();
      const here = occupantOf(d, pos);
      dragging = here === "start" || here === "goal" ? { what: here, index: 0 } : here === "enemy" ? { what: "enemy", index: enemyAt(d, pos) } : null;
      selectAt(pos);
      return;
    }
    history.begin();
    const action = tool?.action.kind;
    painting = { button: 0, last: action === "tile" || action === "erase" || action === "start" || action === "goal" ? pos.join(",") : "" };
    applyAt(pos);
  });

  host.addEventListener("pointermove", (event) => {
    const pos = squareAtPointer(event);
    if (!pos || (cursor[0] === pos[0] && cursor[1] === pos[1])) return;
    cursor = pos;
    if (painting && painting.last && painting.last !== pos.join(",")) {
      painting.last = pos.join(",");
      applyAt(pos, painting.button === 2 ? { kind: "erase" } : undefined);
    } else renderMarks();
    renderStatus();
  });

  const endPointer = (event: PointerEvent) => {
    if (dragging) {
      const pos = squareAtPointer(event);
      const move = dragging;
      dragging = null;
      const d = draft();
      const from = move.what === "start" ? d.start : move.what === "goal" ? d.goal : d.enemies[move.index]?.start;
      if (pos && from && (from[0] !== pos[0] || from[1] !== pos[1])) {
        const edit = move.what === "start" ? placeStart(d, pos) : move.what === "goal" ? placeGoal(d, pos) : moveEnemy(d, move.index, pos);
        if ("refused" in edit) say(edit.refused);
        else {
          commit(edit.draft, edit.note);
          if (move.what === "enemy") select({ kind: "enemy", index: move.index });
        }
      }
    }
    if (painting) history.end();
    painting = null;
  };
  host.addEventListener("pointerup", endPointer);
  host.addEventListener("pointercancel", endPointer);
  host.addEventListener("contextmenu", (event) => event.preventDefault());

  // -- the keyboard ------------------------------------------------------------------------------------------------

  const MOVES: Record<string, Pos> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

  host.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !options) return;
    const move = MOVES[event.key];
    if (move) {
      if (event.shiftKey) anchor ??= cursor;
      else anchor = null;
      cursor = [Math.min(draft().width - 1, Math.max(0, cursor[0] + move[0])), Math.min(draft().height - 1, Math.max(0, cursor[1] + move[1]))];
      sound.play("menu_move");
    } else if (event.key === "Enter" || event.key === " ") {
      if (anchor) applyRectangle();
      else if (tool?.action.kind === "select") selectAt(cursor);
      else {
        history.begin();
        applyAt(cursor);
        history.end();
      }
    } else if (event.key === "Delete" || event.key === "Backspace") {
      history.begin();
      applyRectangle({ kind: "erase" });
      history.end();
    } else if (event.key === "Escape" && anchor) {
      anchor = null;
    } else if (/^[1-9]$/.test(event.key) && tools[Number(event.key) - 1]) {
      chooseTool(tools[Number(event.key) - 1]!);
    } else if (event.key === "[" || event.key === "]") {
      const at = tool ? tools.indexOf(tool) : 0;
      chooseTool(tools[(at + (event.key === "]" ? 1 : tools.length - 1)) % tools.length]!);
    } else if (event.key === "r" || event.key === "R") {
      const edit = rotateStart(draft());
      if ("draft" in edit) commit(edit.draft, edit.note);
    } else return;
    event.preventDefault();
    renderMarks();
    renderStatus();
  });

  // undo and redo anywhere on the screen but inside a text field, which has its own
  const onKey = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select")) return;
    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey) undo();
    else if (key === "y" || (key === "z" && event.shiftKey)) redo();
    else return;
    event.preventDefault();
  };
  document.addEventListener("keydown", onKey);

  // -- start up ----------------------------------------------------------------------------------------------------

  let live = true;
  onTitle(first.title);
  renderToolbar();
  void (async () => {
    try {
      await client.ready();
      const loaded = await editorOptions(client);
      if (!live) return;
      options = loaded;
      tools = buildTools(options, first.piece);
      toolsPiece = first.piece;
      tool = tools.find((t) => t.id === "select") ?? tools[0] ?? null;
      renderPalette();
      renderToolbar();
      renderBoard();
      renderStatus();
      drawProps();
      renderBoardRow();
      checker.ask(whole(), revision);
    } catch (error) {
      host.replaceChildren(h("p", { class: "muted" }, `Python couldn't start: ${String(error)}`));
    }
  })();

  return () => {
    live = false;
    solveRun?.cancel();
    checker.stop();
    document.removeEventListener("keydown", onKey);
    board?.dispose();
    if (revision > 0) persist(whole()); // only a level that was changed counts as edited
  };
}
