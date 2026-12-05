// The level editor's properties panel (M4.2): the Level, Square and Enemy tabs, and the Problems list.
// It builds plain DOM from the draft, and reports every change through `change`; it never judges anything
// (the engine does, and its problem arrives here already placed).
import { capitalise, copyKeys, DETAIL_KEYS, PLAIN_ENEMY_KEYS, squareName, words, type Cell, type Draft, type DraftEnemy } from "../editor/draft";
import { keyNames, namesInLevel, typedName } from "../editor/keys";
import { removeCorner, removeEnemy, withCell, withEnemy, withPiece, type Edit } from "../editor/edit";
import type { Problem } from "../editor/problems";
import { followPiece } from "../editor/scratch";
import type { Clock, EditorOptions, LevelInfo, Pos } from "../py/protocol";
import { readDifficulty, setDifficulty } from "../editor/rules";
import { h } from "./dom";
import { DIFFICULTY_WORDS } from "./tags";
import { hintsFields, rulesFields } from "./editorRules";
import { check, field, numberInput, select, textArea, textInput } from "./editorFields";

export type Selection = { kind: "square"; pos: Pos } | { kind: "enemy"; index: number } | null;
export type Tab = "level" | "rules" | "hints" | "square" | "enemy";

export interface PropsContext {
  draft: Draft;
  level: Draft; // the whole level, every board: `draft` is only the board being edited
  options: EditorOptions;
  selection: Selection;
  tab: Tab;
  problem: Problem | null;
  scratch: boolean; // the Sandbox's scratch level: no title, brief, trains, difficulty, Hints tab or solvability check
  checking: boolean; // the problem shown is for an older draft
  info: LevelInfo | null; // the engine's description of this very draft, when it accepts it: what the player will read
  solutionLines: number | null; // the engine's count of the kept solution's lines; null when none is kept or it hasn't answered
  // A change made in the panel, as the draft it makes or an update of the draft *as it is now* (a field's closure holds
  // the draft the panel was drawn from, which an earlier change in another field has already moved on from). Typing in a
  // field is one undo step (`burst`); `redraw` rebuilds the panel after a change that alters its fields.
  change(next: Draft | ((current: Draft) => Draft), burst?: string, redraw?: boolean): void;
  current(): Draft;
  solve(): HTMLElement; // the solvability check's box (editorSolve.ts), kept up to date by the screen
  select(selection: Selection): void;
  say(text: string): void;
  setTab(tab: Tab): void;
  goTo(problem: Problem): void;
}

const TABS: Array<[Tab, string]> = [
  ["level", "Level"],
  ["rules", "Rules"],
  ["hints", "Hints"],
  ["square", "Square"],
  ["enemy", "Enemy"],
];

export function renderProps(ctx: PropsContext): HTMLElement {
  const shown = TABS.filter(([id]) => !(ctx.scratch && id === "hints")); // the Sandbox's scratch level has no hints to write
  const tabs = h(
    "div",
    { class: "tabs", role: "tablist", "aria-label": "Properties" },
    ...shown.map(([id, label]) =>
      h("button", { class: `tab${ctx.tab === id ? " active" : ""}`, role: "tab", "aria-selected": String(ctx.tab === id), onClick: () => ctx.setTab(id) }, label),
    ),
  );
  const body = { level: levelFields, rules: rulesFields, hints: hintsFields, square: squareFields, enemy: enemyFields }[ctx.tab](ctx);
  return h("div", { class: "props" }, tabs, h("div", { class: "props-scroll", role: "tabpanel" }, body, renderProblems(ctx), ctx.scratch ? null : ctx.solve())); // no solvability check: nobody is asked to solve it
}

// -- the Level tab ----------------------------------------------------------------------------------------------

/** "None", then "1 · pass" … "5 · while True:"; a choice's place in the list is its difficulty. */
const DIFFICULTY_CHOICES = ["None", ...DIFFICULTY_WORDS.map((word, i) => `${i + 1} · ${word}`)];

function levelFields(ctx: PropsContext): HTMLElement {
  const { draft, options } = ctx;
  const abilities = options.pieces[draft.piece] ?? [];
  const pieceNames = Object.keys(options.pieces);
  const titleLimit = options.limits.title;
  return h(
    "div",
    { class: "props-body" },
    // the Sandbox's scratch level is never named or listed, so it has none of these four
    ...(ctx.scratch
      ? []
      : [
          // the title stops where the engine's limit does (QA-046); typing past it isn't possible, so no row of My levels is refused for it
          field("Title", textInput(draft.title, (title) => ctx.change((d) => ({ ...d, title }), "title"), titleLimit ? { maxlength: String(titleLimit) } : {}), undefined, "title"),
          field("Brief", textArea(draft.brief, 3, (brief) => ctx.change((d) => ({ ...d, brief }), "brief")), "What the player is asked to do.", "brief"),
          field("What it trains", textInput(draft.trains, (trains) => ctx.change((d) => ({ ...d, trains }), "trains")), "A few words, shown above the challenge.", "trains"),
          field(
            "Difficulty",
            select(DIFFICULTY_CHOICES[readDifficulty(draft) ?? 0]!, DIFFICULTY_CHOICES, (choice) => ctx.change((d) => setDifficulty(d, DIFFICULTY_CHOICES.indexOf(choice) || null))),
            "How hard it is, for Free Play's lists. Shown as a tag; never on the board.",
            "difficulty",
          ),
        ]),
    field(
      "Piece",
      select(capitalise(draft.piece), pieceNames.map(capitalise), (shown) => {
        const piece = pieceNames.find((name) => capitalise(name) === shown) ?? draft.piece;
        // the abilities and their heading change with the piece, so the panel is drawn again; the Sandbox's untouched starter goes with the piece, in the same step
        ctx.change(
          (d) => {
            const next = withPiece(d, piece, options.pieces[piece] ?? []);
            return ctx.scratch ? followPiece(next) : next;
          },
          undefined,
          true,
        );
      }),
      undefined,
      "piece",
    ),
    h(
      "fieldset",
      { class: "field", "data-field": "api" },
      h("legend", { class: "field-label" }, `The ${draft.piece} can`),
      h(
        "div",
        { class: "checks" },
        ...abilities.map((name) =>
          check(h("code", {}, name), draft.api.includes(name), (on) => ctx.change((d) => ({ ...d, api: abilities.filter((a) => (a === name ? on : d.api.includes(a))) }))),
        ),
      ),
    ),
    h(
      "div",
      { class: "field-row" },
      field("Starts facing", select(draft.facing, options.facings, (facing) => ctx.change((d) => ({ ...d, facing: facing as Draft["facing"] }))), undefined, "start"),
      field("Planks to start with", numberInput(draft.planks, 0, (planks) => ctx.change((d) => ({ ...d, planks: planks ?? 0 }), "planks"))),
    ),
  );
}

// -- the Square tab ------------------------------------------------------------------------------------------------

const DETAIL_LABELS: Record<string, Record<string, string>> = {
  sign: { text: "Words on the sign" },
  rune: { text: "What the rune says" },
  gate: { passphrase: "The answer that opens it", question: "What the guard asks (optional)", label: "A word on the gate (optional)" },
  timed_gate: { every: "Opens and shuts every … ticks", open: "Open for … of those ticks", clock: "Ticks with" },
  key: { name: "The key's name" },
  door: { key: "The key it wants" },
};
const DETAIL_NOTES: Record<string, string> = {
  name: "Text, or a whole number. A level uses one kind for all its keys.",
  key: "The name of a key on one of the level's boards.",
  passphrase: "Printing exactly this next to the gate opens it. It is never shown to the player.",
  question: "Leave empty and the guard simply waits for the passphrase.",
};
/** What a note says when the level's piece is part of it. */
const notesFor = (piece: string): Record<string, string> => ({ ...DETAIL_NOTES, text: `Shown before the run, and read by the ${piece}.` });

function squareFields(ctx: PropsContext): HTMLElement {
  const { draft, options, selection } = ctx;
  if (selection?.kind !== "square") return h("div", { class: "props-body" }, h("p", { class: "muted" }, "Choose the Select tool and click a square to see what can be set on it."));
  const [x, y] = selection.pos;
  const cell = draft.cells[y]?.[x];
  if (!cell) return h("div", { class: "props-body" }, h("p", { class: "muted" }, "That square is off the board now."));
  const rule = options.tiles[cell.tile] ?? { needs: [], may: [] };
  const keys = [...rule.needs, ...rule.may].sort((a, b) => DETAIL_KEYS.indexOf(a as (typeof DETAIL_KEYS)[number]) - DETAIL_KEYS.indexOf(b as (typeof DETAIL_KEYS)[number]));
  const set = (key: keyof Cell, value: string | number | undefined, burst?: string) => {
    const edited = (old: Cell): Cell => {
      const next: Cell = { ...old };
      if (value === undefined || (value === "" && rule.may.includes(key))) delete next[key];
      else (next as unknown as Record<string, unknown>)[key] = value;
      return next;
    };
    ctx.change((d) => withCell(d, selection.pos, edited(d.cells[y]?.[x] ?? cell)), burst ?? `square:${squareName(selection.pos)}:${key}`);
  };
  const controls = keys.map((key) => {
    const label = DETAIL_LABELS[cell.tile]?.[key] ?? key;
    const k = key as keyof Cell;
    const value = cell[k];
    if (key === "every" || key === "open") return field(label, numberInput(value as number | undefined, 1, (n) => set(k, n)), undefined, key);
    if (key === "clock") return field(label, select((value as string | undefined) ?? options.timed_gate.clock, options.clocks, (c) => set(k, c as Clock)), undefined, key);
    const notes = notesFor(draft.piece);
    if (key === "text") return field(label, textArea((value as string | undefined) ?? "", 3, (t) => set(k, t)), notes[key], key);
    // a key's name and the name a door wants: text or a whole number; a name the level already has keeps its kind, other digits are a number
    if (key === "name" || (key === "key" && cell.tile === "door")) {
      const door = key === "key";
      const input = textInput(value === undefined ? "" : String(value), (t) => set(k, typedName(t, namesInLevel(ctx.level, cell))), door ? { list: "key-names" } : {});
      const control = field(label, input, notes[key], key);
      if (door) control.append(h("datalist", { id: "key-names" }, ...keyNames(ctx.level).map((name) => h("option", { value: String(name) }))));
      return control;
    }
    const note = key === "label" ? `Shown on the gate instead of "?"; up to ${options.limits.label} characters, and the gate needs a question.` : notes[key];
    return field(label, textInput((value as string | undefined) ?? "", (t) => set(k, t)), note, key);
  });
  return h(
    "div",
    { class: "props-body" },
    h("p", { class: "props-what" }, h("strong", {}, squareName(selection.pos)), ` · ${words(cell.tile)}`),
    ...(controls.length ? controls : [h("p", { class: "muted" }, "Nothing else can be set on this one.")]),
  );
}

// -- the Enemy tab --------------------------------------------------------------------------------------------------

function enemyFields(ctx: PropsContext): HTMLElement {
  const { draft, options, selection } = ctx;
  const index = selection?.kind === "enemy" ? selection.index : -1;
  const enemy = draft.enemies[index];
  if (!enemy) return h("div", { class: "props-body" }, h("p", { class: "muted" }, "Choose the Select tool and click an enemy to change it, or pick an enemy from the palette and click a square to add one."));
  const keys = options.enemies[enemy.kind] ?? [];
  const update = (change: (enemy: DraftEnemy) => DraftEnemy, burst?: string, redraw?: boolean) =>
    ctx.change((d) => (d.enemies[index] ? withEnemy(d, index, change(d.enemies[index]!)) : d), burst, redraw);
  const flag = (key: "loop" | "armoured", label: string) => (keys.includes(key) ? check(label, enemy[key] === true, (on) => update((e) => withoutKey(e, key, on ? true : undefined))) : null);
  const route = enemy.route ?? [];
  return h(
    "div",
    { class: "props-body" },
    h("p", { class: "props-what" }, h("strong", {}, `Enemy ${index + 1}`), ` · ${enemy.kind} on ${squareName(enemy.start)}`),
    h(
      "div",
      { class: "field-row" },
      field("Kind", select(enemy.kind, Object.keys(options.enemies), (kind) => update((e) => changeKind(e, kind as DraftEnemy["kind"], options), undefined, true))),
      keys.includes("clock") ? field("Ticks with", select(enemy.clock ?? "action", options.clocks, (clock) => update((e) => ({ ...e, clock: clock as Clock })))) : null,
    ),
    h("div", { class: "checks" }, flag("loop", "Loops round"), flag("armoured", "Armoured (can't be captured)")),
    keys.includes("route")
      ? h(
          "div",
          { class: "field" },
          h("span", { class: "field-label" }, "Route"),
          route.length > 1
            ? h(
                "ol",
                { class: "ed-route" },
                ...route.map((corner, i) =>
                  h(
                    "li",
                    {},
                    h("code", {}, squareName(corner)),
                    i === 0 ? " start" : h("button", { class: "btn btn-small", "aria-label": `Remove the corner on ${squareName(corner)}`, onClick: () => applyEdit(ctx, (d) => removeCorner(d, index, i)) }, "×"),
                  ),
                ),
              )
            : h("p", { class: "muted small" }, "No route: it stands guard."),
          h("p", { class: "muted small" }, "Pick the Route tool and click squares to add corners. A route runs straight along a rank or file."),
        )
      : null,
    h("button", { class: "btn btn-small btn-danger", onClick: () => applyEdit(ctx, (d) => removeEnemy(d, index), { kind: "square", pos: enemy.start }) }, "Remove this enemy"),
  );
}

function applyEdit(ctx: PropsContext, make: (current: Draft) => Edit, then?: Selection): void {
  const edit = make(ctx.current());
  if ("refused" in edit) return ctx.say(edit.refused);
  ctx.change(edit.draft, undefined, true);
  ctx.say(edit.note);
  if (then) ctx.select(then);
}

/** A copy of the enemy without `key`, or with it set. */
function withoutKey(enemy: DraftEnemy, key: "loop" | "armoured", value: true | undefined): DraftEnemy {
  const next = { ...enemy };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

/** Another kind keeps only the keys that kind takes. */
function changeKind(enemy: DraftEnemy, kind: DraftEnemy["kind"], options: EditorOptions): DraftEnemy {
  const takes = new Set(options.enemies[kind] ?? []);
  const next: DraftEnemy = { kind, start: enemy.start };
  copyKeys(enemy, next, ["route", ...PLAIN_ENEMY_KEYS].filter((key) => takes.has(key)));
  return next;
}

// -- problems -------------------------------------------------------------------------------------------------------

export function renderProblems(ctx: PropsContext): HTMLElement {
  const { problem } = ctx;
  return h(
    "section",
    { class: "ed-problems", "aria-label": "Problems" },
    h("h3", { class: "pal-title" }, `Problems (${problem ? 1 : 0})`, ctx.checking ? h("span", { class: "muted" }, " · checking…") : null),
    problem
      ? h(
          "ul",
          {},
          h(
            "li",
            {},
            h(
              "button",
              { class: "problem-link", onClick: () => ctx.goTo(problem) },
              h("span", { class: "problem-badge", "aria-hidden": "true" }, "!"),
              h("span", {}, problem.squares[0] ? h("strong", {}, `${squareName(problem.squares[0])} `) : null, problem.message),
            ),
          ),
        )
      : h("p", { class: "muted small" }, "None. The engine accepts this level."),
  );
}
