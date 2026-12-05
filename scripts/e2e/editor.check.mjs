// End-to-end checks for the level editor (M4.2): painting, undo, the engine's problems on the board, the
// properties, test-play, files and My levels (M4.2); then the rules and hints, other boards, the solvability check,
// the kept solution and the Share dialog (M4.3). Every level here is hand-made on a blank board; no curriculum level's
// hints or solution is ever read or typed. Never put a level's contents into a check's message.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sleep } from "./cdp.mjs";
import { buttonHelpers, levelHelpers } from "./helpers.mjs";
import { expect } from "./suite.mjs";

const KEY_CODES = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27, Delete: 46 };
const SHIFT = 8;
const CTRL = 2;

export default async function editorChecks({ browser: b, base, root, check }) {
  const { clickButton, hasButton } = buttonHelpers(b);
  const { setCode, editorText } = levelHelpers(b, base, root);
  const text = (selector) => b.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
  const saved = () => b.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:editor') ?? '{"levels":{}}'); return Object.values(s.levels).map((e) => e.data); })()`);
  const wallCount = async () => (((await saved())[0]?.map ?? "").match(/#/g) ?? []).length;
  const press = async (key, modifiers = 0) => b.key(key, { code: key, keyCode: KEY_CODES[key], modifiers });

  /** Centre of square (x, y), in page coordinates. */
  const centre = (x, y) =>
    b.evaluate(`(() => { const svg = document.querySelector('.ed-board .board'); const m = svg.getScreenCTM(); const rows = (svg.viewBox.baseVal.height - 22) / 64;
      const p = new DOMPoint(22 + ${x} * 64 + 32, (rows - 1 - ${y}) * 64 + 32).matrixTransform(m); return { x: p.x, y: p.y }; })()`);
  const mouse = (type, x, y, button = "left") => b.send("Input.dispatchMouseEvent", { type, x, y, button, buttons: type === "mouseReleased" ? 0 : button === "left" ? 1 : 2, clickCount: 1 });
  const click = async (x, y, button = "left") => {
    const c = await centre(x, y);
    await mouse("mouseMoved", c.x, c.y);
    await mouse("mousePressed", c.x, c.y, button);
    await mouse("mouseReleased", c.x, c.y, button);
    await sleep(120);
  };
  const drag = async (from, to) => {
    const a = await centre(...from);
    const z = await centre(...to);
    await mouse("mouseMoved", a.x, a.y);
    await mouse("mousePressed", a.x, a.y);
    for (let i = 1; i <= 8; i++) await mouse("mouseMoved", a.x + ((z.x - a.x) * i) / 8, a.y + ((z.y - a.y) * i) / 8);
    await mouse("mouseReleased", z.x, z.y);
    await sleep(200);
  };
  const tool = (name) => b.evaluate(`[...document.querySelectorAll('.tool')].find((t) => t.querySelector('.tool-name').textContent === ${JSON.stringify(name)}).click()`);
  const focusBoard = () => b.evaluate(`document.querySelector('.ed-board').focus()`);
  const problemsText = () => text(".ed-problems");
  const settled = async () => {
    // the engine's answer to the draft on screen: Test-play enables, or a problem is listed
    await b.waitFor(
      `!document.querySelector('.ed-problems')?.textContent.includes('checking') && (!document.querySelector('.ed-toolbar .btn-primary').disabled || document.querySelector('.problem-link'))`,
      30_000,
      "the engine's answer",
    );
    await sleep(100);
  };

  /** A fresh browser profile state, then a new blank level in the editor. */
  async function newLevel() {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/editor` });
    await b.waitFor(`document.querySelector('.editor-list h1')`, 60_000, "My levels");
    await clickButton("New level");
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.tool')`, 90_000, "the editor");
    await settled();
    await focusBoard();
  }

  // -- getting in ---------------------------------------------------------------------------------------------
  await check("M4.2: the start menu's Level Editor opens My levels, empty at first", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.ts-menu')`, 60_000, "the start menu");
    const soon = await b.evaluate(`[...document.querySelectorAll('.ts-item')].find((i) => i.textContent.includes('Level Editor')).classList.contains('soon')`);
    expect(!soon, "the Level Editor entry still says coming soon");
    await b.evaluate(`[...document.querySelectorAll('.ts-item')].find((i) => i.textContent.includes('Level Editor')).click()`);
    await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
    expect((await text(".my-levels")).includes("haven't made a level"), "an empty list should say so");
    return "opens #/editor";
  });

  await check("M4.2: a new level opens the editor on an 8 x 8 board with the palette from the sprite registry", async () => {
    await newLevel();
    const tools = await b.evaluate(`[...document.querySelectorAll('.tool-name')].map((t) => t.textContent)`);
    for (const wanted of ["Select", "Erase", "Wall", "Pit", "Sign", "Gate", "Timed gate", "Start", "Goal", "Hidden goal", "Patrol", "Rook", "Bishop", "Route"]) expect(tools.includes(wanted), `no ${wanted} in the palette`);
    const size = await b.evaluate(`[...document.querySelectorAll('.ed-size input')].map((i) => i.value).join('x')`);
    expect(size === "8x8", `size ${size}`);
    expect((await problemsText()).includes("None"), "a new level has no problems");
    return `${tools.length} tools, ${size}`;
  });

  // -- painting -----------------------------------------------------------------------------------------------
  await check("M4.2: keys pick a tool, arrows move a cursor and Enter paints; the status line says what happened", async () => {
    await newLevel();
    await b.key("3", { code: "Digit3" }); // Wall
    await press("ArrowRight");
    await press("ArrowUp");
    await press("Enter");
    const status = await text("#ed-status");
    expect(/b2/.test(status) && /wall/i.test(status), `status: ${status}`);
    expect((await wallCount()) === 1, "one wall saved");
    return status;
  });

  await check("M4.2: dragging paints a line, and one Undo takes the whole stroke away; Redo brings it back", async () => {
    await newLevel();
    await tool("Wall");
    await drag([1, 3], [5, 3]);
    expect((await wallCount()) === 5, `walls after the drag: ${await wallCount()}`);
    await clickButton("Undo", ".ed-toolbar");
    await sleep(150);
    expect((await wallCount()) === 0, "the stroke should undo in one step");
    await clickButton("Redo", ".ed-toolbar");
    await sleep(150);
    expect((await wallCount()) === 5, "redo brings it back");
    return "5 squares, one undo step";
  });

  await check("M4.2: Ctrl+Z and Ctrl+Shift+Z undo and redo from the board", async () => {
    await newLevel();
    await tool("Wall");
    await click(2, 2);
    await focusBoard();
    await b.key("z", { code: "KeyZ", modifiers: CTRL });
    await sleep(150);
    expect((await wallCount()) === 0, "ctrl+z should undo");
    await b.key("z", { code: "KeyZ", modifiers: CTRL | SHIFT });
    await sleep(150);
    expect((await wallCount()) === 1, "ctrl+shift+z should redo");
  });

  await check("M4.2: right-click erases, and Shift+arrows with Enter fill a rectangle", async () => {
    await newLevel();
    await tool("Wall");
    await click(3, 3);
    await click(3, 3, "right");
    expect((await wallCount()) === 0, "right-click should erase");
    await focusBoard();
    await press("ArrowRight");
    await press("ArrowUp");
    await press("ArrowRight", SHIFT);
    await press("ArrowRight", SHIFT);
    await press("ArrowUp", SHIFT);
    await press("Enter");
    expect((await wallCount()) === 6, `a 3 x 2 rectangle: ${await wallCount()} walls`);
  });

  await check("M4.2: Escape drops a rectangle first, and opens Settings only when there is none", async () => {
    await newLevel();
    await tool("Wall");
    await focusBoard();
    await press("ArrowRight", SHIFT);
    await press("Escape");
    const dialog = () => b.evaluate(`document.querySelector('.settings-dialog').open`);
    expect(!(await dialog()), "Escape should only drop the rectangle");
    expect(!(await b.evaluate(`!!document.querySelector('.ed-rectangle')`)), "the rectangle should be gone");
    await press("Escape");
    expect(await dialog(), "a second Escape should open Settings");
    await b.evaluate(`document.querySelector('.settings-dialog').close()`);
  });

  await check("M4.2: the start, the goal and a hidden goal move rather than multiply, and say so", async () => {
    await newLevel();
    await tool("Hidden goal");
    await click(6, 6);
    expect((await text("#ed-status")).includes("goal is gone"), "a ? square should replace the goal, and say so");
    await tool("Goal");
    await click(4, 4);
    expect((await text("#ed-status")).includes("squares are gone"), "a goal should replace the ? squares, and say so");
    await tool("Start");
    await click(1, 0);
    const level = (await saved())[0];
    expect(level.map.split("\n").filter(Boolean).pop().startsWith(". P"), "the start moved to b1");
    expect((level.map.match(/P/g) ?? []).length === 1 && (level.map.match(/G/g) ?? []).length === 1, "one start and one goal");
    return "one of each";
  });

  // -- the engine's problems ----------------------------------------------------------------------------------
  await check("M4.2: a rook attacking the start is marked on the board and listed; Test-play waits; fixing it shades the attacks", async () => {
    await newLevel();
    await tool("Rook");
    await click(0, 6);
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    expect((await problemsText()).includes("Problems (1)"), "one problem");
    const rings = await b.evaluate(`document.querySelectorAll('.ed-problem').length`);
    expect(rings === 2, `outlines on the start and the rook, got ${rings}`);
    expect(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`), "Test-play should be disabled");
    expect((await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').title`)).includes("Fix the problem"), "and say why");
    await tool("Select");
    const from = await centre(0, 6);
    const to = await centre(4, 6);
    await mouse("mouseMoved", from.x, from.y);
    await mouse("mousePressed", from.x, from.y);
    await mouse("mouseMoved", to.x, to.y);
    await mouse("mouseReleased", to.x, to.y);
    await settled();
    expect((await problemsText()).includes("None"), "moving the rook away clears the problem");
    const shaded = await b.evaluate(`document.querySelectorAll('.ed-board .attacked').length`);
    expect(shaded > 0, "the squares the rook attacks are shaded once the engine accepts the level");
    return `${shaded} shaded squares`;
  });

  await check("M4.2: clicking a problem goes to its place; a problem with no square (no goal) picks the Goal tool", async () => {
    await newLevel();
    await tool("Erase");
    await click(7, 7); // the goal
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    await b.evaluate(`document.querySelector('.problem-link').click()`);
    const active = await b.evaluate(`document.querySelector('.tool.active .tool-name').textContent`);
    expect(active === "Goal", `the active tool is ${active}`);
    await click(7, 7);
    await settled();
    expect((await problemsText()).includes("None"), "placing the goal fixes it");
  });

  await check("M4.2: a smaller board asks first, naming what it would drop; Keep leaves it alone", async () => {
    await newLevel();
    await tool("Rook");
    await click(6, 3);
    await settled();
    const set = (n) => b.evaluate(`(() => { const i = document.querySelectorAll('.ed-size input')[0]; i.value = '${n}'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await set(5);
    const asked = await text(".ed-confirm");
    expect(asked.includes("rook") && asked.includes("goal"), `the question: ${asked}`);
    await clickButton("Keep the size", ".ed-confirm");
    expect((await b.evaluate(`document.querySelectorAll('.ed-size input')[0].value`)) === "8", "the width should still be 8");
    await set(5);
    await clickButton("Yes, make it smaller", ".ed-confirm");
    await sleep(200);
    expect((await b.evaluate(`document.querySelectorAll('.ed-size input')[0].value`)) === "5", "now 5 wide");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(200);
    expect((await b.evaluate(`document.querySelectorAll('.ed-size input')[0].value`)) === "8", "Undo restores the size");
  });

  await check("M4.2: Clear board asks, keeps the start and goal, and can be undone", async () => {
    await newLevel();
    await tool("Wall");
    await click(2, 2);
    await clickButton("Clear board", ".ed-toolbar");
    await clickButton("Yes, clear the board", ".ed-confirm");
    await sleep(150);
    expect((await wallCount()) === 0, "the wall is gone");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(150);
    expect((await wallCount()) === 1, "undo brings it back");
  });

  // -- properties ---------------------------------------------------------------------------------------------
  await check("M4.2: a new sign selects itself; its words can be edited and are saved, and a typing burst is one undo step", async () => {
    await newLevel();
    await tool("Sign");
    await click(3, 5);
    const tab = await text(".props .tab.active");
    expect(tab === "Square", `the ${tab} tab is open`);
    const field = `document.querySelector('.props textarea')`;
    await b.evaluate(`(() => { const t = ${field}; t.focus(); for (const v of ['M', 'Mi', 'Min', 'Mind']) { t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
    await settled(); // the engine's answer arrives while the field is still being used
    expect((await b.evaluate(`document.activeElement === ${field}`)), "typing, and the engine's answer, must not take the cursor out of the field");
    const level = (await saved())[0];
    expect(JSON.stringify(level.legend).includes("Mind"), "the sign's words are saved");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(150);
    expect(!JSON.stringify((await saved())[0].legend ?? {}).includes("Min"), "one Undo takes the whole burst of typing back to the sign's starting words");
  });

  await check("M4.2: the Level tab sets the title (shown in the crumbs), abilities and planks; the Enemy tab changes an enemy", async () => {
    await newLevel();
    await b.evaluate(`(() => { const t = document.querySelector('[data-field="title"] input'); t.value = 'Cross the Courtyard'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    expect((await text(".crumbs")).includes("Cross the Courtyard"), "the crumb follows the title");
    await b.evaluate(`[...document.querySelectorAll('[data-field="api"] label')].find((l) => l.textContent.includes('wait')).querySelector('input').click()`);
    await sleep(150);
    expect((await saved())[0].api.includes("wait"), "the ability is saved");
    await tool("Patrol");
    await click(2, 2);
    expect((await text(".props .tab.active")) === "Enemy", "a placed enemy opens the Enemy tab");
    await b.evaluate(`(() => { const s = document.querySelector('.props select'); s.value = 'rook'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(200);
    expect((await saved())[0].enemies[0].kind === "rook", "the kind changed");
  });

  await check("M4.2: a patrol's route only takes straight lines, and says why when it refuses", async () => {
    await newLevel();
    await tool("Patrol");
    await click(2, 1);
    await tool("Route");
    await click(2, 4);
    await click(5, 6); // crooked
    expect((await text("#ed-status")).includes("straight"), "a crooked corner is refused with a reason");
    await click(6, 4);
    await settled();
    const enemy = (await saved())[0].enemies[0];
    expect(enemy.route.length === 3, `the route has ${enemy.route.length} corners`);
    expect((await problemsText()).includes("None"), "the engine accepts it");
  });

  // -- keeping and playing ------------------------------------------------------------------------------------
  await check("M4.2: a level survives a reload, and My levels lists it", async () => {
    await newLevel();
    await tool("Wall");
    await click(4, 4);
    await b.send("Page.navigate", { url: `${base}#/editor` });
    await b.waitFor(`document.querySelector('.my-level')`, 30_000, "the list");
    expect((await text(".my-levels")).includes("Untitled level"), "listed");
    await b.evaluate(`document.querySelector('.my-level-open').click()`);
    await b.waitFor(`document.querySelector('.ed-board .board')`, 60_000, "the editor");
    expect((await wallCount()) === 1, "the wall is still there");
  });

  await check("M4.2: Test-play opens the real level screen on the Challenge tab, with no lesson, hints or solution offer, its star goals, and saves no progress", async () => {
    await newLevel();
    await clickButton("Test-play", ".ed-toolbar");
    await b.waitFor(`document.querySelector('.level[data-level-id]') && !document.querySelector('.level-right .btn-primary').disabled`, 60_000, "the level screen");
    const tabs = await b.evaluate(`[...document.querySelectorAll('.level-left .tab')].filter((t) => !t.hidden).map((t) => t.textContent + (t.classList.contains('active') ? '*' : '')).join(' ')`);
    expect(tabs === "Challenge* Codex", `tabs: ${tabs}`);
    // (a level with no hints and no kept solution has an empty help panel: M4.3 gave test-play the real one)
    expect((await text(".level-left .help")).trim() === "", "no hints or solution offer");
    expect((await text(".level-left")).includes("Stars"), "test-play shows the star goals, as a player sees them (M4.3)");
    // a hand-made level on a blank board: north to the top, turn right, east to the goal
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("a", { code: "KeyA", modifiers: CTRL });
    await b.send("Input.insertText", { text: "for _ in range(7):\n    pawn.move()\npawn.turn_right()\nfor _ in range(7):\n    pawn.move()\n" });
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the result");
    await sleep(300);
    expect((await text(".outcome")).includes("Solved"), "solved");
    const progress = await b.evaluate(`localStorage.getItem('rank-and-file:progress') ?? ''`);
    expect(!progress.includes("my-"), "test-play must not write progress");
    await b.evaluate(`[...document.querySelectorAll('.outcome a')].find((a) => a.textContent.includes('Back to the editor')).click()`);
    await b.waitFor(`document.querySelector('.ed-board .board')`, 30_000, "back in the editor");
    return "solved, no progress saved";
  });

  await check("M4.2: Test-play of a level the engine refuses explains it, with a way back", async () => {
    await newLevel();
    await tool("Rook");
    await click(0, 6);
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    const id = await b.evaluate(`location.hash.split('/')[2]`);
    await b.send("Page.navigate", { url: `${base}#/editor/${id}/play` });
    await b.waitFor(`document.querySelector('.notice, .level-middle')`, 60_000, "the level screen");
    await sleep(800);
    expect(await hasButton("← Editor", ".level-right") || (await b.evaluate(`!!document.querySelector('.level-right a[href="#/editor/${id}"]')`)), "a way back to the editor");
  });

  // -- files --------------------------------------------------------------------------------------------------
  await check("M4.2: Export gives a .yaml file named after the title, and Import reads it back as a new level", async () => {
    await newLevel();
    await b.evaluate(`(() => { const t = document.querySelector('[data-field="title"] input'); t.value = 'My Test Level'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await tool("Gem");
    await click(3, 3);
    await b.evaluate(`(() => { window.__saved = []; const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (blob) => { window.__blob = blob; return make(blob); }; HTMLAnchorElement.prototype.click = function () { window.__saved.push(this.download); }; })()`);
    await clickButton("Export", ".ed-toolbar");
    const name = await b.evaluate(`window.__saved[0]`);
    expect(name === "my-test-level.yaml", `file name ${name}`);
    const exported = await b.evaluate(`window.__blob.text()`);
    expect(/^title: My Test Level$/m.test(exported) && /^map: \|$/m.test(exported) && /gem/.test(exported), "the file is a level");
    const dir = mkdtempSync(join(tmpdir(), "rank-and-file-"));
    try {
      const file = join(dir, "imported.yaml");
      writeFileSync(file, exported);
      await b.send("Page.navigate", { url: `${base}#/editor` });
      await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
      const { root } = await b.send("DOM.getDocument", {});
      const { nodeId } = await b.send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" });
      await b.send("DOM.setFileInputFiles", { files: [file], nodeId });
      await b.waitFor(`location.hash.startsWith('#/editor/') && document.querySelector('.ed-board .board')`, 60_000, "the imported level");
      const levels = await saved();
      expect(levels.length === 2, `${levels.length} levels saved`);
      expect(new Set(levels.map((l) => l.id)).size === 2, "an import is a new level, not the same one");
      expect(levels.every((l) => l.title === "My Test Level"), "the title came across");
      writeFileSync(file, "this: is [not a level");
      await b.send("Page.navigate", { url: `${base}#/editor` });
      await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
      const doc = await b.send("DOM.getDocument", {});
      const input = await b.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "input[type=file]" });
      await b.send("DOM.setFileInputFiles", { files: [file], nodeId: input.nodeId });
      await b.waitFor(`document.querySelector('.editor-list [role=status]')?.textContent.includes("Couldn't")`, 15_000, "the refusal");
      expect(!(await b.evaluate(`location.hash.startsWith('#/editor/')`)), "a bad file opens nothing");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return name;
  });

  await check("M4.2: copying a lesson level gives its board and rules, and never its hints, starter code or lesson", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/editor` });
    await b.waitFor(`document.querySelector('.ed-copy select')`, 60_000, "the copy picker");
    await clickButton("Copy it", ".ed-copy");
    await b.waitFor(`document.querySelector('.ed-board .board')`, 60_000, "the copy");
    await settled();
    const [level] = await saved();
    const left = ["hints", "starter", "lesson", "lesson_board", "mastery", "chapter"].filter((key) => key in level);
    expect(left.length === 0, `left in the copy: ${left.join(", ")}`);
    expect(/\(copy\)$/.test(level.title), "titled as a copy");
    expect((await problemsText()).includes("None"), "the engine accepts the copy");
    return "no hints, starter, lesson or chapter";
  });

  await check("M4.2: Duplicate and Delete in My levels (Delete asks first); Reset progress leaves My levels alone", async () => {
    await newLevel();
    await b.send("Page.navigate", { url: `${base}#/editor` });
    await b.waitFor(`document.querySelector('.my-level')`, 30_000, "the list");
    await b.evaluate(`[...document.querySelectorAll('.my-level button')].find((x) => x.textContent === 'Duplicate').click()`);
    await sleep(200);
    expect((await b.evaluate(`document.querySelectorAll('.my-level').length`)) === 2, "two levels after Duplicate");
    expect((await text(".my-levels")).includes("Copy of Untitled level"), "the copy says so");
    // Settings -> Reset progress, confirmed
    await b.evaluate(`document.querySelector('.settings-button').click()`);
    await clickButton("Reset progress…", ".reset-progress");
    await clickButton("Yes, reset", ".reset-progress");
    await sleep(300);
    await b.evaluate(`document.querySelector('.settings-dialog').close()`);
    expect((await b.evaluate(`document.querySelectorAll('.my-level').length`)) === 2, "Reset progress must not touch My levels");
    await b.evaluate(`[...document.querySelectorAll('.my-level button')].find((x) => x.textContent === 'Delete').click()`);
    expect(await b.evaluate(`!!document.querySelector('.ed-confirm .confirm-step')`), "Delete asks first");
    await clickButton("Keep it", ".ed-confirm");
    expect((await b.evaluate(`document.querySelectorAll('.my-level').length`)) === 2, "Keep it keeps the level");
    await b.evaluate(`[...document.querySelectorAll('.my-level button')].find((x) => x.textContent === 'Delete').click()`);
    await clickButton("Yes, delete it", ".ed-confirm");
    await sleep(200);
    expect((await b.evaluate(`document.querySelectorAll('.my-level').length`)) === 1, "one level left");
  });

  // -- M4.3: the rules, hints, boards, the check, the kept solution and the Share dialog ----------------------------
  // Every level here is hand-made on a blank board, and the programs typed are two-line ones written for it.
  const openTab = (name) => b.evaluate(`[...document.querySelectorAll('.props .tab')].find((t) => t.textContent === ${JSON.stringify(name)}).click()`);
  const fieldBox = (label) => `[...document.querySelectorAll('.props .field')].find((f) => f.querySelector(':scope > .field-label')?.textContent === ${JSON.stringify(label)})`;
  /** Type into a properties-panel field (by its label), as the browser would: focus, new value, an input event. */
  const setValue = (label, value) =>
    b.evaluate(`(() => { const t = ${fieldBox(label)}.querySelector('input, textarea'); t.focus(); t.value = ${JSON.stringify(String(value))}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const getValue = (label) => b.evaluate(`${fieldBox(label)}.querySelector('input, textarea, select').value`);
  const chooseOption = (label, index) =>
    b.evaluate(`(() => { const s = ${fieldBox(label)}.querySelector('select'); s.selectedIndex = ${index}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const readAloudText = () => text(".rules-read");
  const waitText = (selector, condition, what, ms = 30_000) => b.waitFor(`(() => { const t = document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''; return ${condition}; })()`, ms, what);
  const afterEdit = async () => {
    // the change has reached the engine and its answer is back
    await sleep(150);
    await settled();
  };

  /** A program for the blank 8 x 8 board: north to the top, turn right, east to the goal (written for this board). */
  const SOLVES = "for _ in range(7):\n    pawn.move()\npawn.turn_right()\nfor _ in range(7):\n    pawn.move()\n";
  const FAILS = "pawn.move()\n";

  async function testPlay() {
    await clickButton("Test-play", ".ed-toolbar");
    await b.waitFor(`document.querySelector('.level[data-level-id]') && !document.querySelector('.level-right .btn-primary').disabled`, 60_000, "the level screen");
  }
  async function runProgram(code) {
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("a", { code: "KeyA", modifiers: CTRL });
    await b.send("Input.insertText", { text: code });
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the result");
    await sleep(300);
  }
  async function backToEditor() {
    await b.evaluate(`document.querySelector('.level-right a[href^="#/editor/"]').click()`);
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.props')`, 60_000, "back in the editor");
    await settled();
  }
  /** A new level whose solution has been kept, and the editor on screen again. */
  async function levelWithKeptSolution() {
    await newLevel();
    await testPlay();
    await runProgram(SOLVES);
    expect((await text(".outcome")).includes("Solved"), "the program should solve the blank board");
    await clickButton("Keep this as the level's solution", ".keep-solution");
    await backToEditor();
  }
  const solutionBlock = () => text('[data-field="solution"]');
  const keptLines = async () => {
    await waitText('[data-field="solution"]', `/Kept: \\d+ lines?/.test(t)`, "the kept solution's length");
    return Number(((await solutionBlock()).match(/Kept: (\d+)/) ?? [])[1]);
  };

  await check("M4.3: the Rules tab: Most lines of code and a phrase change what the player will read, and a Must-use box counts", async () => {
    await newLevel();
    await openTab("Rules");
    await waitText(".rules-read", `t.length > 0 && !t.includes('Once the engine accepts')`, "what the player will read");
    const plain = await readAloudText();
    await setValue("Most lines of code", 3);
    await waitText(".rules-read", `t !== ${JSON.stringify(plain)} && !t.includes('Checking')`, "the rules to change");
    const limited = await readAloudText();
    expect(limited.includes("3"), "the rules should name the limit of 3 lines");
    expect((await saved())[0].constraints?.max_lines === 3, "the limit is saved");
    // a phrase objective: added (the panel is rebuilt), worded by the engine, edited, removed
    await clickButton("+ Say a phrase", ".props");
    await waitText(".rules-read", `t !== ${JSON.stringify(limited)} && !t.includes('Checking')`, "the goal to change");
    await b.evaluate(`(() => { const i = document.querySelector('input[aria-label="Phrase 1 to say"]'); i.focus(); i.value = 'Open sesame'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitText(".rules-read", `t.includes('Open sesame')`, "the phrase in the goal");
    expect(JSON.stringify((await saved())[0].objectives).includes("Open sesame"), "the phrase is saved");
    await b.evaluate(`document.querySelector('button[aria-label="Remove phrase 1"]').click()`);
    await waitText(".rules-read", `t === ${JSON.stringify(limited)}`, "the goal to go back");
    expect((await saved())[0].objectives === undefined, "the default goal writes no key");
    // Must use: a checklist whose heading counts what is ticked
    await b.evaluate(`(() => { const d = [...document.querySelectorAll('.props details')].find((x) => x.querySelector('summary').textContent.startsWith('Must use')); d.open = true; [...d.querySelectorAll('label.check')].find((l) => /while/i.test(l.textContent)).querySelector('input').click(); })()`);
    await sleep(150);
    expect((await text('.props details summary')).includes("(1)"), "the heading counts one ticked");
    expect(((await saved())[0].constraints?.require_nodes ?? []).length === 1, "one construct is required in the saved level");
    return "limit, phrase and Must use";
  });

  await check("M4.3: Collect gems = all on a board with no gem is the engine's problem and greys out Test-play; a gem clears it", async () => {
    await newLevel();
    await openTab("Rules");
    await b.evaluate(`[...document.querySelectorAll('[data-field="objectives"] .choice-row')].find((r) => r.querySelector('.field-label').textContent === 'Collect gems').querySelectorAll('input[type=radio]')[1].click()`);
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    expect(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`), "Test-play should be disabled");
    await tool("Gem");
    await click(3, 3);
    await settled();
    expect((await problemsText()).includes("None"), "a gem on the board clears it");
    expect(!(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`)), "Test-play is back");
  });

  await check("QA-043: two fields typed in a row both keep their change: the Level tab, the Rules tab, a gate's words, a patrol's clock", async () => {
    await newLevel();
    await setValue("Title", "Two Fields");
    await setValue("Brief", "Reach the far corner.");
    await setValue("What it trains", "Walking");
    let level = (await saved())[0];
    expect(level.title === "Two Fields" && level.brief === "Reach the far corner." && level.trains === "Walking", "title, brief and what-it-trains all saved");
    await openTab("Rules");
    await setValue("Most lines of code", 7);
    await setValue("Par (lines of code)", 4);
    await setValue("Starter code", "# begin here");
    level = (await saved())[0];
    expect(level.constraints?.max_lines === 7 && level.par?.lines === 4 && String(level.starter).includes("begin here"), "limit, par and starter all saved");
    await tool("Gate");
    await click(3, 3);
    await setValue("The answer that opens it", "alpha");
    await setValue("What the guard asks (optional)", "Who goes?");
    const legend = JSON.stringify((await saved())[0].legend);
    expect(legend.includes("alpha") && legend.includes("Who goes?"), "the gate's passphrase and question both saved");
    await tool("Patrol");
    await click(5, 5);
    await chooseOption("Ticks with", 1);
    await b.evaluate(`[...document.querySelectorAll('.props .check')].find((l) => l.textContent.includes('Loops round')).querySelector('input').click()`);
    await sleep(150);
    const patrol = (await saved())[0].enemies[0];
    expect(patrol.clock !== undefined && patrol.loop === true, "the patrol's clock and Loops round both saved");
    // leaving and coming back: the three Level-tab fields are still there
    await b.send("Page.navigate", { url: `${base}#/editor` });
    await b.waitFor(`document.querySelector('.my-level-open')`, 30_000, "the list");
    await b.evaluate(`document.querySelector('.my-level-open').click()`);
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.props')`, 60_000, "the editor");
    expect((await getValue("Title")) === "Two Fields" && (await getValue("Brief")) === "Reach the far corner." && (await getValue("What it trains")) === "Walking", "the Level tab fields survived a trip to My levels");
  });

  await check("M4.3: the Hints tab: a tier waits for the one above and keeps its words; test-play offers the hints one at a time", async () => {
    await newLevel();
    await openTab("Hints");
    const areas = (n) => b.evaluate(`document.querySelectorAll('[data-field="hints"] textarea')[${n}].disabled`);
    expect(!(await areas(0)) && (await areas(1)) && (await areas(2)), "only the first hint is open to write at first");
    const write = (n, words) => b.evaluate(`(() => { const t = document.querySelectorAll('[data-field="hints"] textarea')[${n}]; t.focus(); t.value = ${JSON.stringify(words)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await write(0, "Look at the edges.");
    expect(!(await areas(1)), "writing the first wakes the second");
    await write(1, "Moves go the way you face.");
    await write(0, "");
    expect(await areas(1), "emptying the first puts the second back to waiting");
    expect((await b.evaluate(`document.querySelectorAll('[data-field="hints"] textarea')[1].value`)) === "Moves go the way you face.", "the second keeps its words");
    await write(0, "Look at the edges.");
    expect((await saved())[0].hints?.length === 2, "two hints are saved");
    await settled();
    await testPlay();
    expect((await text(".help .hints")).includes("Show a hint (1 of 2)"), "the first hint is offered");
    await runProgram(FAILS);
    expect(await hasButton("Need a hint?", ".outcome"), "a failed run offers a hint");
    await b.evaluate(`document.querySelector('.hint-button').click()`);
    expect((await b.evaluate(`document.querySelectorAll('.hint-list li').length`)) === 1, "one hint is open");
    expect((await text(".help .hints")).includes("Show the next hint (2 of 2)"), "the next one is offered");
    await b.evaluate(`document.querySelector('.hint-button').click()`);
    expect((await b.evaluate(`document.querySelectorAll('.hint-list li').length`)) === 2 && !(await b.evaluate(`!!document.querySelector('.hint-button')`)), "both open, and nothing more to offer");
    await runProgram(SOLVES);
    expect((await text(".outcome")).includes("Solved"), "the level can still be solved after hints");
  });

  await check("M4.3: boards: a second board is a copy; paint and a gate's words stay on the board they were made on", async () => {
    await newLevel();
    await tool("Gate");
    await click(3, 3);
    await setValue("The answer that opens it", "alpha");
    await clickButton("+ Add a board", ".board-row");
    await b.waitFor(`document.querySelectorAll('.board-tab').length === 2 && document.querySelectorAll('.board-tab')[1].getAttribute('aria-pressed') === 'true'`, 15_000, "board 2");
    expect((await text("#ed-status")).includes("Board 2"), "the status line names the board");
    await tool("Select");
    await click(3, 3);
    expect((await getValue("The answer that opens it")) === "alpha", "board 2 starts as a copy, gate included");
    await setValue("The answer that opens it", "beta");
    await tool("Wall");
    await click(1, 5);
    let [level] = await saved();
    const walls = (map) => (map.match(/#/g) ?? []).length;
    expect(walls(level.map) === 0 && walls(level.variants[0].map) === 1, "the wall is on board 2 only");
    const board2 = level.variants[0].map;
    // back on board 1: no wall there, the gate keeps its own words
    await b.evaluate(`document.querySelectorAll('.board-tab')[0].click()`);
    await tool("Select");
    await click(3, 3);
    expect((await getValue("The answer that opens it")) === "alpha", "board 1's gate still has its own passphrase");
    await tool("Wall");
    await click(5, 1);
    level = (await saved())[0];
    expect(walls(level.map) === 1 && level.variants[0].map === board2, "a wall on board 1 leaves board 2 as it was");
    await b.evaluate(`document.querySelectorAll('.board-tab')[1].click()`);
    await tool("Select");
    await click(3, 3);
    expect((await getValue("The answer that opens it")) === "beta", "board 2's gate keeps its own passphrase");
    // hidden-goal squares belong to board 1
    await tool("Hidden goal");
    await click(2, 6);
    expect((await text("#ed-status")).includes("only on Board 1"), "a ? square on board 2 is refused, with the reason");
    return "walls and gate words per board";
  });

  await check("M4.3: a problem on board 2 puts a mark on its tab, and clicking the problem switches to that board; Remove asks and Undo restores", async () => {
    await newLevel();
    await clickButton("+ Add a board", ".board-row");
    await b.waitFor(`document.querySelectorAll('.board-tab')[1]?.getAttribute('aria-pressed') === 'true'`, 15_000, "board 2");
    await tool("Erase");
    await click(7, 7); // board 2's goal
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    expect(await b.evaluate(`!!document.querySelectorAll('.board-tab')[1].querySelector('.problem-badge')`), "board 2's tab is marked");
    expect(!(await b.evaluate(`!!document.querySelectorAll('.board-tab')[0].querySelector('.problem-badge')`)), "board 1's tab is not");
    expect(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`), "Test-play is greyed");
    await b.evaluate(`document.querySelectorAll('.board-tab')[0].click()`);
    await b.evaluate(`document.querySelector('.problem-link').click()`);
    expect(await b.evaluate(`document.querySelectorAll('.board-tab')[1].getAttribute('aria-pressed') === 'true'`), "the problem took us to board 2");
    // Remove this board asks first; Undo brings it back
    await clickButton("Remove this board", ".board-row");
    expect(await b.evaluate(`!!document.querySelector('.ed-confirm .confirm-step')`), "removing asks first");
    await clickButton("Keep it", ".ed-confirm");
    expect((await b.evaluate(`document.querySelectorAll('.board-tab').length`)) === 2, "Keep it keeps the board");
    await clickButton("Remove this board", ".board-row");
    await clickButton("Yes, remove it", ".ed-confirm");
    await settled();
    expect((await b.evaluate(`document.querySelectorAll('.board-tab').length`)) === 1, "one board left");
    expect((await problemsText()).includes("None"), "the board with the problem is gone");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(200);
    expect((await b.evaluate(`document.querySelectorAll('.board-tab').length`)) === 2, "Undo brings board 2 back");
  });

  await check("M4.3: test-play of a two-board level says the code has to work on all of them", async () => {
    await newLevel();
    await clickButton("+ Add a board", ".board-row");
    await settled();
    await testPlay();
    expect((await text(".level-left")).includes("all 2 boards"), "the Challenge tab says so");
    await runProgram(SOLVES);
    expect((await text(".outcome")).includes("Solved"), "the same program solves both blank boards");
  });

  // -- the check: can it be solved? ----------------------------------------------------------------------------
  const solveText = () => text(".solve-box");
  const pressCheck = async (label = "Check") => {
    await settled();
    await clickButton(label, ".solve-box");
  };

  await check("M4.3: Check on a trivial level reports a route and how many lines of plain calls, never a route", async () => {
    await newLevel();
    await pressCheck();
    await waitText(".solve-box", `t.includes('A route exists')`, "the answer", 60_000);
    const said = await solveText();
    expect(/plain calls do it in \d+ lines?/.test(said), `the answer should count lines: ${said.slice(0, 100)}`);
    expect(!/pawn\.|move\(\)/.test(said), "the check must not show code");
    expect(await b.evaluate(`!!document.querySelector('.solve-mark')`), "the answer carries a mark");
  });

  await check("M4.3: Check on a walled-in goal says no route was found; opening the wall finds one again", async () => {
    await newLevel();
    await tool("Wall");
    await click(6, 7);
    await click(7, 6);
    await pressCheck();
    await waitText(".solve-box", `t.includes('No route found')`, "the no-route answer", 60_000);
    await tool("Erase");
    await click(7, 6);
    expect((await b.evaluate(`!!document.querySelector('.stale-note')`)), "the answer is marked as older");
    await pressCheck("Check again");
    await waitText(".solve-box", `t.includes('A route exists')`, "a route once the wall is open", 60_000);
  });

  await check("M4.3: editing after an answer marks it as for an older version; Check again clears the mark", async () => {
    await newLevel();
    await pressCheck();
    await waitText(".solve-box", `t.includes('A route exists')`, "the answer", 60_000);
    expect(!(await b.evaluate(`!!document.querySelector('.stale-note')`)), "a fresh answer isn't marked");
    await tool("Wall");
    await click(4, 4);
    await waitText(".solve-box", `t.includes('older version of the level')`, "the older-version note");
    expect(await b.evaluate(`!!document.querySelector('.solve-results.stale')`), "the answer fades");
    await pressCheck("Check again");
    await waitText(".solve-box", `t.includes('A route exists') && !t.includes('older version')`, "a fresh answer", 60_000);
  });

  await check("M4.3: Cancel stops a long search and returns to idle; painting during one stops it, with a note", async () => {
    await newLevel();
    const size = (n) => b.evaluate(`(() => { for (const i of document.querySelectorAll('.ed-size input')) { i.value = '${n}'; i.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    await size(12);
    await sleep(200);
    await tool("Gem");
    for (const [x, y] of [[1, 1], [10, 2], [2, 10], [9, 9], [5, 5], [0, 6], [11, 6], [6, 0], [6, 11], [3, 8]]) await click(x, y);
    await openTab("Rules");
    await b.evaluate(`[...document.querySelectorAll('[data-field="objectives"] .choice-row')].find((r) => r.querySelector('.field-label').textContent === 'Collect gems').querySelectorAll('input[type=radio]')[1].click()`);
    await afterEdit();
    expect((await problemsText()).includes("None"), `the engine should accept the level: ${(await problemsText()).slice(0, 120)}`);
    await pressCheck();
    await waitText(".solve-box", `t.includes('Searching')`, "the search to begin");
    expect(await hasButton("Cancel", ".solve-box"), "a search offers Cancel");
    await clickButton("Cancel", ".solve-box");
    await sleep(300);
    expect(!(await solveText()).includes("Searching"), "Cancel stops the search");
    expect(await hasButton("Check", ".solve-box"), "back to idle: Check is offered again");
    // a change while it searches stops it, and says so
    await pressCheck();
    await waitText(".solve-box", `t.includes('Searching')`, "the second search to begin");
    await tool("Wall");
    await click(8, 8);
    await waitText(".solve-box", `t.includes('The level changed, so the search stopped.')`, "the note");
    expect(!(await solveText()).includes("Searching"), "the search is stopped");
  });

  // -- keeping a solution --------------------------------------------------------------------------------------
  await check("M4.3: a solved test-play offers to keep the program, says Kept, and the Rules tab then shows its length", async () => {
    await newLevel();
    await openTab("Rules");
    expect((await solutionBlock()).includes("Solve the level in test-play"), "before keeping, the Rules tab says how");
    await settled();
    await testPlay();
    await runProgram(FAILS);
    expect(!(await b.evaluate(`!!document.querySelector('.keep-solution')`)), "a failed run offers nothing to keep");
    await runProgram(SOLVES);
    expect(await hasButton("Keep this as the level's solution", ".keep-solution"), "a solved run offers to keep it");
    await clickButton("Keep this as the level's solution", ".keep-solution");
    expect((await text(".keep-solution")).includes("Kept as the level's solution"), "it says Kept");
    expect(typeof (await saved())[0].solution === "string", "the solution is saved with the level");
    await backToEditor();
    await openTab("Rules");
    const lines = await keptLines();
    expect(lines >= 1, "the length is a number of lines");
    expect(await hasButton("Remove", '[data-field="solution"]'), "and it can be removed");
    return `${lines} lines`;
  });

  await check("M4.3: Use my solution's n lines sets par, Undo undoes it, and Remove takes the solution away", async () => {
    await levelWithKeptSolution();
    await openTab("Rules");
    const lines = await keptLines();
    await setValue("Par (lines of code)", lines + 5);
    await sleep(150);
    const button = `Use my solution's ${lines} lines`;
    expect(await hasButton(button, ".props"), "the button names the solution's length");
    await clickButton(button, ".props");
    await sleep(200);
    expect(Number(await getValue("Par (lines of code)")) === lines && (await saved())[0].par?.lines === lines, "par is now the solution's length");
    expect(!(await hasButton(button, ".props")), "the button goes once par matches");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(200);
    expect(Number(await getValue("Par (lines of code)")) === lines + 5, "Undo puts the old par back");
    await clickButton("Remove", '[data-field="solution"]');
    await sleep(200);
    expect(!(await solutionBlock()).includes("Kept:") && (await solutionBlock()).includes("Solve the level in test-play"), "Remove takes the kept solution away");
    expect((await saved())[0].solution === undefined, "and from the saved level");
  });

  await check("M4.3: a level with a kept solution offers it in test-play after three failed runs", async () => {
    await levelWithKeptSolution();
    await testPlay();
    await runProgram(FAILS);
    expect(!(await hasButton("Show me a solution…", ".outcome")), "not offered after one failed run");
    await runProgram(FAILS);
    await runProgram(FAILS);
    expect(await hasButton("Show me a solution…", ".outcome"), "offered after three");
  });

  // -- sharing -------------------------------------------------------------------------------------------------
  const shareChecks = () => b.evaluate(`[...document.querySelectorAll('.share-checks li')].map((li) => li.children[0].textContent)`);
  const openShare = async () => {
    await clickButton("Share…", ".ed-toolbar");
    await b.waitFor(`document.querySelector('.share-dialog')?.open && document.querySelectorAll('.share-checks li').length > 0 && !document.querySelector('.share-checks').textContent.includes('Checking…')`, 60_000, "the share checks");
  };
  const closeShare = () => b.evaluate(`document.querySelector('.share-dialog')?.close()`);

  await check("M4.3: Share with no kept solution is blocked: a clear reason, and the link, code and file are disabled", async () => {
    await newLevel();
    await openShare();
    const marks = await shareChecks();
    expect(marks[0] === "✓" && marks.includes("✗"), `the marks: ${marks.join(" ")}`);
    expect((await text(".share-checks")).includes("No solution kept yet"), "it says why");
    expect(await b.evaluate(`!!document.querySelector('.share-out.blocked')`), "the output is marked blocked");
    const enabled = await b.evaluate(`[...document.querySelectorAll('.share-out input, .share-out textarea, .share-out button')].filter((e) => !e.disabled).length`);
    expect(enabled === 0, `${enabled} controls are enabled`);
    await closeShare();
  });

  await check("M4.3: Share after keeping a solution: every check passes, the link has #/play/rf1. and the code starts rf1.; Copy answers", async () => {
    await levelWithKeptSolution();
    await openShare();
    const marks = await shareChecks();
    expect(marks.length === 3 && marks.every((m) => m === "✓"), `the marks: ${marks.join(" ")}`);
    expect(await b.evaluate(`!document.querySelector('.share-out.blocked')`), "the output is open");
    const link = await b.evaluate(`document.querySelector('.share-out input[aria-label="Link"]').value`);
    const code = await b.evaluate(`document.querySelector('.share-out textarea').value`);
    expect(link.includes("#/play/rf1."), "the link carries the code");
    expect(code.startsWith("rf1."), "the code starts rf1.");
    expect(link.endsWith(code), "the link is the code after #/play/");
    await b.evaluate(`document.querySelector('.share-out button[aria-label="Copy the link"]').click()`);
    await waitText(".share-copy .small[role=status]", `t.length > 0`, "an answer to Copy", 5000);
    await closeShare();
    return "rf1 link and code";
  });

  await check("M4.3: Share with a par below the solution's lines shows a cross and Set par to n fixes it", async () => {
    await levelWithKeptSolution();
    await openTab("Rules");
    const lines = await keptLines();
    await setValue("Par (lines of code)", 1);
    await afterEdit();
    await openShare();
    let marks = await shareChecks();
    expect(marks.includes("✗") && marks[1] === "✓", `the marks: ${marks.join(" ")}`);
    expect(await b.evaluate(`document.querySelector('.share-out.blocked') !== null`), "a failing check blocks the output");
    expect(await hasButton(`Set par to ${lines}`, ".share-checks"), `Set par to ${lines} is offered`);
    await clickButton(`Set par to ${lines}`, ".share-checks");
    await b.waitFor(`document.querySelectorAll('.share-checks li').length > 0 && !document.querySelector('.share-checks').textContent.includes('Checking…')`, 30_000, "the checks again");
    marks = await shareChecks();
    expect(marks.every((m) => m === "✓"), `the marks after Set par: ${marks.join(" ")}`);
    await closeShare();
    expect(Number(await getValue("Par (lines of code)")) === lines, "the editor's par is now the solution's length");
  });

  await check("M4.3: the Share dialog's Download a .yaml file saves the level under its title", async () => {
    await levelWithKeptSolution();
    await b.evaluate(`(() => { window.__saved = []; const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (blob) => { window.__blob = blob; return make(blob); }; HTMLAnchorElement.prototype.click = function () { window.__saved.push(this.download); }; })()`);
    await openShare();
    await clickButton("Download a .yaml file", ".share-out");
    expect((await b.evaluate(`window.__saved[0]`)) === "untitled-level.yaml", "the file is named after the title");
    const file = await b.evaluate(`window.__blob.text()`);
    expect(/^title: Untitled level$/m.test(file) && /^map: \|$/m.test(file), "the file is a level");
    await closeShare();
  });

  // -- looks --------------------------------------------------------------------------------------------------
  await check("M4.2: in a narrow window the board comes first and the columns stack", async () => {
    await newLevel();
    await b.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 1100, deviceScaleFactor: 1, mobile: false });
    try {
      await sleep(400);
      const tops = await b.evaluate(`({ board: document.querySelector('.ed-board').getBoundingClientRect().top, palette: document.querySelector('.ed-left').getBoundingClientRect().top })`);
      expect(tops.board < tops.palette, `the board is at ${Math.round(tops.board)}, the palette at ${Math.round(tops.palette)}`);
      const overflow = await b.evaluate(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
      expect(!overflow, "no sideways scroll");
    } finally {
      await b.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
    }
  });

  await check("M4.2: the editor works in the light theme too", async () => {
    await b.evaluate(`localStorage.setItem('rank-and-file:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('rank-and-file:settings') ?? '{}'), theme: 'light' }))`);
    try {
      await newLevel();
      const scheme = await b.evaluate(`getComputedStyle(document.documentElement).colorScheme`);
      expect(scheme.includes("light"), `colour scheme ${scheme}`);
      await tool("Wall");
      await click(2, 2);
      expect((await wallCount()) === 1, "paints as usual");
    } finally {
      await b.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:settings') ?? '{}'); delete s.theme; localStorage.setItem('rank-and-file:settings', JSON.stringify(s)); })()`);
    }
  });

  // -- M5.5: the Knight tier in the editor: the piece, keys and doors, the check, test-play ---------------------------
  // Every board here is built through the editor's own controls on a blank board; the programs typed are for those boards.
  const abilityHeading = () => text('[data-field="api"] legend');
  const abilityBoxes = () =>
    b.evaluate(`[...document.querySelectorAll('[data-field="api"] .check')].map((l) => ({ name: l.querySelector('code').textContent, on: l.querySelector('input').checked }))`);
  const toolTitle = (name) => b.evaluate(`[...document.querySelectorAll('.tool')].find((t) => t.querySelector('.tool-name').textContent === ${JSON.stringify(name)})?.title ?? ''`);
  const waitToolTitle = (name, wanted, what) =>
    b.waitFor(`([...document.querySelectorAll('.tool')].find((t) => t.querySelector('.tool-name').textContent === ${JSON.stringify(name)})?.title ?? '').includes(${JSON.stringify(wanted)})`, 15_000, what);
  const noisy = (since) => b.logs.slice(since).filter((line) => /\[exception\]|\[console\.error\]|\[log\.error\]/.test(line)).length;
  /** Choose a piece in the Level tab's field, and wait for the heading over the abilities to follow it. */
  async function choosePiece(name) {
    await openTab("Level");
    await b.evaluate(`(() => { const s = ${fieldBox("Piece")}.querySelector('select'); s.selectedIndex = [...s.options].findIndex((o) => o.text === ${JSON.stringify(name)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitText('[data-field="api"] legend', `t === 'The ${name.toLowerCase()} can'`, `the heading to say the ${name.toLowerCase()}`);
    await afterEdit();
  }
  /** Tick or untick one of the abilities offered in the Level tab. */
  async function setAbility(name, on) {
    await openTab("Level");
    await b.evaluate(`(() => { const l = [...document.querySelectorAll('[data-field="api"] .check')].find((x) => x.querySelector('code').textContent === ${JSON.stringify(name)}); if (l.querySelector('input').checked !== ${on}) l.querySelector('input').click(); })()`);
    await afterEdit();
  }
  const knightLevel = async () => {
    await newLevel();
    await choosePiece("Knight");
  };
  const paintKeyAndDoor = async () => {
    await tool("Key");
    await click(1, 2); // a jump from the start
    await tool("Door");
    await click(6, 5); // one jump from the goal
    await afterEdit();
  };
  const selectSquare = async (x, y) => {
    await tool("Select");
    await click(x, y);
  };
  /** The names the saved level gives its keys, and the keys its doors want, in the file's own types. */
  const savedNames = (tile, field) =>
    `(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:editor') ?? '{"levels":{}}'); const data = Object.values(s.levels)[0]?.data ?? {};
      return Object.values(data.legend ?? {}).filter((e) => e && typeof e === 'object' && e.tile === ${JSON.stringify(tile)}).map((e) => e[${JSON.stringify(field)}]); })()`;
  /** A knight's board where the goal can be reached only through the door, with the key a jump from the start. */
  const knightBoard = async () => {
    await knightLevel();
    await paintKeyAndDoor();
    await tool("Wall");
    await click(5, 6); // the goal's other way in
    await setAbility("pick_up", true);
  };
  const PROBLEM_NONE = "None. The engine accepts this level.";

  await check("M5.5: a new level can be a knight's: the heading, the abilities and the palette's words follow the piece, and Undo and Redo take it back and forth", async () => {
    const logs = b.logs.length;
    await newLevel();
    expect((await getValue("Piece")) === "Pawn" && (await abilityHeading()) === "The pawn can", "a new level is a pawn's");
    expect((await toolTitle("Pit")).includes("Stepping in loses the run") && (await toolTitle("Start")).includes("Where the pawn begins (R turns it)"), `the pawn's words: ${await toolTitle("Pit")} | ${await toolTitle("Start")}`);
    expect(!(await abilityBoxes()).some((a) => a.name === "pick_up"), "the pawn is not offered pick_up");
    await choosePiece("Knight");
    const knights = await abilityBoxes();
    expect(knights.some((a) => a.name === "jump" && a.on), `jump is ticked: ${knights.map((a) => a.name).join(", ")}`);
    expect(knights.some((a) => a.name === "pick_up" && !a.on) && knights.some((a) => a.name === "inventory" && !a.on), "pick_up and inventory are offered, unticked");
    await waitToolTitle("Pit", "Landing in it loses the run", "the pit's knight wording");
    await waitToolTitle("Start", "Where the knight begins (R turns it)", "the start's knight wording");
    expect((await toolTitle("Gem")).includes("Collected by landing on it"), `the gem's words: ${await toolTitle("Gem")}`);
    expect((await saved())[0].piece === "knight", "the piece is saved");
    await clickButton("Undo", ".ed-toolbar");
    await waitText('[data-field="api"] legend', `t === 'The pawn can'`, "one Undo to bring the pawn back");
    await waitToolTitle("Pit", "Stepping in loses the run", "the pit's pawn wording back");
    await waitToolTitle("Start", "Where the pawn begins (R turns it)", "the start's pawn wording back");
    expect((await getValue("Piece")) === "Pawn" && !(await abilityBoxes()).some((a) => a.name === "pick_up"), "the field and the abilities are the pawn's again");
    await clickButton("Redo", ".ed-toolbar");
    await waitText('[data-field="api"] legend', `t === 'The knight can'`, "Redo to bring the knight back");
    await waitToolTitle("Start", "Where the knight begins (R turns it)", "the start's knight wording after Redo");
    expect((await getValue("Piece")) === "Knight", "the field says Knight again");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: a key and a door: both tools are in the palette, both squares are drawn, and the fields start with a matching name", async () => {
    const logs = b.logs.length;
    await knightLevel();
    for (const [name, hint] of [["Key", "Picked up with pick_up(), and kept in the satchel"], ["Door", "Opens only for a piece carrying its key"]]) {
      expect((await toolTitle(name)).includes(hint), `${name}'s hint: ${await toolTitle(name)}`);
      const group = await b.evaluate(`[...document.querySelectorAll('.tool')].find((t) => t.querySelector('.tool-name').textContent === ${JSON.stringify(name)}).closest('.pal-tools').previousElementSibling.textContent`);
      expect(group === "Words", `${name} is in the "${group}" group`);
    }
    await paintKeyAndDoor();
    await b.waitFor(`document.querySelectorAll('.ed-board .board g.key').length === 1 && document.querySelectorAll('.ed-board .board g.door').length === 1`, 15_000, "a key and a door drawn on the board");
    await selectSquare(1, 2);
    expect((await text(".props-what")).includes("b3"), `the Square tab names the square: ${await text(".props-what")}`);
    expect((await getValue("The key's name")) === "key", "a painted key is named key");
    await selectSquare(6, 5);
    expect((await text(".props-what")).includes("g6"), "the Square tab names the door's square");
    expect((await getValue("The key it wants")) === "key", "a painted door wants key");
    const offered = await b.evaluate(`[...document.querySelectorAll('datalist option')].map((o) => o.value)`);
    expect(offered.includes("key"), `the door's suggestions: ${offered.join(", ")}`);
    expect(await b.evaluate(`${fieldBox("The key it wants")}.querySelector('input').getAttribute('list') === document.querySelector('datalist').id`), "the field is tied to its suggestions");
    await settled();
    expect((await problemsText()).includes(PROBLEM_NONE), `problems: ${await problemsText()}`);
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: a door that lost its key, and a key on a pawn's level: the engine's sentences appear in Problems, with the door's square marked", async () => {
    const logs = b.logs.length;
    await knightLevel();
    await paintKeyAndDoor();
    await selectSquare(1, 2);
    await setValue("The key's name", "brass");
    await waitText(".ed-problems", `t.includes("wants the key 'key', and no board of the level has a key with that name")`, "the engine's sentence about a door with no key");
    expect((await text(".problem-link strong")).trim() === "g6", `the problem is on ${await text(".problem-link strong")}`);
    expect(await b.evaluate(`document.querySelectorAll('.ed-board .ed-marks .ed-problem').length === 1`), "the door's square is marked on the board");
    expect(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`), "Test-play waits while the door has no key");
    await setValue("The key's name", "key");
    await waitText(".ed-problems", `t.includes(${JSON.stringify(PROBLEM_NONE)})`, "Problems to clear once the key has its name back");
    expect(await b.evaluate(`document.querySelectorAll('.ed-board .ed-marks .ed-problem').length === 0`), "the mark goes with the problem");
    await choosePiece("Pawn");
    await waitText(".ed-problems", `t.includes("keys and doors are for the knight: this level's piece is the pawn")`, "the engine's sentence about a key on a pawn's level");
    await choosePiece("Knight");
    await waitText(".ed-problems", `t.includes(${JSON.stringify(PROBLEM_NONE)})`, "Problems to clear again on the knight");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: a key named with digits is kept as a number, for the key and for the door that wants it", async () => {
    const logs = b.logs.length;
    await knightLevel();
    await paintKeyAndDoor();
    await selectSquare(1, 2);
    await setValue("The key's name", "12");
    await selectSquare(6, 5);
    await setValue("The key it wants", "12");
    await afterEdit();
    expect((await problemsText()).includes(PROBLEM_NONE), `problems: ${await problemsText()}`);
    // compared here, in Node: the saved legend holds the number 12, not the text "12"
    const names = async (tile, field) => JSON.stringify(await b.evaluate(savedNames(tile, field)));
    await b.waitFor(`JSON.stringify(${savedNames("key", "name")}) === '[12]' && JSON.stringify(${savedNames("door", "key")}) === '[12]'`, 15_000, "the saved level to name the key 12");
    expect((await names("key", "name")) === "[12]" && (await names("door", "key")) === "[12]", "the saved names are numbers");
    await selectSquare(6, 5);
    expect((await getValue("The key it wants")) === "12", "the field still shows 12");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: the check jumps, picks up and goes through the door: a route with a count of lines; without pick_up, no route", async () => {
    const logs = b.logs.length;
    await knightBoard();
    await pressCheck();
    await waitText(".solve-box", `t.includes('A route exists')`, "the answer", 60_000);
    const said = await solveText();
    expect(/A route exists: plain calls do it in \d+ lines?\./.test(said), `the answer: ${said.slice(0, 120)}`);
    await setAbility("pick_up", false);
    await pressCheck("Check again");
    await waitText(".solve-box", `t.includes('No route found.')`, "the no-route answer", 60_000);
    expect((await solveText()).includes("No route found. Every jump, wait and pick-up was tried."), `the answer: ${(await solveText()).slice(0, 120)}`);
    await setAbility("pick_up", true);
    expect((await abilityBoxes()).some((a) => a.name === "pick_up" && a.on), "pick_up is ticked again");
    await pressCheck("Check again");
    await waitText(".solve-box", `t.includes('A route exists') && !t.includes('older version')`, "a route again", 60_000);
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: test-play of a knight level with a key and a door: a knight on the board, the satchel empty, the door refuses without the key, a run that takes the key solves it", async () => {
    const logs = b.logs.length;
    await knightBoard();
    await settled();
    await testPlay();
    const first = await b.evaluate(`({ boxes: document.querySelectorAll('.board-host .satchel-box').length, chips: document.querySelectorAll('.board-host .satchel-chip-name').length, rings: document.querySelectorAll('.board-host .board .landings *').length })`);
    expect(first.boxes === 1 && first.chips === 0, `the satchel panel: ${first.boxes} shown, ${first.chips} keys in it`);
    expect(first.rings > 0, "the board shows the knight's landing squares");
    // up to the door without picking the key up: the door's own words
    await runProgram("knight.jump(1, 2)\nknight.jump(1, 2)\nknight.jump(1, 2)\nknight.jump(2, 1)\nknight.jump(1, -2)\n");
    expect((await text(".outcome")).includes("is locked"), "landing on the door without its key says the door is locked");
    expect(!(await text(".outcome")).includes("Solved"), "that run is not a solution");
    // the key, then the door, then the goal
    await runProgram("knight.jump(1, 2)\nknight.pick_up()\nknight.jump(1, 2)\nknight.jump(1, 2)\nknight.jump(2, 1)\nknight.jump(1, -2)\nknight.jump(1, 2)\n");
    expect((await text(".outcome")).includes("Solved"), "taking the key and going through the door solves the level");
    await b.waitFor(`[...document.querySelectorAll('.board-host .satchel-chip-name')].some((e) => e.textContent === 'key')`, 20_000, "the satchel to show the key");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  // -- M5.5 (E2): a lesson level copied, a knight level exported, imported and shared, none of it needing progress --------
  // The solved-level count and the lesson-level entries in the curriculum's progress: "no progress" means both are 0.
  const progressFacts = () =>
    b.evaluate(`(() => { let p = {}; try { p = JSON.parse(localStorage.getItem('rank-and-file:progress') ?? '{}') ?? {}; } catch {} const e = Object.entries(p);
      return { solved: e.filter(([, v]) => v && v.stars > 0).length, lessons: e.filter(([k]) => /^ch\\d/.test(k)).length }; })()`);
  const expectNoProgress = async (when) => {
    const p = await progressFacts();
    expect(p.solved === 0 && p.lessons === 0, `${when}: progress has ${p.solved} solved levels and ${p.lessons} lesson entries`);
  };
  /** The first level's id, as the editor's address names it. */
  const levelId = async () => (await b.evaluate(`location.hash`)).split("/")[2];
  /** The key names (field "name") or the keys wanted (field "key") a saved level gives its key or door tiles, in the file's own types. */
  const namesIn = (id, tile, field) =>
    b.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:editor') ?? '{"levels":{}}'); const data = s.levels[${JSON.stringify(id)}]?.data ?? {};
      return JSON.stringify(Object.values(data.legend ?? {}).filter((e) => e && typeof e === 'object' && e.tile === ${JSON.stringify(tile)}).map((e) => e[${JSON.stringify(field)}])); })()`);
  /** Whether two saved levels hold the same data apart from their ids (keys in any order), and which top-level keys differ. */
  const sameData = (a, c) =>
    b.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:editor') ?? '{"levels":{}}');
      const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
      const one = s.levels[${JSON.stringify(a)}]?.data, two = s.levels[${JSON.stringify(c)}]?.data;
      if (!one || !two) return { same: false, differing: ['(a level is missing)'] };
      const keys = [...new Set([...Object.keys(one), ...Object.keys(two)])].filter((k) => k !== 'id');
      const differing = keys.filter((k) => JSON.stringify(canon(one[k])) !== JSON.stringify(canon(two[k])));
      return { same: differing.length === 0, differing }; })()`);
  /** A program that takes the key, goes through the door and reaches the goal on knightBoard()'s board (written for it). */
  const KNIGHT_ROUTE = "knight.jump(1, 2)\nknight.pick_up()\nknight.jump(1, 2)\nknight.jump(1, 2)\nknight.jump(2, 1)\nknight.jump(1, -2)\nknight.jump(1, 2)\n";
  const ringsOnBoard = () => b.evaluate(`document.querySelectorAll('.board-host .board .landings *').length`);
  const satchelBoxes = () => b.evaluate(`document.querySelectorAll('.board-host .satchel-box').length`);

  await check("M5.5: with no progress, a Chapter 8 level can be copied into the editor: the engine accepts it, it is a knight's with keys and doors, and it carries no hints, starter, lesson or chapter", async () => {
    const logs = b.logs.length;
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/editor` });
    await b.waitFor(`document.querySelector('.ed-copy select')`, 60_000, "the copy picker");
    await expectNoProgress("before the copy");
    const picked = await b.evaluate(`(() => { const s = document.querySelector('.ed-copy select'); const i = [...s.options].findIndex((o) => o.value === 'ch08-l03'); if (i < 0) return false; s.selectedIndex = i; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === 'ch08-l03'; })()`);
    expect(picked, "the copy picker lists ch08-l03");
    await clickButton("Copy it", ".ed-copy");
    await b.waitFor(`location.hash.startsWith('#/editor/') && document.querySelector('.ed-board .board') && document.querySelector('.props')`, 60_000, "the copy");
    await settled();
    expect((await problemsText()).includes(PROBLEM_NONE), `the engine does not accept the copy: ${(await problemsText()).slice(0, 160)}`);
    await openTab("Level");
    expect((await abilityHeading()) === "The knight can" && (await getValue("Piece")) === "Knight", `the heading says "${await abilityHeading()}"`);
    const squares = await b.evaluate(`({ keys: document.querySelectorAll('.ed-board .board g.key').length, doors: document.querySelectorAll('.ed-board .board g.door').length })`);
    expect(squares.keys >= 1 && squares.doors >= 1, `on the board: ${squares.keys} keys, ${squares.doors} doors`);
    // select a door by clicking it on the board: its key field names a key
    const at = await b.evaluate(`(() => { const r = document.querySelector('.ed-board .board g.door').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await tool("Select");
    await mouse("mouseMoved", at.x, at.y);
    await mouse("mousePressed", at.x, at.y);
    await mouse("mouseReleased", at.x, at.y);
    await sleep(150);
    expect(await b.evaluate(`!!${fieldBox("The key it wants")}`), "selecting a door shows its key field");
    expect((await getValue("The key it wants")).length > 0, "the door's key field has a value");
    // the saved copy: counts and booleans only
    const [level] = await saved();
    const left = ["hints", "starter", "lesson", "lesson_board", "mastery", "chapter"].filter((key) => key in level);
    expect(left.length === 0, `left in the copy: ${left.join(", ")}`);
    expect(level.piece === "knight" && /\(copy\)$/.test(level.title), "a knight's level, titled as a copy");
    const legend = Object.values(level.legend ?? {}).filter((e) => e && typeof e === "object");
    expect(legend.some((e) => e.tile === "key") && legend.some((e) => e.tile === "door"), "the saved legend has a key and a door");
    await expectNoProgress("after the copy");
    expect(noisy(logs) === 0, "the console logged an error");
    return `${squares.keys} keys, ${squares.doors} doors on the board`;
  });

  await check("M5.5: a knight level with a key named 12 is exported and imported: a second level with the same data, the piece and the number names across", async () => {
    const logs = b.logs.length;
    await knightBoard();
    for (const [x, y, label] of [[1, 2, "The key's name"], [6, 5, "The key it wants"]]) {
      await selectSquare(x, y);
      await setValue(label, "12");
    }
    await afterEdit();
    expect((await problemsText()).includes(PROBLEM_NONE), `problems before the export: ${await problemsText()}`);
    await b.waitFor(`JSON.stringify(${savedNames("key", "name")}) === '[12]' && JSON.stringify(${savedNames("door", "key")}) === '[12]'`, 15_000, "the saved level to name the key 12");
    const firstId = await levelId();
    await b.evaluate(`(() => { window.__saved = []; const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (blob) => { window.__blob = blob; return make(blob); }; HTMLAnchorElement.prototype.click = function () { window.__saved.push(this.download); }; })()`);
    await clickButton("Export", ".ed-toolbar");
    expect(/\.yaml$/.test((await b.evaluate(`window.__saved[0] ?? ''`)) ), "Export saves a .yaml file");
    const exported = await b.evaluate(`window.__blob.text()`);
    const dir = mkdtempSync(join(tmpdir(), "rank-and-file-"));
    try {
      const file = join(dir, "knight-level.yaml");
      writeFileSync(file, exported);
      await b.send("Page.navigate", { url: `${base}#/editor` });
      await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
      const { root: doc } = await b.send("DOM.getDocument", {});
      const { nodeId } = await b.send("DOM.querySelector", { nodeId: doc.nodeId, selector: "input[type=file]" });
      await b.send("DOM.setFileInputFiles", { files: [file], nodeId });
      await b.waitFor(`location.hash.startsWith('#/editor/') && document.querySelector('.ed-board .board') && document.querySelector('.props')`, 60_000, "the imported level");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await settled();
    const secondId = await levelId();
    expect(secondId && secondId !== firstId, "an import is a second level, not the first again");
    expect((await saved()).length === 2, `${(await saved()).length} levels saved`);
    const same = await sameData(firstId, secondId);
    expect(same.same, `the two levels differ in: ${same.differing.join(", ")}`);
    expect((await abilityHeading()) === "The knight can" && (await getValue("Piece")) === "Knight", "the imported level is a knight's");
    expect((await namesIn(secondId, "key", "name")) === "[12]" && (await namesIn(secondId, "door", "key")) === "[12]", "the imported key and door names are the number 12");
    expect((await problemsText()).includes(PROBLEM_NONE), `problems after the import: ${await problemsText()}`);
    await selectSquare(1, 2);
    expect((await getValue("The key's name")) === "12", "the field shows 12 on the imported key");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: a knight level whose solution is kept is shared: every check passes, and its link, opened with no progress at all, plays the level and a run of the same program solves it", async () => {
    const logs = b.logs.length;
    await knightBoard();
    await settled();
    await testPlay();
    await runProgram(KNIGHT_ROUTE);
    expect((await text(".outcome")).includes("Solved"), "the program should solve the knight's board in test-play");
    await clickButton("Keep this as the level's solution", ".keep-solution");
    await backToEditor();
    await expectNoProgress("before sharing");
    await openShare();
    const marks = await shareChecks();
    expect(marks.length === 3 && marks.every((m) => m === "✓"), `the marks: ${marks.join(" ")}`);
    const link = await b.evaluate(`document.querySelector('.share-out input[aria-label="Link"]').value`);
    expect(link.includes("#/play/rf1."), "the link carries an rf1 code");
    await closeShare();
    // a browser that has never played: no storage at all, then the link
    await b.evaluate(`localStorage.clear()`);
    await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}${link.slice(link.indexOf("#"))}` });
    await b.waitFor(`document.querySelector('.level[data-level-id^="shared-"] .board-host .board .piece') && !document.querySelector('.level-right .btn-primary').disabled`, 90_000, "the shared level");
    await expectNoProgress("on opening the link");
    expect((await ringsOnBoard()) > 0, "the shared level shows a knight (its landing squares)");
    expect((await satchelBoxes()) === 1, "the shared level shows the satchel");
    await runProgram(KNIGHT_ROUTE);
    expect((await text(".outcome")).includes("Solved"), "the same program solves the shared level");
    await b.waitFor(`[...document.querySelectorAll('.board-host .satchel-chip-name')].some((e) => e.textContent === 'key')`, 20_000, "the satchel to show the key");
    await expectNoProgress("after solving the shared level");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("M5.5: a key and its door named with the same digits as text (from a file) can be edited back into agreement: retyping the digits in the door's field keeps the text, and the engine still accepts the level", async () => {
    const logs = b.logs.length;
    await knightBoard();
    // the file: this very level, with its key and its door both named "12" as text (built here, in Node; JSON is a YAML file too)
    const [level] = await saved();
    for (const entry of Object.values(level.legend ?? {})) {
      if (entry && typeof entry === "object" && entry.tile === "key") entry.name = "12";
      if (entry && typeof entry === "object" && entry.tile === "door") entry.key = "12";
    }
    const dir = mkdtempSync(join(tmpdir(), "rank-and-file-"));
    try {
      const file = join(dir, "text-names.yaml");
      writeFileSync(file, JSON.stringify(level));
      await b.send("Page.navigate", { url: `${base}#/editor` });
      await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
      const document_ = (await b.send("DOM.getDocument", {})).root.nodeId;
      const field = await b.send("DOM.querySelector", { nodeId: document_, selector: "input[type=file]" });
      await b.send("DOM.setFileInputFiles", { files: [file], nodeId: field.nodeId });
      await b.waitFor(`location.hash.startsWith('#/editor/') && document.querySelector('.ed-board .board') && document.querySelector('.props')`, 60_000, "the imported level");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await settled();
    const id = await levelId();
    const textNames = async () => (await namesIn(id, "key", "name")) === '["12"]' && (await namesIn(id, "door", "key")) === '["12"]';
    expect(await textNames(), "the imported key and door names are the text 12");
    expect((await problemsText()).includes(PROBLEM_NONE), `problems after the import: ${await problemsText()}`);
    await selectSquare(6, 5);
    expect((await getValue("The key it wants")) === "12", "the door's field shows 12");
    await setValue("The key it wants", "12"); // the same digits again, as a person retyping them would
    await afterEdit();
    expect(await textNames(), "the retyped names are still the text 12");
    expect((await problemsText()).includes(PROBLEM_NONE), `problems after retyping the door's digits: ${await problemsText()}`);
    expect((await getValue("The key it wants")) === "12", "the door's field still shows 12");
    expect(noisy(logs) === 0, "the console logged an error");
  });

  await check("editor checks leave nothing behind", async () => {
    await b.evaluate(`localStorage.clear()`);
  });

  // -- M4.4 QA3: Save to the repo (QA-055) and the promotion screen's link (QA-060) ----------------------------
  await check("QA-055: Save to the repo removes a stale solution file, notes a refused level, answers Esc with Keep it and logs no error", async () => {
    await levelWithKeptSolution();
    if (!(await hasButton("Save to the repo", ".ed-toolbar"))) return "skipped: not the dev server (the button exists only in `vite dev`)";
    const id = (await b.evaluate(`location.hash`)).split("/")[2];
    expect(/^[a-z0-9-]+$/.test(id), `draft id ${id}`);
    const drafts = join(root, "drafts");
    const made = !existsSync(drafts);
    const level = join(drafts, `${id}.yaml`);
    const solution = join(drafts, `${id}.py`);
    const status = () => text("#ed-status");
    const post = (body) =>
      b.evaluate(`(async () => { const r = await fetch('/__rank-and-file/save-level', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(${JSON.stringify(body)}) }); return { status: r.status, body: await r.json() }; })()`);
    const logStart = b.logs.length;
    try {
      // a save with a kept solution writes both files
      await clickButton("Save to the repo", ".ed-toolbar");
      await b.waitFor(`document.querySelector('#ed-status')?.textContent.includes('Saved')`, 15_000, "the save");
      expect(existsSync(level) && existsSync(solution), "the level and its solution are written");
      expect((await status()).includes(`drafts/${id}.py`) && !(await status()).includes("Removed"), "the status names both files and removes nothing");
      // 1d: the "does it exist?" answer is a 200, not an error
      const exists = await post({ id, yaml: "x: 1" });
      expect(exists.status === 200 && exists.body.exists === true, `an existing file answers ${exists.status}`);
      // 1a: take the solution away and save again
      await openTab("Rules");
      await clickButton("Remove", '[data-field="solution"]');
      await sleep(200);
      await clickButton("Save to the repo", ".ed-toolbar");
      await b.waitFor(`document.querySelector('.ed-confirm .confirm-step')`, 15_000, "the confirm step");
      // 1c: Esc answers "Keep it" and does not open Settings
      await b.evaluate(`document.querySelector('.ed-confirm .btn-danger').focus()`);
      await press("Escape");
      await b.waitFor(`document.querySelector('#ed-status')?.textContent.includes('Not saved')`, 10_000, "Not saved after Esc");
      expect(!(await b.evaluate(`!!document.querySelector('.ed-confirm .confirm-step')`)), "Esc closes the question");
      expect(!(await b.evaluate(`!!document.querySelector('dialog[open]')`)), "and does not open Settings");
      expect(existsSync(solution), "nothing changed on disk");
      await clickButton("Save to the repo", ".ed-toolbar");
      await b.waitFor(`document.querySelector('.ed-confirm .confirm-step')`, 15_000, "the confirm step again");
      await clickButton("Yes, replace it", ".ed-confirm");
      await b.waitFor(`document.querySelector('#ed-status')?.textContent.includes('Saved')`, 15_000, "the replacing save");
      expect(!existsSync(solution) && existsSync(level), "the old .py is gone and the level stays");
      expect((await status()).includes(`Removed the old drafts/${id}.py`), "the status says so");
      expect(!(await status()).includes("refuses"), "a level the engine accepts gets no warning");
      // 1b: a level the engine refuses is still saved, with a word about it
      await tool("Rook");
      await click(0, 6);
      await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
      await settled();
      await clickButton("Save to the repo", ".ed-toolbar");
      await b.waitFor(`document.querySelector('.ed-confirm .confirm-step')`, 15_000, "the confirm step for the refused level");
      await clickButton("Yes, replace it", ".ed-confirm");
      await b.waitFor(`document.querySelector('#ed-status')?.textContent.includes('Saved')`, 15_000, "the save of the refused level");
      expect((await status()).includes("The engine refuses this level as it stands"), "the status says the engine refuses it");
      expect(existsSync(level), "and the draft is saved anyway");
      // 1d: none of that logged a console error
      const noisy = b.logs.slice(logStart).filter((line) => /Failed to load resource|\[exception\]|\[console\.error\]|\[log\.error\]/.test(line));
      expect(noisy.length === 0, `console errors: ${noisy.join(" | ")}`);
      // and a bad id is still refused with a 4xx (this one is meant to be logged by the browser, so it comes last)
      const bad = await post({ id: "../escape", yaml: "x: 1" });
      expect(bad.status >= 400 && bad.status < 500, `a bad id answers ${bad.status}`);
      expect(!existsSync(join(root, "escape.yaml")), "and writes nothing");
    } finally {
      rmSync(level, { force: true });
      rmSync(solution, { force: true });
      if (made && existsSync(drafts) && readdirSync(drafts).length === 0) rmSync(drafts, { recursive: true, force: true });
    }
    return `saved, stale .py removed, refused level noted, Esc keeps${made ? " (drafts/ made and removed)" : ""}`;
  });

  await check("QA-060: the promotion screen's Free Play link and buttons are in view at 1440 x 900 and 1000 x 800", async () => {
    const solvedTier = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ch06-l0${n}`, { stars: 3, hints: 0, failedRuns: 0, helped: false, solutionSeen: false, code: null }]));
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/lessons` });
    await b.waitFor(`document.querySelector('main')`, 60_000, "the app");
    await b.evaluate(`localStorage.setItem('rank-and-file:progress', ${JSON.stringify(JSON.stringify(solvedTier))}); true`);
    const seen = [];
    try {
      for (const [width, height] of [[1440, 900], [1000, 800]]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}#/promotion/pawn` });
        await b.waitFor(`document.querySelector('.promotion .pr-to') && document.querySelector('.pr-free')`, 60_000, "the ceremony and its link");
        await sleep(300);
        const box = await b.evaluate(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { height: innerHeight, link: r('.pr-free').bottom, buttons: r('.pr-actions').bottom, linkTop: r('.pr-free').top, headline: r('.pr-headline').top }; })()`);
        expect(box.link <= box.height && box.buttons <= box.height, `${width}x${height}: link bottom ${Math.round(box.link)}, buttons bottom ${Math.round(box.buttons)}, window ${box.height}`);
        expect(box.linkTop > box.buttons, `${width}x${height}: the link still follows the buttons`);
        expect(box.headline > 0, "the headline is on screen");
        seen.push(`${width}x${height}: ${Math.round(box.link)}`);
      }
    } finally {
      await b.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
      await b.evaluate(`localStorage.clear()`);
    }
    return `link bottom ${seen.join(", ")}`;
  });

  // -- QA-061: the Sandbox's scratch level in the editor (#/free/sandbox/board) --------------------------------------
  const SCRATCH_LEVEL = '.level[data-level-id="sandbox"]';
  const scratchLoad = (hash, { fresh = false } = {}) => b.send("Page.navigate", { url: `${base}?${fresh ? "fresh" : "reload"}=${Date.now()}${hash}` });
  /** A fresh page on the Sandbox's board editor, the engine's answer in, the board focused. */
  async function scratchEditor() {
    await scratchLoad("#/free/sandbox/board", { fresh: true });
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.tool') && document.querySelector('[data-field="api"]')`, 90_000, "the Sandbox's board editor");
    await settled();
    await focusBoard();
  }
  const scratchScreenReady = () =>
    b.waitFor(`document.querySelector('${SCRATCH_LEVEL} .board-host .board .piece') && !document.querySelector('${SCRATCH_LEVEL} .level-right .btn-primary').disabled`, 90_000, "the Sandbox's level screen");
  /** What the scratch level keeps in this browser (its own key): the board's map as text, and the code typed against it, if any. */
  const scratchKept = () =>
    b.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('rank-and-file:sandbox') ?? '{}'); return { map: s.level?.map ?? null, code: typeof s.code === 'string' ? s.code : null }; })()`);
  const scratchWalls = async () => (((await scratchKept()).map ?? "").match(/#/g) ?? []).length;
  const wallsDrawn = (scope) => b.evaluate(`document.querySelectorAll(${JSON.stringify(`${scope} .board .wall`)}).length`);
  const hashNow = () => b.evaluate(`location.hash`);
  const levelScreenUp = () => b.evaluate(`!!document.querySelector('.level[data-level-id]')`);

  await check("QA-061: the scratch editor has no title, brief, trains or difficulty, no Share, Export or Save to the repo, no solvability check, no My levels link, no Hints tab, and its Rules tab has a 'Starter code' section with no Par field or solution block", async () => {
    await scratchEditor();
    const labels = () => b.evaluate(`[...document.querySelectorAll('.props .field-label')].map((l) => l.textContent.trim())`);
    const levelLabels = await labels();
    for (const gone of ["Title", "Brief", "What it trains", "Difficulty"]) expect(!levelLabels.includes(gone), `the Level tab still has a ${gone} field`);
    const buttons = await b.evaluate(`[...document.querySelectorAll('main button, main a')].map((e) => e.textContent.trim())`);
    for (const gone of [/^Share/, /^Export/, /Save to the repo/, /^Check/, /^Try again/, /My levels/]) expect(!buttons.some((t) => gone.test(t)), `a ${gone} control is on the page`);
    expect(!(await b.evaluate(`!!document.querySelector('.solve-box') || !!document.querySelector('a[href="#/editor"]')`)), "a solvability box or a link to My levels is on the page");
    const tabs = await b.evaluate(`[...document.querySelectorAll('.props .tab')].map((t) => t.textContent.trim())`);
    expect(tabs.includes("Level") && tabs.includes("Rules") && !tabs.includes("Hints"), `tabs: ${tabs}`);
    await openTab("Rules");
    await sleep(150);
    // the section that holds the starter code is headed "Starter code" (not "Par and starter code"); "What the player will read" follows it
    const headings = await b.evaluate(`[...document.querySelectorAll('.props .rules-section > h3')].map((h) => h.textContent.trim())`);
    expect(headings.includes("Starter code") && !headings.some((t) => /par/i.test(t)), `the Rules tab's sections: ${headings}`);
    const rulesLabels = await labels();
    expect(!rulesLabels.some((l) => /^Par/.test(l) || l === "Your solution") && !(await b.evaluate(`!!document.querySelector('[data-field="par"], [data-field="solution"]')`)), "a Par field or a solution block is in the Rules tab");
    expect(rulesLabels.includes("Starter code"), "the starter code field is missing");
    return `tabs ${tabs.join("/")}; sections ${headings.join(", ")}`;
  });

  await check("QA-061: the scratch editor keeps the palette, size, facing, every ability ticked, Problems, Undo, Redo, Clear board, Start over and Write code; paint, undo and redo work", async () => {
    await scratchEditor();
    const tools = await b.evaluate(`[...document.querySelectorAll('.tool-name')].map((t) => t.textContent)`);
    for (const wanted of ["Select", "Erase", "Wall", "Pit", "Sign", "Gate", "Timed gate", "Start", "Goal", "Hidden goal", "Patrol", "Rook", "Bishop", "Route"]) expect(tools.includes(wanted), `no ${wanted} in the palette`);
    const size = await b.evaluate(`[...document.querySelectorAll('.ed-size input')].map((i) => i.value).join('x')`);
    expect(size === "8x8", `size ${size}`);
    expect((await getValue("Starts facing")) !== "", "no facing choice");
    const boxes = await b.evaluate(`[...document.querySelectorAll('[data-field="api"] label.check input')].map((i) => i.checked)`);
    expect(boxes.length > 0 && boxes.every(Boolean), `abilities ticked: ${boxes.filter(Boolean).length} of ${boxes.length}`);
    expect((await problemsText()).includes("None"), "Problems does not say None");
    for (const label of ["Undo", "Redo", "Clear board", "Start over", "Write code"]) expect(await hasButton(label, ".ed-toolbar"), `no ${label} button`);
    await tool("Wall");
    await click(2, 3);
    await settled(); // the toolbar's Undo is enabled once the change has gone through
    expect((await scratchWalls()) === 1, "the wall is not kept");
    await clickButton("Undo", ".ed-toolbar");
    await sleep(150);
    expect((await scratchWalls()) === 0, "undo does not take the wall away");
    await clickButton("Redo", ".ed-toolbar");
    await sleep(150);
    expect((await scratchWalls()) === 1, "redo does not put the wall back");
    return `${tools.length} tools, ${size}, ${boxes.length} abilities all ticked; wall painted, undone, redone`;
  });

  await check("QA-061: the scratch board is kept across a reload, shows on the level screen after Write code, and is not one of My levels", async () => {
    await scratchEditor();
    await tool("Wall");
    await click(2, 3);
    expect((await wallsDrawn(".ed-board")) === 1, "the wall is not on the editor's board");
    await scratchLoad("#/free/sandbox/board");
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.tool')`, 90_000, "the editor after the reload");
    await settled();
    expect((await wallsDrawn(".ed-board")) === 1, "the wall is gone after a reload");
    await clickButton("Write code", ".ed-toolbar");
    await scratchScreenReady();
    expect((await hashNow()) === "#/free/sandbox", `hash ${await hashNow()}`);
    expect((await wallsDrawn(".board-host")) === 1, "the level screen's board does not show the wall");
    await b.evaluate(`location.hash = '#/editor'`);
    await b.waitFor(`document.querySelector('.editor-list h1')`, 30_000, "My levels");
    expect((await b.evaluate(`document.querySelectorAll('.my-level').length`)) === 0, "My levels lists a level");
    const mine = await b.evaluate(`Object.keys(JSON.parse(localStorage.getItem('rank-and-file:editor') ?? '{}').levels ?? {}).length`);
    expect(mine === 0, `the editor's own key holds ${mine} entries`);
    return "kept after reload, on the level screen, not in My levels";
  });

  await check("QA-061: Start over asks in the page (and says the code goes too); Keep it changes nothing; Yes gives back the starting board and code", async () => {
    await scratchLoad("#/free/sandbox", { fresh: true });
    await scratchScreenReady();
    const starting = await editorText();
    const program = "pawn.move()\npawn.move()\n# typed by the check\n";
    await setCode(program);
    await sleep(700);
    expect((await scratchKept()).code === program, "the typed code is not kept");
    await b.evaluate(`document.querySelector('.level-right a[href="#/free/sandbox/board"]').click()`);
    await b.waitFor(`document.querySelector('.ed-board .board') && document.querySelector('.tool')`, 90_000, "the board editor");
    await settled();
    await tool("Wall");
    await click(2, 3);
    expect((await wallsDrawn(".ed-board")) === 1, "the wall is not painted");
    await clickButton("Start over", ".ed-toolbar");
    const question = await text(".ed-confirm");
    expect(/code goes too/i.test(question) && (await hasButton("Yes, start over", ".ed-confirm")) && (await hasButton("Keep it", ".ed-confirm")), `the question: ${question}`);
    await clickButton("Keep it", ".ed-confirm");
    await sleep(200);
    expect((await wallsDrawn(".ed-board")) === 1 && (await scratchWalls()) === 1, "Keep it changed the board");
    expect((await scratchKept()).code === program, "Keep it changed the code");
    await clickButton("Start over", ".ed-toolbar");
    await clickButton("Yes, start over", ".ed-confirm");
    await settled();
    expect((await wallsDrawn(".ed-board")) === 0 && (await scratchWalls()) === 0, "the wall is still there after Start over");
    const size = await b.evaluate(`[...document.querySelectorAll('.ed-size input')].map((i) => i.value).join('x')`);
    expect(size === "8x8", `size ${size}`);
    await clickButton("Write code", ".ed-toolbar");
    await scratchScreenReady();
    const facts = await b.evaluate(`(() => {
      const area = document.querySelector('.board-host .board .squares').getBoundingClientRect();
      const at = (s) => { const r = document.querySelector('.board-host .board ' + s).getBoundingClientRect(); return { x: (r.x + r.width / 2 - area.x) / area.width, y: (r.y + r.height / 2 - area.y) / area.height }; };
      return { squares: document.querySelectorAll('.board-host .board .squares rect.sq-light, .board-host .board .squares rect.sq-dark').length, piece: at('.piece'), goal: at('.goal') };
    })()`);
    expect(facts.squares === 64 && facts.piece.x < 0.25 && facts.piece.y > 0.75 && facts.goal.x > 0.75 && facts.goal.y < 0.25, `board after Start over: ${JSON.stringify(facts)}`);
    const now = await editorText();
    expect(now.trimEnd() === starting.trimEnd(), "the editor does not show the starting code again");
    expect(now.trimEnd() !== program.trimEnd(), "the typed code is still in the editor");
    return "asked in the page, Keep it kept, Yes reset the board and the code";
  });

  await check("QA-061: a scratch level the engine refuses opens the board editor with Problems, Write code does not lead on, and a goal put back opens the level screen again", async () => {
    await scratchEditor();
    await tool("Erase");
    await click(7, 7); // the goal
    await b.waitFor(`document.querySelector('.problem-link')`, 30_000, "the problem");
    const problems = await problemsText();
    expect(/Problems \(1\)/.test(problems) && /goal/i.test(problems), `Problems: ${problems}`);
    const write = await b.evaluate(`(() => { const e = document.querySelector('.ed-toolbar .btn-primary'); return { label: e.textContent, disabled: e.disabled, title: e.title }; })()`);
    expect(write.label === "Write code" && write.disabled && write.title.includes("Fix the problem"), `the main button: ${JSON.stringify(write)}`);
    await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').click()`);
    await sleep(300);
    expect((await hashNow()) === "#/free/sandbox/board" && !(await levelScreenUp()), "Write code led on");
    await scratchLoad("#/free/sandbox");
    await b.waitFor(`document.querySelector('.ed-board .board') || document.querySelector('.level[data-level-id]')`, 90_000, "the refused level's screen");
    await settled();
    expect((await hashNow()) === "#/free/sandbox/board", `hash ${await hashNow()}`);
    expect(!(await levelScreenUp()) && (await b.evaluate(`!!document.querySelector('.problem-link')`)), "the editor does not show the problem");
    await tool("Goal");
    await click(7, 7);
    await settled();
    expect((await problemsText()).includes("None"), "putting the goal back leaves a problem");
    await scratchLoad("#/free/sandbox");
    await scratchScreenReady();
    expect((await hashNow()) === "#/free/sandbox", "the level screen did not open for a goal put back");
    return "refused: editor with Problems, Write code disabled; accepted again: level screen";
  });

  // -- QA-068: a gate's word ---------------------------------------------------------------------------------------
  const badgeTexts = `[...document.querySelectorAll('.ed-board .board .squares g.gate:not(.timed-gate) .badge-text')].map((e) => e.textContent)`;
  const gateBadges = () => b.evaluate(badgeTexts);
  const waitBadges = (wanted, what) => b.waitFor(`JSON.stringify(${badgeTexts}) === ${JSON.stringify(JSON.stringify(wanted))}`, 30_000, what);

  await check("QA-068: a gate's word: its field follows the question's, the board's badge says the word (and ? again when it is emptied), the engine's sentences answer a word with no question and one that is too long", async () => {
    await newLevel();
    await tool("Gate");
    await click(3, 3);
    await setValue("The answer that opens it", "alpha");
    const captions = await b.evaluate(`[...document.querySelectorAll('.props .field > .field-label')].map((e) => e.textContent)`);
    const [asks, word] = [captions.indexOf("What the guard asks (optional)"), captions.indexOf("A word on the gate (optional)")];
    expect(asks >= 0 && word === asks + 1, `captions: ${captions.join(" | ")}`);
    await setValue("What the guard asks (optional)", "Who goes?");
    await waitBadges(["?"], "the gate's ? badge");
    await setValue("A word on the gate (optional)", "smallest");
    await waitBadges(["smallest"], "the gate's word on the board");
    await settled();
    expect((await problemsText()).includes("None"), `problems: ${await problemsText()}`);
    await setValue("A word on the gate (optional)", "");
    await waitBadges(["?"], "? back on the gate once the word is emptied");
    // a word with no question: the engine's sentence
    await setValue("A word on the gate (optional)", "abc");
    await setValue("What the guard asks (optional)", "");
    await waitText(".ed-problems", `t.includes('needs a question')`, "the engine's sentence about a word needing a question");
    expect(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`),"Test-play should wait while the draft has this problem");
    // a word of 9 characters with a question: the engine's other sentence
    await setValue("What the guard asks (optional)", "Who goes?");
    await setValue("A word on the gate (optional)", "abcdefghi");
    await waitText(".ed-problems", `t.includes('at most 8 characters')`, "the engine's sentence about a word too long");
    // 8 characters is the longest the engine takes
    await setValue("A word on the gate (optional)", "abcdefgh");
    await waitBadges(["abcdefgh"], "an 8-character word on the board");
    await settled();
    expect((await problemsText()).includes("None") && !(await b.evaluate(`document.querySelector('.ed-toolbar .btn-primary').disabled`)), `problems: ${await problemsText()}`);
    return `captions in order (question ${asks + 1}, word ${word + 1}); badge "?" -> word -> "?"; both of the engine's sentences shown; ${(await gateBadges()).length} gate on the board`;
  });
}
