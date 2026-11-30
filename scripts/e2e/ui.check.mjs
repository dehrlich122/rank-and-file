// End-to-end checks for UI behaviour around the game: the settings menu,
// playback controls and autocomplete. Never put editor contents into a check's
// message (see helpers.mjs).
import { sleep } from "./cdp.mjs";
import { BUTTONS, levelHelpers, settingsHelpers } from "./helpers.mjs";
import { expect } from "./suite.mjs";

export default async function uiChecks({ browser: b, base, root, check }) {
  const { solution, openLevel, setCode, clickButton, editorText } = levelHelpers(b, base, root);
  const { keepingSettings } = settingsHelpers(b);
  const dialogOpen = () => b.evaluate(`document.querySelector('.settings-dialog').open`);
  const choose = (key, value) => b.evaluate(`document.querySelector('input[name="setting-${key}"][value="${value}"]').click()`);
  const closeDialog = () => b.evaluate(`document.querySelector('.settings-dialog').close()`);

  // -- QA-006: settings menu -----------------------------------------------------------------
  await check("QA-006: the Settings button is on every screen", async () => {
    const seen = [];
    for (const hash of ["#/", "#/level/ch01-l01", "#/harness"]) {
      await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}${hash}` });
      await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, `settings button on ${hash}`);
      seen.push(hash);
    }
    return seen.join(" ");
  });

  await check("QA-006: Esc opens settings from the board and closes it again, returning focus", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await b.evaluate(`localStorage.clear()`);
    await b.evaluate(`document.querySelector('.level-middle .btn-icon:not([disabled])')?.focus() ?? document.querySelector('.scrubber').focus()`);
    const before = await b.evaluate(`document.activeElement?.className ?? ''`);
    await b.key("Escape");
    expect(await dialogOpen(), "Esc didn't open settings");
    await b.key("Escape");
    await sleep(50);
    const after = await b.evaluate(`document.activeElement?.className ?? ''`);
    expect(!(await dialogOpen()), "Esc didn't close settings");
    expect(before === after, `focus went to "${after}" instead of back to "${before}"`);
  });

  await check("QA-006: Esc opens settings from inside the code editor", async () => {
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("Escape");
    expect(await dialogOpen(), "Esc in the editor didn't open settings");
    await closeDialog();
  });

  await check("QA-006: with the editor's search panel open, Esc only closes the search", async () => {
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("f", { code: "KeyF", modifiers: 2 }); // Ctrl+F
    await b.waitFor(`document.querySelector('.level-right .cm-search')`, 3000, "search panel");
    await b.key("Escape");
    await sleep(50);
    const searchOpen = await b.evaluate(`!!document.querySelector('.level-right .cm-search')`);
    expect(!searchOpen && !(await dialogOpen()), `search open: ${searchOpen}, settings open: ${await dialogOpen()}`);
  });

  await check("QA-006: opening settings pauses playback", async () => {
    await setCode(solution("ch01-l01"));
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelectorAll('${BUTTONS}')[2].title === 'Pause'`, 10_000, "playing");
    await b.evaluate(`document.body.focus()`);
    await b.key("Escape");
    await sleep(100);
    const title = await b.evaluate(`document.querySelectorAll('${BUTTONS}')[2].title`);
    await closeDialog();
    expect(title !== "Pause", `still playing (${title})`);
  });

  await check("QA-001 + QA-006: speed syncs both ways and carries over to other levels and reloads", async () => {
    await openLevel("ch01-l01");
    await b.evaluate(`(() => { const s = document.querySelector('.speed'); s.value = '2'; s.dispatchEvent(new Event('change')); })()`);
    const inMenu = await b.evaluate(`document.querySelector('input[name="setting-speed"]:checked').value`);
    await choose("speed", "4");
    const dropdown = await b.evaluate(`document.querySelector('.speed').value`);
    await openLevel("ch01-l02");
    const nextLevel = await b.evaluate(`document.querySelector('.speed').value`);
    await openLevel("ch01-l03", { fresh: true });
    const afterReload = await b.evaluate(`document.querySelector('.speed').value`);
    expect(inMenu === "2" && dropdown === "4" && nextLevel === "4" && afterReload === "4", JSON.stringify({ inMenu, dropdown, nextLevel, afterReload }));
    return `menu ${inMenu} · dropdown ${dropdown} · next level ${nextLevel} · after reload ${afterReload}`;
  });

  await check("QA-006: theme can be forced dark or light, and set back to the system", async () => {
    const background = () => b.evaluate(`getComputedStyle(document.body).backgroundColor`);
    await choose("theme", "dark");
    const dark = await background();
    await choose("theme", "light");
    const light = await background();
    await choose("theme", "system");
    const attribute = await b.evaluate(`document.documentElement.dataset.theme ?? 'none'`);
    expect(dark === "rgb(9, 4, 22)" && light === "rgb(236, 235, 248)" && attribute === "none", `${dark} / ${light} / ${attribute}`);
    return `dark ${dark} · light ${light}`;
  });

  await check("QA-006: code text size and reduced animations apply straight away", async () => {
    await choose("codeSize", "large");
    const size = await b.evaluate(`getComputedStyle(document.querySelector('.level-right .cm-editor')).fontSize`);
    await choose("motion", "reduced");
    const transition = await b.evaluate(`getComputedStyle(document.querySelector('.level-middle .piece')).transitionProperty`);
    await choose("motion", "system");
    await choose("codeSize", "medium");
    expect(size === "17px" && transition === "none", `font ${size} · piece transition ${transition}`);
    return `font ${size} · piece transition ${transition}`;
  });

  // -- M2: Reset progress --------------------------------------------------------------------
  await check("M2: Reset progress asks inside Settings first; Cancel keeps your code, Yes clears it", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await setCode("# my notes"); // our own text, not a solution
    const hasNotes = () => b.evaluate(`document.querySelector('.level-right .cm-content').innerText.includes('my notes')`);
    await b.evaluate(`document.querySelector('.settings-button').click()`);
    await clickButton("Reset progress…", ".reset-progress");
    const asked = await b.evaluate(`!!document.querySelector('.reset-progress .confirm-step')`);
    await clickButton("Cancel", ".reset-progress");
    const keptAfterCancel = await hasNotes();
    await clickButton("Reset progress…", ".reset-progress");
    await clickButton("Yes, reset", ".reset-progress");
    await b.waitFor(`!document.querySelector('.level-right .cm-content').innerText.includes('my notes')`, 5000, "the code cleared by Reset progress");
    const note = await b.evaluate(`document.querySelector('.reset-progress').innerText.includes('Progress reset.')`);
    await closeDialog();
    await openLevel("ch01-l01", { reload: true });
    const afterReload = await hasNotes();
    expect(asked, "Reset progress didn't ask first");
    expect(keptAfterCancel, "Cancel cleared the code");
    expect(note && !afterReload, `confirmation shown: ${note}; code back after a reload: ${afterReload}`);
  });

  // -- QA-009: code panel on the right, bottom or left ----------------------------------------
  const rects = () =>
    b.evaluate(`(() => {
      const r = (s) => { const e = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(e.left), right: Math.round(e.right), top: Math.round(e.top), bottom: Math.round(e.bottom) }; };
      return { learn: r('.level-left'), board: r('.level-middle'), code: r('.level-right'), scratch: r('.repl-drawer') };
    })()`);

  await check("QA-009: Settings has a Code panel option, Right by default", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await b.evaluate(`localStorage.clear()`);
    await openLevel("ch01-l01", { fresh: true });
    const checked = await b.evaluate(`document.querySelector('input[name="setting-codePanel"]:checked')?.value`);
    const r = await rects();
    expect(checked === "right" && r.learn.right < r.board.left && r.board.right < r.code.left, `${checked} ${JSON.stringify(r)}`);
  });

  await check("QA-009: Bottom puts the whole code column under the Learn panel and the board", async () => {
    await choose("codePanel", "bottom");
    const r = await rects();
    expect(r.learn.right < r.board.left, "Learn/Challenge should stay on the left");
    expect(r.code.top > r.board.bottom && r.code.top > r.learn.bottom, "the code should be underneath");
    const viewportRight = await b.evaluate(`document.documentElement.clientWidth`);
    expect(Math.abs(r.code.left - r.learn.left) < 2 && viewportRight - r.code.right < 16, `full width? ${JSON.stringify(r)}`);
    const inside = await b.evaluate(`['.level-right .toolbar', '.level-right .editor', '.subpanel-vars', '.subpanel-console'].every((s) => document.querySelector('.level-right').contains(document.querySelector(s)))`);
    expect(inside, "Run/Stop, editor, Variables and Console should all be in the code column");
  });

  await check("QA-009: Left gives code | board | Learn, with Scratch Python moving with Learn", async () => {
    await choose("codePanel", "left");
    const r = await rects();
    expect(r.code.right < r.board.left && r.board.right < r.learn.left, JSON.stringify(r));
    expect(r.scratch.left >= r.learn.left && r.scratch.right <= r.learn.right, "Scratch Python should sit in the Learn panel");
  });

  await check("QA-009: switching layouts keeps the code, its undo history and the playback position", async () => {
    await openLevel("ch01-l02", { fresh: true });
    await setCode("pawn.move()");
    await sleep(700); // CodeMirror merges edits made within 500 ms into one undo step
    await b.send("Input.insertText", { text: "\npawn.move()" });
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome-host .outcome')`, 20_000, "run finished");
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[0].click()`);
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[3].click()`);
    const before = await b.evaluate(`({ label: document.querySelector('.step-label').textContent, code: document.querySelector('.level-right .cm-content').innerText })`);
    await choose("codePanel", "bottom");
    await choose("codePanel", "right");
    const after = await b.evaluate(`({ label: document.querySelector('.step-label').textContent, code: document.querySelector('.level-right .cm-content').innerText })`);
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("z", { code: "KeyZ", modifiers: 2 }); // Ctrl+Z undoes the last typed line
    const undone = await b.evaluate(`document.querySelector('.level-right .cm-content').innerText.trim() === 'pawn.move()'`);
    expect(before.label === after.label && before.code === after.code, `step ${before.label} → ${after.label}; code kept: ${before.code === after.code}`);
    expect(undone, "undo history was lost");
    return after.label;
  });

  await check("QA-009: the choice carries over to the next level and survives a reload", async () => {
    await choose("codePanel", "left");
    await openLevel("ch01-l03");
    const next = await rects();
    await openLevel("ch01-l03", { fresh: true });
    const reloaded = await rects();
    expect(next.code.right < next.board.left && reloaded.code.right < reloaded.board.left, JSON.stringify({ next, reloaded }));
  });

  await check("QA-009: narrow windows keep today's layout (code underneath)", async () => {
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 860, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    const r = await rects();
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
    await choose("codePanel", "right");
    expect(r.learn.right < r.board.left && r.code.top > r.board.bottom, JSON.stringify(r));
  });

  // -- QA-010: the Learn panel in steps -------------------------------------------------------
  const pager = () =>
    b.evaluate(`(() => {
      const steps = [...document.querySelectorAll('.lesson-step')];
      const [back, count, next] = document.querySelector('.lesson-pager').children;
      return {
        visible: steps.findIndex((s) => !s.hidden) + 1,
        total: steps.length,
        count: count.hidden ? '' : count.textContent,
        back: back.hidden ? 'hidden' : back.disabled ? 'disabled' : 'enabled',
        next: next.textContent,
        pagerShown: !document.querySelector('.lesson-pager').hidden,
        challenge: document.querySelectorAll('.tab')[1].classList.contains('active'),
      };
    })()`);
  const pagerNext = () => b.evaluate(`document.querySelector('.lesson-pager .btn-primary').click()`);
  const pagerBack = () => b.evaluate(`document.querySelector('.lesson-pager .btn').click()`);

  for (const panel of ["right", "bottom", "left"]) {
    await check(`QA-010: level 1's lesson pages through its steps (code panel: ${panel})`, async () => {
      await choose("codePanel", panel);
      await openLevel("ch01-l01", { fresh: true });
      const first = await pager();
      await pagerNext();
      const second = await pager();
      await pagerBack();
      const back = await pager();
      await pagerNext();
      await pagerNext(); // "Start the challenge →" on the last step
      const done = await pager();
      expect(first.visible === 1 && first.count === "Step 1 of 2" && first.back === "disabled" && first.next === "Next →", JSON.stringify(first));
      expect(second.visible === 2 && second.next === "Start the challenge →", JSON.stringify(second));
      expect(back.visible === 1, JSON.stringify(back));
      expect(done.challenge && !done.pagerShown, JSON.stringify(done));
      return `${first.count} → ${second.count}`;
    });
  }
  await choose("codePanel", "right");

  await check("QA-010: a snippet's code, board and output survive paging, and the Challenge tab keeps the step", async () => {
    await openLevel("ch01-l04", { fresh: true });
    await b.evaluate(`document.querySelector('.snippet .btn').click()`);
    await b.waitFor(`document.querySelector('.snippet-status').textContent.includes('Finished')`, 20_000, "snippet ran");
    await pagerNext();
    await pagerBack();
    const kept = await b.evaluate(`({
      output: document.querySelector('.snippet-output').textContent,
      board: !!document.querySelector('.lesson-step:not([hidden]) .snippet-board svg'),
      status: document.querySelector('.snippet-status').textContent,
    })`);
    await pagerNext();
    await b.evaluate(`document.querySelectorAll('.tab')[1].click()`);
    await b.evaluate(`document.querySelectorAll('.tab')[0].click()`);
    const afterTabs = await pager();
    expect(kept.output.includes("Hello, board!") && kept.board && kept.status.includes("Finished"), JSON.stringify(kept));
    expect(afterTabs.visible === 2 && afterTabs.pagerShown, JSON.stringify(afterTabs));
  });

  await check("QA-010: a one-snippet lesson shows no step count, just the way to the challenge", async () => {
    await openLevel("ch01-l05", { fresh: true });
    const state = await pager();
    expect(state.total === 1 && state.count === "" && state.back === "hidden" && state.next === "Start the challenge →", JSON.stringify(state));
  });

  // -- QA-012: bottom layout -----------------------------------------------------------------------
  const boardBox = () =>
    b.evaluate(`(() => { const r = document.querySelector('.level-middle .board').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), centre: Math.round(r.left + r.width / 2) }; })()`);
  const where = (selector) =>
    b.evaluate(`document.querySelector('.level-right').contains(document.querySelector('${selector}')) ? 'code' : 'board'`);

  await check("QA-012: with the code at the bottom, playback and outcome sit beside the editor; the board is centred", async () => {
    await choose("codePanel", "bottom");
    await openLevel("ch01-l03", { fresh: true });
    await setCode("pawn.move()\npawn.turn_right()\npawn.move()");
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome-host .outcome')`, 20_000, "outcome");
    const placed = { playback: await where(".playback"), outcome: await where(".outcome-host") };
    const middleOnly = await b.evaluate(`document.querySelector('.level-middle').children.length === 1`);
    const box = await boardBox();
    const centre = Math.round((await b.evaluate(`document.documentElement.clientWidth`)) / 2);
    expect(placed.playback === "code" && placed.outcome === "code" && middleOnly, JSON.stringify({ placed, middleOnly }));
    expect(Math.abs(box.centre - centre) <= 3, `board centre ${box.centre}, screen centre ${centre}`);
    return `board ${box.width}×${box.height}, centre ${box.centre}`;
  });

  await check("QA-012: switching layouts mid-run brings the playback position and outcome along", async () => {
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[1].click()`); // one step back from the end
    const before = await b.evaluate(`document.querySelector('.step-label').textContent`);
    await choose("codePanel", "right");
    const right = { playback: await where(".playback"), label: await b.evaluate(`document.querySelector('.step-label').textContent`) };
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[4].click()`);
    await choose("codePanel", "bottom");
    const outcome = await b.evaluate(`!!document.querySelector('.level-right .outcome-host .outcome')`);
    await choose("codePanel", "right");
    expect(right.playback === "board" && right.label === before, JSON.stringify({ before, right }));
    expect(outcome, "the outcome card should come along to the bottom layout");
  });

  // -- QA-013 (reworks QA-011): collapsing the Learn panel moves nothing else --------------------------
  const collapse = async () => {
    await b.evaluate(`document.querySelector('.panel-toggle').click()`);
    await sleep(400); // the panel's width animates
  };
  const expand = async () => {
    await b.evaluate(`document.querySelector('.expand-strip').click()`);
    await sleep(400);
  };
  const collapsedState = () =>
    b.evaluate(`({
      collapsed: document.querySelector('.level').classList.contains('learn-collapsed'),
      strip: getComputedStyle(document.querySelector('.expand-strip')).display !== 'none',
      tabsHidden: getComputedStyle(document.querySelector('.level-left .tabs')).display === 'none',
    })`);

  for (const panel of ["right", "bottom", "left"]) {
    await check(`QA-013: collapsing hides the lesson; the board and code don't move or resize (code panel: ${panel})`, async () => {
      await choose("codePanel", panel);
      await openLevel("ch01-l03", { fresh: true });
      await sleep(300);
      const before = { board: await boardBox(), code: (await rects()).code };
      await collapse();
      const state = await collapsedState();
      const after = { board: await boardBox(), code: (await rects()).code };
      const r = await rects();
      await expand();
      const centre = Math.round((await b.evaluate(`document.documentElement.clientWidth`)) / 2);
      expect(state.collapsed && state.strip && state.tabsHidden, JSON.stringify(state));
      expect(JSON.stringify(before) === JSON.stringify(after), `moved: ${JSON.stringify({ before, after })}`);
      // Centred on the screen at the bottom; beside a (wider, QA-014) code panel, centred in its column.
      const column = await b.evaluate(`(() => { const r = document.querySelector('.level-middle').getBoundingClientRect(); return Math.round(r.left + r.width / 2); })()`);
      const target = panel === "bottom" ? centre : column;
      expect(Math.abs(before.board.centre - target) <= 3, `board centre ${before.board.centre}, expected ${target}`);
      if (panel !== "bottom") {
        // (measured after expand(), so the Learn panel is back to its full width)
        const ratio = (r.code.right - r.code.left) / (await b.evaluate(`document.querySelector('.level-left').getBoundingClientRect().width`));
        expect(Math.abs(ratio - 1.25) < 0.03, `QA-014: code panel should be about 25% wider than the Learn column (ratio ${ratio.toFixed(2)})`);
      }
      const stripSide = panel === "left" ? r.learn.left > r.board.right : r.learn.right < r.board.left;
      expect(stripSide && r.learn.right - r.learn.left < 60, `strip at the wrong side or too wide: ${JSON.stringify(r.learn)}`);
      return `board ${before.board.width}×${before.board.height} at centre ${before.board.centre}, unchanged`;
    });
  }
  await choose("codePanel", "right");

  await check("QA-011: collapsed survives a layout change; the next level opens expanded", async () => {
    await openLevel("ch01-l02", { fresh: true });
    await collapse();
    await choose("codePanel", "bottom");
    const afterLayout = await collapsedState();
    await choose("codePanel", "right");
    await openLevel("ch01-l03");
    const nextLevel = await collapsedState();
    expect(afterLayout.collapsed && !nextLevel.collapsed, JSON.stringify({ afterLayout, nextLevel }));
  });

  await check("QA-011: collapse and expand keep the lesson step, snippet results and Scratch Python", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await b.evaluate(`document.querySelector('.repl-drawer').open = true`);
    await b.evaluate(`document.querySelector('.repl-editor .cm-content').focus()`);
    await b.send("Input.insertText", { text: "6 * 7" });
    await b.key("Enter");
    await sleep(300);
    await pagerNext();
    await b.evaluate(`document.querySelector('.lesson-step:not([hidden]) .snippet .btn').click()`);
    await b.waitFor(`document.querySelector('.lesson-step:not([hidden]) .snippet-status').textContent.includes('Finished')`, 20_000, "snippet ran");
    await collapse();
    await expand();
    const kept = await b.evaluate(`({
      step: document.querySelector('.lesson-pager .muted').textContent,
      snippet: document.querySelector('.lesson-step:not([hidden]) .snippet-status').textContent,
      repl: document.querySelector('.repl-log').innerText.includes('42'),
    })`);
    expect(kept.step === "Step 2 of 2" && kept.snippet.includes("Finished") && kept.repl, JSON.stringify(kept));
  });

  await check("QA-013: the panel's collapse animates, and is instant with reduced animations", async () => {
    const normal = await b.evaluate(`getComputedStyle(document.querySelector('.level-left')).transitionProperty`);
    await choose("motion", "reduced");
    const reduced = await b.evaluate(`getComputedStyle(document.querySelector('.level-left')).transitionProperty`);
    await choose("motion", "system");
    expect(normal.includes("width") && reduced === "none", `normal: ${normal} · reduced: ${reduced}`);
  });

  // -- QA-015: wrap long lines ------------------------------------------------------------
  // A long comment line then a short one; only layout facts come back, never the code.
  const longLines = `# ${"wrap ".repeat(60)}\n# two`;
  // CodeMirror lines the gutter up with the text in its next layout pass (an
  // animation frame after a change), so measure after two frames.
  const wrapState = (scope = ".level-right") =>
    b.evaluate(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))).then(() => {
      const editor = document.querySelector('${scope} .cm-editor');
      const scroller = editor.querySelector('.cm-scroller');
      const lines = [...editor.querySelectorAll('.cm-line')];
      const number2 = [...editor.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find((e) => e.textContent === '2');
      return {
        wrapping: editor.querySelector('.cm-content').classList.contains('cm-lineWrapping'),
        overflows: scroller.scrollWidth > scroller.clientWidth + 1,
        rows: Math.round(lines[0].getBoundingClientRect().height / parseFloat(getComputedStyle(lines[0]).lineHeight)),
        numberAligned: number2 ? Math.abs(number2.getBoundingClientRect().top - lines[1].getBoundingClientRect().top) < 2 : null,
        button: document.querySelector('.level-right .btn-toggle')?.getAttribute('aria-pressed'),
        menu: document.querySelector('input[name="setting-wrapLines"]:checked')?.value,
      };
    })`);

  await check("QA-015: long lines wrap by default; the Wrap button and Settings both say On", async () => {
    await b.evaluate(`localStorage.clear()`);
    await openLevel("ch01-l01", { fresh: true });
    await setCode(longLines);
    const s = await wrapState();
    expect(s.wrapping && !s.overflows && s.rows > 1 && s.numberAligned && s.button === "true" && s.menu === "true", JSON.stringify(s));
    return `first line on ${s.rows} rows, line 2's number beside line 2`;
  });

  await check("QA-015: a wrapped line's extra rows start past its indentation, so they never look dedented", async () => {
    await setCode(`    # ${"wrap ".repeat(60)}`);
    const r = await b.evaluate(`(() => {
      const line = document.querySelector('.level-right .cm-line');
      const range = document.createRange();
      range.selectNodeContents(line);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      const top = Math.min(...rects.map((rect) => rect.top));
      const lineLeft = line.getBoundingClientRect().left;
      return {
        firstRow: Math.round(Math.min(...rects.filter((rect) => rect.top < top + 2).map((rect) => rect.left)) - lineLeft),
        text: Math.round(line.querySelector('span').getBoundingClientRect().left - lineLeft),
        laterRows: Math.round(Math.min(...rects.filter((rect) => rect.top >= top + 2).map((rect) => rect.left)) - lineLeft),
      };
    })()`);
    expect(r.firstRow === 6 && r.laterRows > r.text + 8, JSON.stringify(r));
    return `first row at ${r.firstRow}px, text at ${r.text}px, wrapped rows at ${r.laterRows}px`;
  });

  await check("QA-015: the Wrap button and the Settings menu switch the same setting, straight away", async () => {
    await setCode(longLines);
    await b.evaluate(`document.querySelector('.level-right .btn-toggle').click()`);
    const off = await wrapState();
    const lessonOff = await wrapState(".level-left");
    await choose("wrapLines", "true");
    const on = await wrapState();
    const lessonOn = await wrapState(".level-left");
    expect(!off.wrapping && off.overflows && off.rows === 1 && off.button === "false" && off.menu === "false", `off: ${JSON.stringify(off)}`);
    expect(on.wrapping && !on.overflows && on.rows > 1 && on.numberAligned && on.button === "true", `on: ${JSON.stringify(on)}`);
    expect(!lessonOff.wrapping && lessonOn.wrapping, "the lesson's example editor should follow the setting too");
  });

  await check("QA-015: the choice carries over to the next level and survives a reload", async () => {
    await choose("wrapLines", "false");
    await openLevel("ch01-l02");
    const nextLevel = await wrapState();
    await openLevel("ch01-l03", { fresh: true });
    const afterReload = await wrapState();
    await choose("wrapLines", "true");
    const off = (s) => !s.wrapping && s.button === "false" && s.menu === "false";
    expect(off(nextLevel) && off(afterReload), JSON.stringify({ nextLevel, afterReload }));
  });

  // -- QA-005: playback buttons -----------------------------------------------------------
  const buttons = () =>
    b.evaluate(`[...document.querySelectorAll('${BUTTONS}')].map((e) => ({ title: e.title, disabled: e.disabled, icon: !!e.querySelector('svg'), text: e.textContent.trim() }))`);
  const outcome = () => b.waitFor(`document.querySelector('.outcome-host .outcome')?.innerText.replace(/\\s+/g, ' ')`, 20_000, "outcome");
  const stepLabel = () => b.evaluate(`document.querySelector('.step-label').textContent`);

  await check("QA-005: five icon buttons in order, with the right hover text", async () => {
    await openLevel("ch01-l01", { fresh: true });
    const list = await buttons();
    const titles = list.map((button) => button.title);
    expect(
      JSON.stringify(titles) === JSON.stringify(["Back to the start", "Step back", "Play", "Step forward", "Jump to the outcome"]),
      titles.join(" | "),
    );
    expect(list.every((button) => button.icon && button.text === ""), "buttons should show SVG icons, not text glyphs");
    return titles.join(" | ");
  });

  await check("QA-005: on a fresh level, Play runs the code; the left arrows wait for a run", async () => {
    const before = await buttons();
    expect(before[0].disabled && before[1].disabled && !before[2].disabled && !before[3].disabled && !before[4].disabled, JSON.stringify(before));
    await setCode("pawn.move()");
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[2].click()`);
    const card = await outcome();
    expect(card.startsWith("Not there yet"), card);
  });

  await check("QA-005: single right runs the code and shows step 1", async () => {
    await openLevel("ch01-l02", { fresh: true });
    await setCode("pawn.move()\npawn.move()");
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[3].click()`);
    const label = await b.waitFor(`document.querySelector('.step-label').textContent`, 10_000, "step label");
    const highlighted = await b.evaluate(`!!document.querySelector('.level-right .cm-step-line')`);
    expect(label.startsWith("Step 1 of 2") && highlighted, `${label} / highlighted: ${highlighted}`);
    return label;
  });

  await check("QA-005: double right runs the code and lands on the error, with its line marked", async () => {
    await openLevel("ch01-l03", { fresh: true });
    await setCode("pawn.move()\npawn.turn_right()\npawn.move()");
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[4].click()`);
    const card = await outcome();
    const marked = await b.evaluate(`!!document.querySelector('.level-right .cm-error-line')`);
    const after = await buttons();
    expect(card.startsWith("Python stopped") && marked, `${card.slice(0, 80)} / marked: ${marked}`);
    expect(after[4].title === "Jump to the error" && after[4].disabled && !after[0].disabled, JSON.stringify(after.map((x) => [x.title, x.disabled])));
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[0].click()`);
    const label = await stepLabel();
    expect(label.startsWith("Step 0 of"), `double left: ${label}`);
    return card.slice(0, 80);
  });

  await check("QA-005: after an edit, the old recording is dropped and Play runs the new code", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await setCode("pawn.move()");
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`); // the Run button still works
    const first = await outcome();
    await setCode("pawn.move(9)");
    const stale = await b.evaluate(`({
      note: !!document.querySelector('.outcome.stale .stale-note'),
      leftDisabled: document.querySelectorAll('${BUTTONS}')[0].disabled && document.querySelectorAll('${BUTTONS}')[1].disabled,
      label: document.querySelector('.step-label').textContent,
    })`);
    expect(stale.note && stale.leftDisabled && stale.label.includes("Code changed"), JSON.stringify(stale));
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[2].click()`);
    await b.waitFor(`!document.querySelector('.outcome.stale')`, 10_000, "fresh run");
    const second = await outcome();
    expect(first.startsWith("Not there yet") && second.includes("edge of the board"), `${first.slice(0, 40)} → ${second.slice(0, 60)}`);
  });

  await check("QA-005: Ctrl+Enter still runs", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await setCode("pawn.move()");
    await b.key("Enter", { modifiers: 2 });
    const card = await outcome();
    expect(card.startsWith("Not there yet"), card);
  });

  // -- QA-003: autocomplete for calls you've typed ---------------------------------------------
  const MAIN = ".level-right";
  const type = async (text) => {
    await b.send("Input.insertText", { text });
    await sleep(350); // the list opens shortly after typing
  };
  const suggestions = (scope = MAIN) =>
    b.evaluate(
      `[...document.querySelectorAll('${scope} .cm-tooltip-autocomplete li')].map((li) => li.querySelector('.cm-completionLabel')?.textContent ?? li.textContent)`,
    );
  const lastLine = (scope = MAIN) => b.evaluate(`[...document.querySelectorAll('${scope} .cm-line')].at(-1)?.textContent ?? ''`);
  const focusMain = () => b.evaluate(`document.querySelector('${MAIN} .cm-content').focus()`);

  await check("QA-003: a fresh level offers nothing (the standard Python suggestions are gone)", async () => {
    await openLevel("ch01-l03", { fresh: true });
    await focusMain();
    await type("pawn.");
    const afterDot = await suggestions();
    await type("\npr");
    const afterWord = await suggestions();
    expect(afterDot.length === 0 && afterWord.length === 0, JSON.stringify({ afterDot, afterWord }));
  });

  await check("QA-003: typed methods are offered after `pawn.`, and narrow as you type", async () => {
    await openLevel("ch01-l03", { fresh: true });
    await focusMain();
    await type("pawn.move()\npawn.turn_left()\npawn.");
    const both = await suggestions();
    await type("t");
    const narrowed = await suggestions();
    const hint = await b.evaluate(
      `getComputedStyle(document.querySelector('${MAIN} .cm-tooltip-autocomplete li[aria-selected] .cm-tab-hint')).display`,
    );
    expect(JSON.stringify(both) === JSON.stringify(["move()Tab", "turn_left()"]) || JSON.stringify(both) === JSON.stringify(["move()", "turn_left()"]), JSON.stringify(both));
    expect(narrowed.length === 1 && narrowed[0].startsWith("turn_left()"), JSON.stringify(narrowed));
    expect(hint !== "none", "the Tab label isn't shown on the highlighted row");
    return `${JSON.stringify(both)} → ${JSON.stringify(narrowed)}`;
  });

  await check("QA-003/033: Tab accepts with the cursor after the (); Enter always makes a new line", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await focusMain();
    await type("pawn.move()\npawn.m");
    await b.key("Tab");
    await type("2"); // lands after the closing parenthesis
    const accepted = await lastLine();
    await b.key("End", { keyCode: 35 });
    await type("\npawn.");
    const listOpen = (await suggestions()).length > 0;
    await b.key("Enter");
    await sleep(100);
    const afterEnter = await b.evaluate(`[...document.querySelectorAll('${MAIN} .cm-line')].map((l) => l.textContent).slice(-2)`);
    expect(accepted === "pawn.move()2", `after Tab + typing: ${accepted}`);
    // Enter kept "pawn." as typed (nothing accepted) and started a new, blank line
    // (which may carry Python's continuation indent).
    expect(listOpen && afterEnter[0] === "pawn." && afterEnter[1].trim() === "", `list open: ${listOpen}, last lines: ${JSON.stringify(afterEnter)}`);
  });

  await check("QA-003: Tab still indents when no list is open", async () => {
    const before = (await lastLine()).length;
    await b.key("Tab");
    const after = (await lastLine()).length;
    expect(after === before + 4, `indent went from ${before} to ${after} spaces`);
  });

  await check("QA-003: a misspelled call is never offered", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await focusMain();
    await type("pawn.mvoe()\nprnit('x')\npawn.");
    const method = await suggestions();
    await type("\npr");
    const plain = await suggestions();
    expect(method.length === 0 && plain.length === 0, JSON.stringify({ method, plain }));
  });

  await check("QA-003: plain calls — `p` offers print(), `pa` closes the list; nothing in comments or strings", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await focusMain();
    await type("print('hi')\np");
    const p = await suggestions();
    await type("a");
    const pa = await suggestions();
    await type("\n# p");
    const inComment = await suggestions();
    await type("\nprint('p");
    const inString = await suggestions();
    expect(p.length === 1 && p[0].startsWith("print()"), `p: ${JSON.stringify(p)}`);
    expect(pa.length === 0 && inComment.length === 0 && inString.length === 0, JSON.stringify({ pa, inComment, inString }));
  });

  await check("QA-003: lesson snippets never show suggestions", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await b.evaluate(`document.querySelector('.snippet .cm-content').focus()`);
    await b.key("End", { keyCode: 35, modifiers: 2 });
    await type("\npawn.");
    const offered = await suggestions(".snippet");
    expect(offered.length === 0, JSON.stringify(offered));
  });

  await check("QA-003: scratch REPL offers only calls made in the session, and Reset clears them", async () => {
    await b.evaluate(`document.querySelector('.repl-drawer').open = true`);
    await b.evaluate(`document.querySelector('.repl-editor .cm-content').focus()`);
    await type("p");
    const before = await suggestions(".repl");
    await b.key("Escape"); // closes the list if one opened (it shouldn't have)
    await b.evaluate(`document.querySelector('.settings-dialog').open && document.querySelector('.settings-dialog').close()`);
    await b.evaluate(`document.querySelector('.repl-editor .cm-content').focus()`);
    await b.key("End", { keyCode: 35 });
    await type("rint(1)");
    await b.key("Enter");
    await sleep(300);
    await type("p");
    const after = await suggestions(".repl");
    await b.key("Escape");
    await b.evaluate(`[...document.querySelectorAll('.repl-actions button')][0].click()`);
    await sleep(300);
    await b.evaluate(`document.querySelector('.repl-editor .cm-content').focus()`);
    await type("p");
    const reset = await suggestions(".repl");
    const log = await b.evaluate(`document.querySelector('.repl-log').innerText`);
    expect(before.length === 0 && after.length === 1 && after[0].startsWith("print()") && reset.length === 0, JSON.stringify({ before, after, reset, log }));
  });

  // -- M3.7: the start menu, Lessons and the Piece setting (last, because each fresh page load starts Python and a
  // renderer that has loaded it many times in a row has died; see QA.md)
  await check("M3.7: the start menu has four entries; Enter on Free Play opens its hub (M4.4) and Enter on Lessons opens Lessons", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.title-scene .ts-menu')`, 30_000, "start menu");
    const labels = await b.evaluate(`[...document.querySelectorAll('.ts-item')].map((e) => e.textContent.replace('▶', '').trim())`);
    const soon = await b.evaluate(`document.querySelectorAll('.ts-item.soon').length`);
    await b.key("ArrowDown");
    await b.key("Enter");
    await b.waitFor(`location.hash === '#/free' && document.querySelector('.free-play h1')`, 5000, "Free Play");
    await b.send("Page.navigate", { url: `${base}#/` });
    await b.waitFor(`document.querySelector('.title-scene .ts-menu')`, 30_000, "start menu again");
    await b.key("Enter");
    await b.waitFor(`location.hash === '#/lessons'`, 5000, "Lessons");
    expect(labels.length === 4 && labels[1] === "Free Play" && soon === 0, JSON.stringify({ labels, soon }));
    return `${labels.length} entries, none coming soon; Free Play and Lessons open`;
  });

  await check("M3.7: on a fresh start Lessons opens only Chapter 1 and selects its first level; folders opened by hand are remembered", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/lessons` });
    await b.waitFor(`document.querySelector('.lessons .folder')`, 30_000, "Lessons");
    const open = () => b.evaluate(`[...document.querySelectorAll('.folder.open')].map((e) => e.dataset.chapter)`);
    const first = await open();
    const selected = await b.evaluate(`document.querySelector('.lrow.selected')?.dataset.levelId`);
    await b.evaluate(`document.querySelector('.folder[data-chapter="2"] .folder-head').click()`);
    await b.send("Page.navigate", { url: `${base}#/lessons` });
    await b.waitFor(`document.querySelector('.lessons .folder')`, 30_000, "Lessons again");
    const second = await open();
    expect(first.join() === "1" && selected === "ch01-l01" && second.join() === "1,2", JSON.stringify({ first, selected, second }));
    return `opened ${first} then ${second}`;
  });

  await check("M3.7: Settings → Piece offers the knight, locked until the pawn tier is cleared", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/lessons` });
    await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, "settings button");
    await b.evaluate(`document.querySelector('.topbar .settings-button').click()`);
    const piece = await b.evaluate(`(() => { const knight = document.querySelector('input[name="setting-piece"][value="knight"]'); return { pawn: !document.querySelector('input[name="setting-piece"][value="pawn"]').disabled, knightLocked: knight.disabled }; })()`);
    await b.evaluate(`document.querySelector('.settings-dialog').close()`);
    expect(piece.pawn && piece.knightLocked, JSON.stringify(piece));
    return "pawn pickable, knight locked";
  });

  await check("M3.7 (QA): changing Settings → Piece changes the piece on the start menu straight away", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.title-scene .ts-hero')`, 30_000, "start menu");
    // the pawn tier cleared: Chapter 6's five core levels solved
    const solved = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ch06-l0${n}`, { stars: 3, hints: 0, failedRuns: 0, helped: false, solutionSeen: false, code: null }]));
    await b.evaluate(`localStorage.setItem("rank-and-file:progress", ${JSON.stringify(JSON.stringify(solved))}); true`);
    await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.title-scene .ts-hero')`, 30_000, "start menu again");
    const art = () => b.evaluate(`document.querySelector('.ts-hero').innerHTML.length + ' ' + document.querySelector('.ts-hero').getAttribute('aria-label')`);
    const before = await art();
    await b.evaluate(`document.querySelector('.topbar .settings-button').click()`);
    await b.evaluate(`document.querySelector('input[name="setting-piece"][value="knight"]').click()`);
    const after = await art();
    await b.evaluate(`document.querySelector('input[name="setting-piece"][value="pawn"]').click(); document.querySelector('.settings-dialog').close()`);
    expect(before.includes("pawn") && after.includes("knight") && before !== after, JSON.stringify({ before, after }));
    return `${before} → ${after}`;
  });

  // -- M3.7 step 4: keyboard, focus and reduced motion ----------------------------------------------
  await check("M3.7 step 4: Enter on the top bar's Settings button isn't taken by the start menu; the focus ring shows", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.title-scene .ts-menu')`, 30_000, "start menu");
    await b.evaluate(`document.querySelector('.topbar .settings-button').focus()`);
    await b.key("Enter");
    const state = await b.evaluate(`({ hash: location.hash })`); // before the fix, this Enter opened Lessons
    // the ring: a keyboard user's focus is drawn in the accent colour (computed on the brand link, the first Tab stop)
    await b.evaluate(`document.querySelector('.brand').focus()`);
    await b.key("Tab");
    const ring = await b.evaluate(`(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: s.outlineWidth }; })()`);
    expect(state.hash === "#/" && ring.style === "solid" && ring.width === "2px", JSON.stringify({ state, ring }));
    return `hash stays ${state.hash}; ring ${ring.style} ${ring.width}`;
  });

  await check("M3.7 step 4: Lessons: closed folders' rows aren't tab stops, and the arrow keys move through the rows and folders", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/lessons` });
    await b.waitFor(`document.querySelector('.lessons .folder')`, 30_000, "Lessons");
    const closedInert = await b.evaluate(`[...document.querySelectorAll('.folder:not(.open) .folder-inner')].every((e) => e.inert) && !document.querySelector('.folder.open .folder-inner').inert`);
    await b.evaluate(`document.querySelector('.folder[data-chapter="1"] .folder-head').focus()`);
    await b.key("ArrowDown");
    const onRow = await b.evaluate(`document.activeElement.dataset.levelId`);
    await b.key("ArrowLeft");
    const backOnHead = await b.evaluate(`document.activeElement.classList.contains('folder-head')`);
    await b.key("ArrowRight");
    const current = await b.evaluate(`document.querySelector('.lrow[aria-current="true"]')?.dataset.levelId`);
    expect(closedInert && onRow === "ch01-l01" && backOnHead && current === "ch01-l01", JSON.stringify({ closedInert, onRow, backOnHead, current }));
    return `first row ${onRow}, selected ${current}`;
  });

  await check("M3.7 step 4: with Animations reduced a move leaves no trail", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/level/ch01-l01` });
    await b.waitFor(`document.querySelector('.level .board .piece')`, 30_000, "level");
    await b.evaluate(`localStorage.setItem("rank-and-file:settings", JSON.stringify({ motion: "reduced" })); true`);
    await openLevel("ch01-l01", { reload: true });
    await setCode("pawn.move()\n");
    await b.evaluate(`window.__trails = 0; setInterval(() => { window.__trails = Math.max(window.__trails, document.querySelectorAll('.board .trail-hero').length); }, 20); document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the run's result"); // the run played to its end
    const trails = await b.evaluate(`window.__trails`);
    await b.evaluate(`localStorage.setItem("rank-and-file:settings", JSON.stringify({ motion: "system" })); true`);
    expect(trails === 0, `${trails} trail elements`);
    return "no trail elements";
  });

  // -- M3.7 pre-merge: the look, the chrome and the motion, end to end -----------------------------------
  const solvedChapter6 = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ch06-l0${n}`, { stars: 3, hints: 0, failedRuns: 0, helped: false, solutionSeen: false, code: null }]));
  const setStorage = (key, value) => b.evaluate(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(value))}); true`);

  await check("M3.7: the style guide shows the board, the sprites and a colour strip in both themes", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/styleguide` });
    await b.waitFor(`document.querySelectorAll('.sg-pane .board').length >= 4`, 30_000, "style guide");
    const seen = await b.evaluate(`({ panes: [...document.querySelectorAll('.sg-pane')].map((p) => p.dataset.scheme).join(), swatches: document.querySelectorAll('.sg-swatch').length, ratios: [...document.querySelectorAll('.sg-ratios')].every((e) => /^[\\d.]+ · [\\d.]+ · [\\d.]+$/.test(e.textContent)) })`);
    expect(seen.panes === "dark,light" && seen.swatches === 24 && seen.ratios, JSON.stringify(seen));
    return `${seen.panes}, ${seen.swatches} swatches`;
  });

  await check("M3.7: the promotion: refused until earned, then shown, remembered, replayable from Lessons; the knight skin follows", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/promotion/pawn` });
    await b.waitFor(`location.hash === '#/lessons'`, 10_000, "redirect to Lessons");
    await setStorage("rank-and-file:progress", solvedChapter6);
    await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}#/promotion/pawn` });
    await b.waitFor(`document.querySelector('.promotion .pr-to')`, 30_000, "the ceremony");
    await b.evaluate(`[...document.querySelectorAll('.pr-actions button')].find((e) => e.textContent.startsWith('Wear the knight')).click()`);
    const worn = await b.evaluate(`JSON.parse(localStorage.getItem('rank-and-file:settings')).piece`);
    await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}#/lessons/6` });
    await b.waitFor(`document.querySelector('.folder[data-chapter="6"]')`, 30_000, "Lessons");
    const lessons = await b.evaluate(`({ replay: !!document.querySelector('.promo-link'), crown: !!document.querySelector('.folder[data-chapter="6"] .victory'), seen: JSON.parse(localStorage.getItem('rank-and-file:seen')) })`);
    // the knight on a level's board is a different drawing from the pawn
    await openLevel("ch06-l01", { reload: true });
    const knight = await b.evaluate(`document.querySelector('.level-middle .board .pawn').innerHTML.length`);
    await setStorage("rank-and-file:settings", { piece: "pawn" });
    await openLevel("ch06-l01", { reload: true });
    const pawn = await b.evaluate(`document.querySelector('.level-middle .board .pawn').innerHTML.length`);
    expect(worn === "knight" && lessons.replay && lessons.crown && lessons.seen.includes("promotion:pawn") && knight !== pawn, JSON.stringify({ worn, lessons, knight, pawn }));
    return `worn ${worn}, replay link, crown, board ${knight} vs ${pawn}`;
  });

  await check("M3.7: a solved run gets the Run complete banner above its card; an error flickers the card's frame", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await setCode(solution("ch01-l01"));
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.complete-wrap .complete-banner')`, 30_000, "the banner");
    const banner = await b.evaluate(`document.querySelector('.complete-banner').textContent`);
    await setCode("pawn.mvoe()\n");
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome-bad.glitch-frame')`, 30_000, "the error card");
    expect(banner === "Run complete", banner);
    return `${banner}; error card flickers`;
  });

  await check("M3.7 (QA-036): with Animations full a move leaves a trail, the goal breathes, a gate crossfades and the rook slides in", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/level/ch01-l01` });
    await b.waitFor(`document.querySelector('.level .board .piece')`, 30_000, "level");
    await setStorage("rank-and-file:settings", { motion: "full" });
    await openLevel("ch01-l01", { reload: true });
    const beacon = await b.evaluate(`document.querySelector('.level-middle .beacon > rect').getAnimations().length`);
    await setCode("pawn.move()\n");
    await b.evaluate(`window.__trails = 0; setInterval(() => { window.__trails = Math.max(window.__trails, document.querySelectorAll('.board .trail-hero').length); }, 20); document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the run's result");
    // the outcome card is drawn as the last step starts, and the trail follows a moment later (the board's own timers):
    // give the sampler time to see it rather than reading the instant the card appears
    await b.waitFor(`window.__trails > 0`, 3000, "a trail element").catch(() => {});
    const trails = await b.evaluate(`window.__trails`);
    // a gate's closed art lifts away over time when it opens, and a rook that takes the piece slides in rather than jumping
    await b.send("Page.navigate", { url: `${base}#/styleguide` });
    await b.waitFor(`document.querySelectorAll('.sg-pane .board').length >= 2`, 30_000, "style guide");
    await b.evaluate(`[...document.querySelectorAll('.sg-controls button')].find((e) => e.textContent === 'gates open').click()`);
    const gate = await b.evaluate(`document.querySelector('.sg-pane .board .gate .spr-closed').getAnimations().length`);
    await b.evaluate(`[...document.querySelectorAll('.sg-controls button')].find((e) => e.textContent === 'rook takes pawn').click()`);
    let slid = false;
    for (let i = 0; i < 30 && !slid; i++) {
      await sleep(60);
      slid = await b.evaluate(`[...document.querySelectorAll('.sg-pane .board > .enemy')].some((e) => e.getAnimations().length > 0)`);
    }
    await setStorage("rank-and-file:settings", { motion: "system" });
    expect(beacon > 0 && trails > 0 && gate > 0 && slid, JSON.stringify({ beacon, trails, gate, slid }));
    return `beacon ${beacon}, trail elements ${trails}, gate transitions ${gate}, rook slides`;
  });

  // -- M4.1: sound ---------------------------------------------------------------------------------------
  const gesture = async () => {
    await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 650, y: 30, button: "left", clickCount: 1 });
    await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 650, y: 30, button: "left", clickCount: 1 });
  };
  /** Count the oscillators the page creates from now on: one per note of an effect (Chrome runs with --mute-audio). */
  const countNotes = () =>
    b.evaluate(`window.__notes = 0; (() => { const make = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__notes++; return make.call(this); }; })(); 0`);
  const notes = () => b.evaluate(`window.__notes`);

  await check("M4.1: the speaker button mutes at once, says so, and remembers it after a reload", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.topbar .mute-button')`, 30_000, "mute button");
    await b.evaluate(`localStorage.clear()`);
    const label = () => b.evaluate(`document.querySelector('.mute-button').getAttribute('aria-label')`);
    const on = await label();
    await b.evaluate(`document.querySelector('.mute-button').click()`);
    const off = await label();
    const saved = await b.evaluate(`JSON.parse(localStorage.getItem('rank-and-file:settings')).muted`);
    const marked = await b.evaluate(`document.querySelector('.mute-button').classList.contains('muted')`);
    await b.send("Page.navigate", { url: `${base}?v=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.topbar .mute-button')`, 30_000, "mute button after reload");
    const after = await label();
    await b.evaluate(`document.querySelector('.mute-button').click()`);
    expect(on.startsWith("Sound is on") && off.startsWith("Sound is off") && saved === true && marked && after === off, JSON.stringify({ on, off, saved, marked, after }));
    return `${on} -> ${off}, remembered`;
  });

  await check("M4.1: Settings → Sound has a slider each for music (60%) and effects (50%), and remembers a change", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, "settings button");
    await b.evaluate(`localStorage.clear()`);
    await b.send("Page.navigate", { url: `${base}?v=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, "settings button");
    await b.evaluate(`document.querySelector('.settings-button').click()`);
    const sliders = () => b.evaluate(`[...document.querySelectorAll('.settings-dialog .slider input')].map((i) => i.value + '/' + i.getAttribute('aria-label'))`);
    const start = await sliders();
    await b.evaluate(`(() => { const i = document.querySelector('.settings-dialog .slider input'); i.value = 10; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const shown = await b.evaluate(`document.querySelector('.settings-dialog .slider-value').textContent`);
    const credit = await b.evaluate(`[...document.querySelectorAll('.settings-dialog p')].some((p) => p.textContent.includes('Music by Karl Casey @ White Bat Audio'))`);
    await b.send("Page.navigate", { url: `${base}?v=${Date.now()}#/` });
    await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, "settings button");
    await b.evaluate(`document.querySelector('.settings-button').click()`);
    const after = await sliders();
    expect(JSON.stringify(start) === JSON.stringify(["60/Music volume", "50/Effects volume"]), JSON.stringify(start));
    expect(shown === "10%" && credit && after[0] === "10/Music volume", JSON.stringify({ shown, credit, after }));
    return `${start.join(", ")}; music set to 10 and kept`;
  });

  await check("M4.1: the music is fetched only after the first click, and never with Music at 0", async () => {
    const asked = [];
    const listener = (m) => m.method === "Network.requestWillBeSent" && m.params.request.url.includes("elysium") && asked.push(m.params.request.url);
    b.listeners.push(listener);
    await b.send("Network.enable");
    const visit = async (settings) => {
      asked.length = 0;
      await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/` });
      await b.waitFor(`document.querySelector('.topbar .settings-button')`, 30_000, "settings button");
      await b.evaluate(`localStorage.setItem('rank-and-file:settings', ${JSON.stringify(JSON.stringify(settings))})`);
      await b.send("Page.navigate", { url: `${base}?v=${Date.now()}#/` });
      await b.waitFor(`document.querySelector('.ts-menu')`, 30_000, "start menu");
      await sleep(600);
      const before = asked.length;
      await gesture();
      await sleep(1500);
      return [before, asked.length];
    };
    const [beforeClick, afterClick] = await visit({});
    const [, silent] = await visit({ music: 0 });
    const [, muted] = await visit({ muted: true });
    b.listeners.splice(b.listeners.indexOf(listener), 1);
    await b.evaluate(`localStorage.removeItem('rank-and-file:settings')`); // not muted, music on, for the checks after this
    expect(beforeClick === 0 && afterClick === 1, `before the click ${beforeClick}, after ${afterClick}`);
    expect(silent === 0 && muted === 0, `music at 0: ${silent}, muted: ${muted}`);
    return `0 before the click, ${afterClick} after; none at 0% or muted`;
  });

  await check("M4.1: Lessons ticks on the arrow keys and clicks; a Settings choice confirms", async () => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}#/lessons` });
    await b.waitFor(`document.querySelector('.lrow')`, 30_000, "Lessons");
    await b.evaluate(`localStorage.clear()`);
    await countNotes();
    await gesture();
    await sleep(300);
    await b.evaluate(`document.querySelector('.lrow').focus()`);
    const start = await notes();
    await b.key("ArrowDown");
    await sleep(150);
    const arrow = (await notes()) - start;
    await b.evaluate(`document.querySelector('.settings-button').click()`);
    await sleep(300);
    const before = await notes();
    await b.evaluate(`document.querySelector('.settings-dialog input[type=radio]:not(:checked)').click()`);
    await sleep(150);
    const choice = (await notes()) - before;
    expect(arrow > 0 && choice > 0, `arrow key ${arrow} notes, Settings choice ${choice}`);
    return `arrow key ${arrow} note(s), Settings choice ${choice}`;
  });

  await check("M4.1: a played run makes sounds; stepping back and jumping to the end make none", async () => {
    await openLevel("ch01-l01", { fresh: true });
    await countNotes();
    await gesture();
    await sleep(300);
    await setCode(solution("ch01-l01"));
    const begin = await notes();
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the run's result");
    await sleep(1800); // the fanfare and stars come after the last frame
    const played = (await notes()) - begin;
    const mark = await notes();
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[1].click()`); // step back
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[0].click()`); // back to the start
    await b.evaluate(`document.querySelectorAll('${BUTTONS}')[4].click()`); // jump to the outcome
    await sleep(1500);
    const silent = (await notes()) - mark;
    expect(played > 3 && silent === 0, `played ${played} notes; stepping back and jumping made ${silent}`);
    return `${played} notes while playing, ${silent} on step back and jump`;
  });

  await check("settings are reset after the checks", async () => {
    await b.evaluate(`localStorage.clear()`);
  });

  // -- M4.4 QA2 fixes (QA-052, QA-053, QA-056, QA-057) -------------------------------------------
  const SETTINGS_KEY = "rank-and-file:settings";
  const SOLVED_CHAPTER_6 = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ch06-l0${n}`, { stars: 3, hints: 0, failedRuns: 0, helped: false, solutionSeen: false, code: null }]));
  const startFresh = async (hash) => {
    await b.send("Page.navigate", { url: `${base}?fresh=${Date.now()}${hash}` });
    await b.waitFor(`!!document.querySelector('.topbar .settings-button')`, 60_000, `the page at ${hash}`);
  };
  const reloadAt = async (hash) => {
    await b.send("Page.navigate", { url: `${base}?reload=${Date.now()}${hash}` });
    await b.waitFor(`!!document.querySelector('.topbar .settings-button')`, 60_000, `the page at ${hash}`);
  };
  /** Settings → Reset progress → Yes, through the dialog's own buttons. */
  const resetProgressViaDialog = async () => {
    await b.evaluate(`document.querySelector('.topbar .settings-button').click()`);
    await clickButton("Reset progress…", ".settings-dialog");
    await clickButton("Yes, reset", ".settings-dialog");
    await b.waitFor(`document.querySelector('.settings-dialog .reset-progress')?.textContent.includes('Progress reset.')`, 10_000, "the reset");
  };
  const SANDBOX = '.level[data-level-id="sandbox"]';
  const sandboxReady = (timeout = 90_000) =>
    b.waitFor(`document.querySelector('${SANDBOX} .board-host .board .piece') && !document.querySelector('${SANDBOX} .level-right .btn-primary').disabled`, timeout, "the Sandbox's level screen");
  const pieceRadio = (value) =>
    b.evaluate(`(() => { const r = document.querySelector('input[name="setting-piece"][value="${value}"]'); return { checked: r.checked, disabled: r.disabled }; })()`);

  const storedPiece = () => b.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}').piece ?? null`);
  /** Settings → Piece as the dialog shows it: each radio's value, own label words (without the lock note), state and note (and its text), and the hint. */
  const pieceGroup = () =>
    b.evaluate(`(() => {
      const radios = [...document.querySelectorAll('input[name="setting-piece"]')];
      const own = (r) => { const copy = r.closest('label').cloneNode(true); copy.querySelector('.lock-note')?.remove(); return copy.textContent.trim(); };
      return {
        radios: radios.map((r) => ({ value: r.value, label: own(r), checked: r.checked, disabled: r.disabled, note: !!r.closest('label').querySelector('.lock-note'), noteText: r.closest('label').querySelector('.lock-note')?.textContent.trim() ?? '' })),
        hint: radios[0].closest('fieldset').querySelector('p')?.textContent ?? '',
      };
    })()`);
  const openSettings = () => b.evaluate(`document.querySelector('.topbar .settings-button').click()`);

  await check("M5.1: Settings → Piece, with empty storage, lists Auto, Pawn, Knight · Charger and Bishop · Prelate in that order, Auto ticked, under the hint's sentence", async () => {
    await keepingSettings(async () => {
      await startFresh("#/");
      await b.evaluate(`localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)}); true`);
      await reloadAt("#/");
      await openSettings();
      const group = await pieceGroup();
      const shown = group.radios.map((r) => `${r.value}=${r.label}${r.checked ? "*" : ""}`).join(" | ");
      expect(shown === "auto=Auto* | pawn=Pawn | knight=Knight · Charger | bishop=Bishop · Prelate",`the radios, in order (* is ticked): ${shown}`);
      const hint = "How your piece looks. Auto: each level uses the piece it was made for. Or pick a skin, once you have earned its promotion, to wear it on every level.";
      expect(group.hint === hint, `the hint reads ${JSON.stringify(group.hint)}`);
    });
    return "Auto, Pawn, Knight · Charger, Bishop · Prelate; Auto ticked; the hint's sentence";
  });

  await check("M5.1: Settings → Piece: with nothing earned Auto and the pawn are open (no lock note) and the knight and bishop are locked, the knight's note naming Chapter 6 and the bishop's Chapter 8; with Chapter 6 solved the knight opens and the bishop stays locked, still naming Chapter 8", async () => {
    await keepingSettings(async () => {
      await startFresh("#/");
      await openSettings();
      const state = (group) => group.radios.map((r) => `${r.value}:${r.disabled ? "locked" : "open"}${r.note ? "+note" : ""}`).join(" ");
      const before = state(await pieceGroup());
      expect(before === "auto:open pawn:open knight:locked+note bishop:locked+note",`nothing earned: ${before}`);
      const noteOf = (group, value) => group.radios.find((r) => r.value === value)?.noteText;
      const first = await pieceGroup();
      expect(noteOf(first, "knight") === "locked until Chapter 6 is cleared" && noteOf(first, "bishop") === "locked until Chapter 8 is cleared", `the notes: knight "${noteOf(first, "knight")}", bishop "${noteOf(first, "bishop")}"`);
      await b.evaluate(`document.querySelector('.settings-dialog').close()`);
      await setStorage("rank-and-file:progress", SOLVED_CHAPTER_6);
      await reloadAt("#/");
      await openSettings();
      const after = state(await pieceGroup());
      const second = await pieceGroup();
      expect(after === "auto:open pawn:open knight:open bishop:locked+note",`Chapter 6 solved: ${after}`);
      expect(noteOf(second, "bishop") === "locked until Chapter 8 is cleared", `Chapter 6 solved, the bishop's note: "${noteOf(second, "bishop")}"`);
    });
    return "nothing earned: auto and pawn open, knight and bishop locked, noting Chapter 6 and Chapter 8; Chapter 6 solved: knight open, bishop still locked, noting Chapter 8";
  });

  await check("QA-052: Reset progress puts Settings → Piece back to Auto, and the open dialog shows it", async () => {
    await keepingSettings(async () => {
      await startFresh("#/");
      await b.evaluate(`localStorage.setItem('rank-and-file:progress', ${JSON.stringify(JSON.stringify(SOLVED_CHAPTER_6))}); localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, JSON.stringify({ ...JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}'), piece: 'knight' })); true`);
      await reloadAt("#/");
      await openSettings();
      const before = await pieceRadio("knight");
      expect(before.checked && !before.disabled, `before: the knight is ticked and open (${JSON.stringify(before)})`);
      await b.evaluate(`document.querySelector('.settings-dialog').close()`);
      await resetProgressViaDialog();
      expect(await b.evaluate(`document.querySelector('.settings-dialog').open`), "the dialog is still open");
      const auto = await pieceRadio("auto");
      const knight = await pieceRadio("knight");
      expect(auto.checked && !auto.disabled && !knight.checked, `after the reset Auto is ticked, not the knight (${JSON.stringify({ auto, knight })})`);
      expect(knight.disabled, "the knight is locked again, in the dialog that stayed open");
      expect((await storedPiece()) === "auto", `the saved setting is ${await storedPiece()}, not auto`);
    });
    return "Auto ticked, knight locked and unticked, setting saved as auto";
  });

  await check("M5.1: the promotion screen's button wears the knight, then switches back to Auto, and the saved setting follows each press", async () => {
    await keepingSettings(async () => {
      await startFresh("#/");
      await b.evaluate(`localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)}); true`);
      await setStorage("rank-and-file:progress", SOLVED_CHAPTER_6);
      await reloadAt("#/promotion/pawn");
      await b.waitFor(`document.querySelector('.promotion .pr-actions button')`, 30_000, "the ceremony");
      const label = () => b.evaluate(`document.querySelector('.promotion .pr-actions button').textContent`);
      const press = () => b.evaluate(`document.querySelector('.promotion .pr-actions button').click()`);
      const start = [await label(), await storedPiece()];
      expect(start[0] === "Wear the knight skin" && start[1] !== "knight", `at first: ${JSON.stringify(start)}`);
      await press();
      const worn = [await label(), await storedPiece()];
      expect(worn[0] === "Wearing the knight: switch back to Auto" && worn[1] === "knight", `after one press: ${JSON.stringify(worn)}`);
      await press();
      const back = [await label(), await storedPiece()];
      expect(back[0] === "Wear the knight skin" && back[1] === "auto", `after two presses: ${JSON.stringify(back)}`);
    });
    return "Wear the knight skin → knight; Wearing the knight: switch back to Auto → auto";
  });

  // The jump's sound (M5.1-4b-1): a run's notes are counted from the page's oscillators, as in the M4.1 checks above.
  // The jump is typed from the first landing ring read off the page; no route is written here.
  const jumpToFirstRing = () =>
    b.evaluate(`(() => {
      const board = document.querySelector('.board-host .board');
      const at = /Your \\w+ is on ([a-z])(\\d+)/.exec(board.getAttribute('aria-label'));
      const ring = board.querySelector('g.landings g.landing')?.dataset.square;
      return at && ring ? 'knight.jump(' + (ring.charCodeAt(0) - at[1].charCodeAt(0)) + ', ' + (Number(ring.slice(1)) - Number(at[2])) + ')' : null;
    })()`);
  /** Open a knight level with these settings, make a gesture, play one jump (or a program that moves nothing), and count the notes the run made. */
  const notesOfRun = async (settings, jumping) => {
    await setStorage(SETTINGS_KEY, settings);
    await openLevel("practice-11", { reload: true });
    await countNotes();
    await gesture();
    await sleep(300); // the audio context starts on the gesture
    const code = jumping ? await jumpToFirstRing() : "pass";
    expect(code !== null, "no landing ring to jump to");
    await setCode(code);
    const begin = await notes();
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await b.waitFor(`document.querySelector('.outcome')`, 30_000, "the run's result");
    await sleep(1500); // the landing's notes and the outcome's come after the last frame; silence can only be waited for
    return (await notes()) - begin;
  };

  await check("M5.1: a run of one jump makes more notes than a run that moves nothing; with sound muted it makes none", async () => {
    return await keepingSettings(async () => {
      await openLevel("practice-11", { fresh: true });
      const quiet = await notesOfRun({}, false);
      const jumped = await notesOfRun({}, true);
      const muted = await notesOfRun({ muted: true }, true);
      expect(jumped > quiet, `one jump made ${jumped} notes, the run that moves nothing ${quiet}`);
      expect(muted === 0, `with sound muted the jump made ${muted} notes`);
      return `${quiet} notes for no move, ${jumped} for one jump, ${muted} muted`;
    });
  });

  // -- M5.4: the second promotion (knight to bishop) and the bishop skin ---------------------------------------------
  // Chapter 8's five core levels solved (ch08-l06 is the mastery level and doesn't count), built as Chapter 6's is.
  const SOLVED_CHAPTER_8 = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ch08-l0${n}`, { stars: 3, hints: 0, failedRuns: 0, helped: false, solutionSeen: false, code: null }]));
  const PROGRESS_KEY = "rank-and-file:progress";
  const SEEN_KEY = "rank-and-file:seen";
  const KNIGHT_HEADLINE = "Promoted: knight to bishop";
  /** The ceremony's actions in order, each as tag, class, href and words (the one button has no href). */
  const ceremonyActions = () =>
    b.evaluate(`[...document.querySelectorAll('.promotion .pr-actions > *')].map((e) => ({ tag: e.tagName.toLowerCase(), primary: e.classList.contains('btn-primary'), href: e.getAttribute('href'), text: e.textContent }))`);
  /** Open the Knight ceremony with Chapter 8 solved and nothing seen, after a fresh start. */
  const openKnightCeremony = async () => {
    await startFresh("#/");
    await setStorage(PROGRESS_KEY, SOLVED_CHAPTER_8);
    await reloadAt("#/promotion/knight");
    await b.waitFor(`document.querySelector('.promotion .pr-to')`, 30_000, "the Knight ceremony");
  };
  /** The tier filter and the set headings of the Challenges page, once its list is drawn. */
  const challengesView = async () => {
    await b.waitFor(`document.querySelector('.set-head h2')`, 30_000, "the Challenges list");
    return b.evaluate(`(() => {
      const tier = [...document.querySelectorAll('.list-controls label')].find((l) => l.textContent.startsWith('Tier'))?.querySelector('select');
      return { hash: location.hash, tier: tier ? tier.selectedOptions[0].textContent : null, heads: [...document.querySelectorAll('.set-head h2')].map((e) => e.textContent) };
    })()`);
  };

  await check("M5.4: the Knight ceremony is refused until Chapter 8 is cleared, then shows its headline, teaser, card, both pieces and the three actions, and is remembered", async () => {
    await keepingSettings(async () => {
      await startFresh("#/promotion/knight");
      await b.waitFor(`location.hash === '#/lessons'`, 10_000, "the redirect to Lessons");
      await openKnightCeremony();
      const seen = await b.evaluate(`({
        headline: document.querySelector('.promotion .pr-headline').textContent,
        teaser: document.querySelector('.promotion .pr-teaser').textContent,
        learned: document.querySelectorAll('.promotion .pr-card li').length,
        from: document.querySelector('.promotion .pr-from')?.innerHTML ?? '',
        to: document.querySelector('.promotion .pr-to')?.innerHTML ?? '',
        free: !!document.querySelector('.promotion a.pr-free'),
      })`);
      expect(seen.headline === KNIGHT_HEADLINE, `headline: ${seen.headline}`);
      expect(seen.teaser.startsWith("The bishop slides along the diagonals") && seen.teaser.includes("aren't built yet"), `teaser: ${seen.teaser}`);
      expect(seen.learned === 2, `${seen.learned} chapters under "What you learned"`);
      expect(seen.from.length > 0 && seen.to.length > 0 && seen.from !== seen.to, `the two pieces: knight ${seen.from.length} chars, bishop ${seen.to.length} chars, ${seen.from === seen.to ? "identical" : "different"}`);
      expect(!seen.free, "the Knight ceremony has an a.pr-free link");
      const actions = await ceremonyActions();
      const [first, second, third] = actions;
      expect(actions.length === 3, `${actions.length} actions`);
      expect(first.tag === "a" && first.primary && first.href === "#/free/challenges" && first.text === "The Knight tier's challenges →", `first action: ${JSON.stringify(first)}`);
      expect(second.tag === "a" && !second.primary && second.href === "#/lessons" && second.text === "Back to Lessons", `second action: ${JSON.stringify(second)}`);
      expect(third.tag === "button" && third.text === "Wear the bishop skin", `third action: ${JSON.stringify(third)}`);
      const remembered = await b.evaluate(`localStorage.getItem(${JSON.stringify(SEEN_KEY)})`);
      expect(remembered !== null && JSON.parse(remembered).includes("promotion:knight"), "promotion:knight is not in the seen record");
    });
    return "redirected to Lessons while locked; earned: headline, teaser, two chapters, two different pieces, three actions in order, no Free Play link, remembered";
  });

  await check("M5.4: the Knight ceremony plays once by itself after a real solve of Chapter 8's fifth level, and not on a second solve", async () => {
    await keepingSettings(async () => {
      await startFresh("#/");
      // Animations full, so the ceremony's own jump is what is tested, not the reduced-motion link
      await setStorage(SETTINGS_KEY, { motion: "full" });
      await setStorage(PROGRESS_KEY, Object.fromEntries(Object.entries(SOLVED_CHAPTER_8).filter(([id]) => id !== "ch08-l05")));
      const solveIt = async () => {
        await openLevel("ch08-l05", { reload: true });
        await setCode(solution("ch08-l05"));
        await b.evaluate(`window.__ran = Date.now(); document.querySelector('.level-right .btn-primary').click()`);
      };
      await solveIt();
      await b.waitFor(`location.hash === '#/promotion/knight'`, 40_000, "the ceremony after the solve");
      const took = await b.evaluate(`Date.now() - window.__ran`);
      await b.waitFor(`document.querySelector('.promotion .pr-to')`, 30_000, "the ceremony");
      const remembered = await b.evaluate(`localStorage.getItem(${JSON.stringify(SEEN_KEY)})`);
      expect(remembered !== null && JSON.parse(remembered).includes("promotion:knight"), "promotion:knight is not in the seen record");
      // the second solve: the same wait plus a margin, and the page is still on the level
      await solveIt();
      await b.waitFor(`document.querySelector('.complete-wrap .complete-banner')`, 40_000, "the second solve's banner");
      await sleep(took + 3000);
      const hash = await b.evaluate(`location.hash`);
      expect(hash === "#/level/ch08-l05", `after the second solve the page is at ${hash}`);
    });
    return "the first solve went on to the ceremony by itself; the second stayed on the level";
  });

  await check("M5.4: Lessons: Chapter 8's folder replays the Knight ceremony, and with Chapter 6 solved too, Chapter 6's link still opens the Pawn one", async () => {
    await startFresh("#/");
    await setStorage(PROGRESS_KEY, SOLVED_CHAPTER_8);
    await reloadAt("#/lessons/8");
    await b.waitFor(`document.querySelector('.folder[data-chapter="8"] .promo-link')`, 30_000, "Chapter 8's replay link");
    const link = await b.evaluate(`(() => { const a = document.querySelector('.folder[data-chapter="8"] .promo-link'); return { text: a.textContent, href: a.getAttribute('href') }; })()`);
    expect(link.text === `★ ${KNIGHT_HEADLINE}: watch again`, `Chapter 8's link: ${link.text}`);
    expect(!(await b.evaluate(`!!document.querySelector('.folder[data-chapter="6"] .promo-link')`)), "Chapter 6 shows a replay link with only Chapter 8 solved");
    await b.evaluate(`document.querySelector('.folder[data-chapter="8"] .promo-link').click()`);
    await b.waitFor(`location.hash === '#/promotion/knight' && document.querySelector('.promotion .pr-to')`, 30_000, "the Knight ceremony from the link");
    expect((await b.evaluate(`document.querySelector('.promotion .pr-headline').textContent`)) === KNIGHT_HEADLINE, "the link opened another ceremony");
    await setStorage(PROGRESS_KEY, { ...SOLVED_CHAPTER_6, ...SOLVED_CHAPTER_8 });
    await reloadAt("#/lessons/6");
    await b.waitFor(`document.querySelector('.folder[data-chapter="6"] .promo-link')`, 30_000, "Chapter 6's replay link");
    await b.evaluate(`document.querySelector('.folder[data-chapter="6"] .promo-link').click()`);
    await b.waitFor(`location.hash === '#/promotion/pawn' && document.querySelector('.promotion .pr-to')`, 30_000, "the Pawn ceremony from its link");
    expect((await b.evaluate(`document.querySelector('.promotion .pr-headline').textContent`)) === "Promoted: pawn to knight", "the Pawn link opened another ceremony");
    return "Chapter 8's link opens the Knight ceremony; Chapter 6's still opens the Pawn one";
  });

  await check("M5.4: the ceremony's button wears the bishop, then switches back to Auto; with the bishop worn the hero on a knight level and a pawn level is another drawing", async () => {
    return await keepingSettings(async () => {
      await openKnightCeremony();
      await b.evaluate(`localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)}); true`);
      await reloadAt("#/promotion/knight");
      await b.waitFor(`document.querySelector('.promotion .pr-actions button')`, 30_000, "the ceremony");
      const label = () => b.evaluate(`document.querySelector('.promotion .pr-actions button').textContent`);
      const press = () => b.evaluate(`document.querySelector('.promotion .pr-actions button').click()`);
      const start = [await label(), await storedPiece()];
      expect(start[0] === "Wear the bishop skin" && start[1] !== "bishop", `at first: ${JSON.stringify(start)}`);
      await press();
      const worn = [await label(), await storedPiece()];
      expect(worn[0] === "Wearing the bishop: switch back to Auto" && worn[1] === "bishop", `after one press: ${JSON.stringify(worn)}`);
      await press();
      const back = [await label(), await storedPiece()];
      expect(back[0] === "Wear the bishop skin" && back[1] === "auto", `after two presses: ${JSON.stringify(back)}`);
      // the hero's drawing on a level's board, compared in Node and never printed
      const heroOn = async (id, piece) => {
        await setStorage(SETTINGS_KEY, { piece });
        await openLevel(id, { reload: true });
        return b.evaluate(`document.querySelector('.level-middle .board .pawn').innerHTML`);
      };
      const sizes = [];
      for (const id of ["ch07-l01", "ch01-l01"]) {
        const auto = await heroOn(id, "auto");
        const bishop = await heroOn(id, "bishop");
        expect(auto.length > 0 && bishop.length > 0 && auto !== bishop, `${id}: the hero under Auto and under the bishop is ${auto === bishop ? "the same drawing" : "missing"}`);
        sizes.push(`${id} ${auto.length} vs ${bishop.length}`);
      }
      return `Wear the bishop skin → bishop; switch back → auto; heroes differ (${sizes.join(", ")})`;
    });
  });

  await check("M5.4: the ceremony's way on opens the Challenges page on the Knight tier; the Pawn tier's link in Lessons opens it on the Pawn tier", async () => {
    await openKnightCeremony();
    await b.evaluate(`document.querySelector('.promotion .pr-actions a.btn-primary').click()`);
    await b.waitFor(`location.hash === '#/free/challenges'`, 10_000, "the Challenges page");
    const knight = await challengesView();
    expect(knight.tier === "Knight" && knight.heads.length === 1 && knight.heads[0] === "The Knight's Tour", `from the ceremony: ${JSON.stringify(knight)}`);
    await startFresh("#/lessons");
    await b.waitFor(`document.querySelector('a.tier-next')`, 30_000, "the tier links in Lessons");
    const links = await b.evaluate(`[...document.querySelectorAll('a.tier-next')].map((a) => a.textContent)`);
    const pawnLink = links.findIndex((text) => text.includes("Pawn tier's challenges"));
    expect(links.length === 2 && pawnLink >= 0, `the tier links: ${JSON.stringify(links)}`);
    await b.evaluate(`document.querySelectorAll('a.tier-next')[${pawnLink}].click()`);
    await b.waitFor(`location.hash === '#/free/challenges'`, 10_000, "the Challenges page");
    const pawn = await challengesView();
    expect(pawn.tier === "Pawn" && pawn.heads.length === 1 && pawn.heads[0] === "The Last Rank", `from Lessons: ${JSON.stringify(pawn)}`);
    return "ceremony: Knight tier and The Knight's Tour; Lessons: Pawn tier and The Last Rank";
  });

  await check("M5.4: the bishop is locked in Settings and on the Skins page until Chapter 8 is cleared, then can be worn, and Reset progress locks it and puts Auto back", async () => {
    await keepingSettings(async () => {
      await startFresh("#/free/skins");
      await b.evaluate(`localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)}); true`);
      await reloadAt("#/free/skins");
      await b.waitFor(`document.querySelector('.skin-card[data-piece="bishop"]')`, 30_000, "the Skins gallery");
      const lockedCard = await b.evaluate(`(() => { const c = document.querySelector('.skin-card[data-piece="bishop"]'); return { locked: c.classList.contains('locked'), button: !!c.querySelector('button'), how: c.querySelector('.skin-how').textContent }; })()`);
      expect(lockedCard.locked && !lockedCard.button && lockedCard.how.startsWith("Locked: "), `the bishop's card before: ${JSON.stringify(lockedCard)}`);
      await openSettings();
      expect((await pieceRadio("bishop")).disabled, "the bishop's radio is open before the promotion");
      await closeDialog();
      // earned
      await setStorage(PROGRESS_KEY, SOLVED_CHAPTER_8);
      await reloadAt("#/free/skins");
      await b.waitFor(`document.querySelector('.skin-card[data-piece="bishop"]')`, 30_000, "the Skins gallery again");
      const card = () =>
        b.evaluate(`(() => { const c = document.querySelector('.skin-card[data-piece="bishop"]'); return { locked: c.classList.contains('locked'), worn: c.classList.contains('worn'), name: c.querySelector('strong').textContent, button: c.querySelector('button')?.textContent ?? null }; })()`);
      const open = await card();
      expect(!open.locked && !open.worn && open.name === "Prelate" && open.button === "Wear it", `the bishop's card after: ${JSON.stringify(open)}`);
      await openSettings();
      const group = await pieceGroup();
      const radio = group.radios.find((r) => r.value === "bishop");
      expect(radio && !radio.disabled && !radio.note && radio.label === "Bishop · Prelate", `the radio after: ${JSON.stringify(radio)}`);
      await closeDialog();
      await b.evaluate(`document.querySelector('.skin-card[data-piece="bishop"] button').click()`);
      await b.waitFor(`document.querySelector('.skin-card[data-piece="bishop"]').classList.contains('worn')`, 10_000, "the bishop's card worn");
      expect((await storedPiece()) === "bishop", `the saved setting is ${await storedPiece()}`);
      // Reset progress: the dialog stays open and shows Auto, the bishop locked again
      await resetProgressViaDialog();
      const auto = await pieceRadio("auto");
      const bishop = await pieceRadio("bishop");
      expect(auto.checked && !bishop.checked && bishop.disabled, `after the reset: ${JSON.stringify({ auto, bishop })}`);
      expect((await storedPiece()) === "auto", `the saved setting is ${await storedPiece()}, not auto`);
      await closeDialog();
      const after = await card();
      expect(after.locked && !after.worn, `the bishop's card after the reset: ${JSON.stringify(after)}`);
    });
    return "locked before; earned: Prelate card and Bishop · Prelate radio open, worn from the card; reset: Auto ticked, bishop locked, setting auto";
  });

  await check("QA-061: Reset progress leaves the Sandbox's board and code alone, and says so", async () => {
    // the code alone: painting the board needs the editor suite's helpers; the saved scratch store (board and code) is compared whole instead
    await startFresh("#/free/sandbox");
    await sandboxReady();
    await b.evaluate(`localStorage.setItem('rank-and-file:progress', ${JSON.stringify(JSON.stringify(SOLVED_CHAPTER_6))}); true`);
    await setCode("answer = 42");
    await b.waitFor(`localStorage.getItem('rank-and-file:sandbox')?.includes('answer = 42')`, 10_000, "the code to be saved");
    expect((await editorText()) === "answer = 42", "the typed code is in the Sandbox");
    const stored = await b.evaluate(`localStorage.getItem('rank-and-file:sandbox')`);
    await b.evaluate(`document.querySelector('.topbar .settings-button').click()`);
    await clickButton("Reset progress…", ".settings-dialog");
    const question = await b.evaluate(`document.querySelector('.settings-dialog .reset-progress')?.textContent ?? ''`);
    expect(question.includes("Your own levels and the Sandbox stay."), `the confirm question names the Sandbox as staying (${question})`);
    await clickButton("Yes, reset", ".settings-dialog");
    await b.waitFor(`document.querySelector('.settings-dialog .reset-progress')?.textContent.includes('Progress reset.')`, 10_000, "the reset");
    await b.evaluate(`document.querySelector('.settings-dialog').close()`);
    const progress = await b.evaluate(`localStorage.getItem('rank-and-file:progress') ?? '{}'`);
    expect(!progress.includes("ch06-l01"), "the curriculum progress set up before the reset is gone");
    // the reset redraws the screen at once ("Opening the Sandbox…"), and the level screen is mounted again after the engine's answer: wait for it, then for its editor to hold the code
    await sandboxReady(60_000);
    await b.waitFor(`[...document.querySelectorAll('${SANDBOX} .level-right .cm-line')].map((line) => line.textContent).join('\\n') === 'answer = 42'`, 10_000, "the Sandbox's editor to show the typed code again after the reset");
    expect((await editorText()) === "answer = 42", "the Sandbox still shows the typed code after the reset");
    expect((await b.evaluate(`localStorage.getItem('rank-and-file:sandbox')`)) === stored, "the saved Sandbox (board and code) is unchanged");
    await reloadAt("#/free/sandbox");
    await sandboxReady(60_000);
    expect((await editorText()) === "answer = 42", "and it still does after a reload");
    return "reset wiped the solved levels; the Sandbox's code and saved board stayed, also after a reload; the question says it stays";
  });

  await check("QA-053: running empty or comment-only code finishes quietly on the Sandbox's level screen: no exception, no line marked, no error card", async () => {
    await startFresh("#/free/sandbox");
    await sandboxReady();
    const exceptions = (since) => b.logs.slice(since).filter((line) => line.startsWith("[exception]"));
    const runWith = async (label, type, { endsOnALine = false } = {}) => {
      await setCode(type); // Ctrl+A, then the text; an empty text needs the Backspace to clear the selection
      if (!type) await b.key("Backspace", { code: "Backspace" });
      await b.evaluate(`window.__outcomeBefore = document.querySelector('.outcome-host .outcome')`);
      const since = b.logs.length;
      await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
      await b.waitFor(`(() => { const o = document.querySelector('.outcome-host .outcome'); return !!o && o !== window.__outcomeBefore; })()`, 30_000, `${label}: the outcome card at the end of the run`);
      await sleep(400);
      expect(exceptions(since).length === 0, `${label}: no exception in the page`);
      // a finished run that had steps leaves its last step's line marked, as the level screen always does; one with none marks nothing
      if (!endsOnALine) expect((await b.evaluate(`document.querySelectorAll('.level-right .cm-step-line').length`)) === 0, `${label}: no line is marked`);
      expect(!(await b.evaluate(`!!document.querySelector('.outcome-host .error-detail')`)), `${label}: no error card`);
    };
    await runWith("empty code", "");
    await runWith("a comment only", "# nothing to run");
    await runWith("one real line", "pawn.move()", { endsOnALine: true }); // a run that has lines still works
    // the ordinary level screen, with its code emptied (read-only look: levelView.ts is not part of this fix)
    await openLevel("ch01-l01", { fresh: true });
    await b.evaluate(`document.querySelector('.level-right .cm-content').focus()`);
    await b.key("a", { code: "KeyA", modifiers: 2 });
    await b.key("Backspace", { code: "Backspace" });
    const since = b.logs.length;
    await b.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
    await sleep(2500);
    expect(exceptions(since).length === 0, `the level screen's Run with empty code threw: ${exceptions(since).join(" | ")}`);
    return "Sandbox: empty, comment-only and normal runs finish with an outcome card; the level screen's empty Run throws nothing";
  });

  await check("QA-056: an unknown #/free/… shows the hub, extra path after a page shows that page, and the address is corrected", async () => {
    await startFresh("#/");
    const titleOf = { "#/free": "Free Play · Rank & File", "#/free/sandbox": "Sandbox · Free Play · Rank & File", "#/free/sandbox/board": "Board · Sandbox · Free Play · Rank & File", "#/free/skins": "Skins · Free Play · Rank & File", "#/free/challenges": "Challenges · Free Play · Rank & File", "#/free/shared": "Shared with me · Free Play · Rank & File" };
    const cases = [
      ["#/free/nonsense", "#/free"],
      ["#/free/", "#/free"],
      ["#/free/sandbox/extra", "#/free/sandbox"],
      ["#/free/sandbox/board", "#/free/sandbox/board"],
      ["#/free/sandbox/board/extra", "#/free/sandbox"],
      ["#/free/skins/x", "#/free/skins"],
      ["#/free/challenges/x", "#/free/challenges"],
      ["#/free/shared", "#/free/shared"],
      ["#/free/shared/x", "#/free/shared"],
      ["#/free", "#/free"],
    ];
    for (const [from, to] of cases) {
      await b.evaluate(`location.hash = '#/'`);
      await b.waitFor(`document.title === 'Rank & File'`, 10_000, "the start menu");
      await b.evaluate(`location.hash = ${JSON.stringify(from)}`);
      await b.waitFor(`location.hash === ${JSON.stringify(to)} && document.title === ${JSON.stringify(titleOf[to])}`, 10_000, `${from} to land on ${to} (now ${await b.evaluate("location.hash + ' / ' + document.title")})`);
    }
    // Back still works: the bad address replaced itself, so Back leaves Free Play for where the player was
    await b.evaluate(`location.hash = '#/'`);
    await b.waitFor(`document.title === 'Rank & File'`, 10_000, "the start menu");
    await b.evaluate(`location.hash = '#/free/nonsense'`);
    await b.waitFor(`location.hash === '#/free' && document.title === ${JSON.stringify(titleOf["#/free"])}`, 10_000, "the hub");
    await b.evaluate(`history.back()`);
    await b.waitFor(`location.hash === '#/' && document.title === 'Rank & File'`, 10_000, "Back to land on the start menu");
    // other unknown routes stay as they were
    await b.evaluate(`location.hash = '#/nonsense'`);
    await sleep(300);
    expect((await b.evaluate(`location.hash`)) === "#/nonsense" && (await b.evaluate(`document.title`)) === "Rank & File", "#/nonsense is left alone");
    return "unknown and extra paths corrected, Back works, #/nonsense untouched";
  });
}
