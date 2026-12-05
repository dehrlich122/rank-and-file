// Helpers shared by the check suites.
//
// NEVER put editor contents into a check's message or return value: earlier
// checks type reference solutions, and the app saves each level's code.
// Use `openLevel(id, { fresh: true })` to start from a newly loaded page with
// no saved progress, or `{ reload: true }` for a reload that keeps it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "./cdp.mjs";
import { expect } from "./suite.mjs";

export const BUTTONS = ".playback-buttons button"; // back to start, step back, play, step forward, jump to end
const playbackButton = (index) => `document.querySelectorAll('${BUTTONS}')[${index}]`;

export function levelHelpers(browser, base, root) {
  return {
    /** A solution file's text, read from disk (never written into a check). Levels live in solutions/<folder>/. */
    solution: (id, suffix = "") => {
      const file = `${id}${suffix}.py`;
      const folder = readdirSync(join(root, "solutions")).find((name) => existsSync(join(root, "solutions", name, file)));
      if (!folder) throw new Error(`no solution file ${file}`);
      return readFileSync(join(root, "solutions", folder, file), "utf8");
    },

    /** A wrong attempt's code without its `# expect: ...` first line. */
    withoutExpectLine: (code) => code.split("\n").slice(1).join("\n"),

    async openLevel(id, { fresh = false, reload = false } = {}) {
      const query = fresh ? `?fresh=${Date.now()}` : reload ? `?reload=${Date.now()}` : "";
      const url = `${base}${query}#/level/${id}`;
      await browser.send("Page.navigate", { url });
      await browser.waitFor(
        `document.querySelector('.level[data-level-id="${id}"] .board .piece') && !document.querySelector('.level-right .btn-primary').disabled`,
        60_000,
        `level ${id} ready`,
      );
    },

    /** Replace everything in an editor (the level's main editor by default) by typing. */
    async setCode(code, selector = ".level-right .cm-content") {
      await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await browser.key("a", { code: "KeyA", modifiers: 2 }); // Ctrl+A
      await browser.send("Input.insertText", { text: code });
    },

    /** An editor's text inside `scope`, line by line. Compare it in Node; never report it. */
    editorText: (scope = ".level-right") =>
      browser.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${scope} .cm-line`)})].map((line) => line.textContent).join('\\n')`),

    ...buttonHelpers(browser),
    ...runHelpers(browser),

    /** Show the level's Challenge tab. */
    challengeTab: () => buttonHelpers(browser).clickButton("Challenge", ".tabs"),
    /** Show the level's Codex tab. */
    codexTab: () => buttonHelpers(browser).clickButton("Codex", ".tabs"),
  };
}

/** Hovering words in a CodeMirror editor, for the Codex tooltips. */
export function hoverHelpers(browser) {
  const hover = ({ x, y }) => browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  return {
    /** The centre of the first `word` in an editor's text (the editor's `.cm-content` selector), for hovering. */
    wordAt: (word, editor = ".level-right .cm-content") =>
      browser.evaluate(`(() => {
        const walker = document.createTreeWalker(document.querySelector(${JSON.stringify(editor)}), NodeFilter.SHOW_TEXT);
        for (let node; (node = walker.nextNode()); ) {
          const i = node.textContent.indexOf(${JSON.stringify(word)});
          if (i < 0) continue;
          const range = document.createRange();
          range.setStart(node, i + 1);
          range.setEnd(node, i + 2);
          const r = range.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }
        return null;
      })()`),
    hover,
    /** Move the mouse off the editor and let a tooltip close. */
    hoverAway: async () => {
      await hover({ x: 5, y: 5 });
      await sleep(400);
    },
  };
}

/**
 * The examiner's calls on the level screen and the result card, for the suites that run an examiner level. A button says
 * "call N" (with its mark above the board); the call itself is the button's tooltip, minus "Replay " in the table.
 * Both readers hand back the calls' own text, counts, booleans and measures only: never an answer (a wanted or got
 * value, which is a spoiler on a real level).
 */
export function examinerHelpers(browser) {
  const challengeCalls = () => browser.evaluate(`[...document.querySelectorAll('ol.call-list li code.call-code')].map((e) => e.textContent)`);
  return {
    /** What the board host shows of the calls: the buttons' text, tooltips and tops, the pressed one, the caption, the board's shape. */
    examinerView: () =>
      browser.evaluate(`(() => {
        const row = document.querySelector('.board-host .case-row');
        const buttons = row ? [...row.querySelectorAll('button')] : [];
        const caption = document.querySelector('.board-host p.boards-caption');
        const board = document.querySelector('.board-host .board');
        const box = board.getBoundingClientRect();
        return {
          row: row?.getAttribute('aria-label') ?? null,
          calls: buttons.map((e) => e.title),
          texts: buttons.map((e) => e.textContent),
          marks: buttons.map((e) => e.textContent.slice(-1)),
          tops: buttons.map((e) => e.getBoundingClientRect().top),
          pressed: buttons.flatMap((e, i) => (e.getAttribute('aria-pressed') === 'true' ? [i] : [])),
          thumbs: document.querySelectorAll('.board-host button.board-thumb').length,
          caption: caption?.textContent ?? null,
          top: box.top,
          shape: box.width + 'x' + box.height + '/' + board.querySelectorAll('*').length,
          cases: document.querySelectorAll('.board-host .case-row').length,
        };
      })()`),

    /** The Challenge panel's call list, in order: each call's text (in the DOM whether or not the tab is on show). */
    challengeCalls,

    /** The made-up function the suites type: the call list's function name, a catch-all signature, a body of `pass`. It solves nothing. */
    async stubFunction() {
      const name = (await challengeCalls())[0].split("(")[0].trim();
      return `def ${name}(*args, **kwargs):\n    pass`;
    },

    /** The outcome card's examiner parts and its table of calls (null when there is none): booleans, the calls' text and the buttons' words. */
    examinerCard: () =>
      browser.evaluate(`(() => {
        const table = document.querySelector('.outcome-host table.calls');
        const rows = table ? [...table.querySelectorAll('tr')] : [];
        return {
          line: !!document.querySelector('.outcome-host p.examiner-line'),
          mark: document.querySelector('.outcome-host p.examiner-line .examiner-mark')?.textContent ?? null,
          text: document.querySelector('.outcome-host .outcome').innerText.replace(/\\s+/g, ' '),
          table: table && {
            head: rows[0].children.length,
            rows: rows.slice(1).map((tr) => {
              const [call, wanted, got, mark] = [...tr.children];
              const replay = call.querySelector('button');
              return {
                call: replay.title.replace(/^Replay /, ''),
                words: replay.textContent,
                replays: replay.title.startsWith('Replay '),
                wanted: wanted.textContent.trim() !== '',
                none: got.textContent.trim() === 'None',
                same: got.textContent.trim() === wanted.textContent.trim(),
                mark: mark.textContent.trim(),
                markClass: mark.classList.contains('ok') ? 'ok' : mark.classList.contains('no') || mark.querySelector('.no') ? 'no' : '',
                picked: tr.classList.contains('picked'),
              };
            }),
          },
        };
      })()`),
  };
}

/** The settings key, for checks that change a setting and must put it back. */
export function settingsHelpers(browser) {
  const key = JSON.stringify("rank-and-file:settings");
  return {
    /**
     * Run `fn(kept)` and put the saved settings back afterwards, whatever it changed (a `?fresh=` load keeps them): the
     * saved string if there was one, no key at all if there was none. `kept` is that saved string, or null. Closes the
     * Settings dialog if `fn` left it open. Needs a loaded app page; returns what `fn` returns, and restores when it throws.
     */
    async keepingSettings(fn) {
      const kept = await browser.evaluate(`localStorage.getItem(${key})`);
      try {
        return await fn(kept);
      } finally {
        const put = kept === null ? `localStorage.removeItem(${key})` : `localStorage.setItem(${key}, ${JSON.stringify(kept)})`;
        await browser.evaluate(`document.querySelector('.settings-dialog')?.close(); ${put}; true`);
      }
    },
  };
}

/** Reading the level screen's Codex tab. */
export function codexHelpers(browser) {
  return {
    /**
     * What the Codex tab shows now, read by walking its children: the group headings in order, and per entry its name,
     * group ("" before the first heading), whether it is marked New, whether it is open, and its "Introduced in" line
     * ("" when there is none). It does not open the tab or wait: the caller shows the tab and waits for what it needs.
     */
    readCodex: () =>
      browser.evaluate(`(() => {
        const entries = [];
        const headings = [];
        for (const el of document.querySelector('.codex').children) {
          if (el.tagName === 'H3') headings.push(el.textContent);
          else if (el.classList.contains('codex-entry')) {
            entries.push({
              name: el.dataset.codex,
              group: headings.at(-1) ?? '',
              isNew: !!el.querySelector('.codex-new'),
              open: el.open,
              introduced: el.querySelector('.codex-body > p.muted')?.textContent ?? '',
            });
          }
        }
        return { headings, entries };
      })()`),
  };
}

/** Running the snippets in a lesson's Learn panel. `openLevel` is the one from `levelHelpers`. */
export function lessonHelpers(browser, openLevel) {
  return {
    /** Open a lesson and page to the step holding snippet `index` (a step ends with its snippet, so step N holds snippet N). */
    async lessonAt(id, index) {
      await openLevel(id, { fresh: true });
      for (let i = 0; i < index; i++) await browser.evaluate(`document.querySelector('.lesson-pager .btn-primary').click()`);
      await browser.waitFor(`document.querySelectorAll('.lesson .lesson-step')[${index}]?.hidden === false`, 5000, `lesson step ${index} on show`);
    },

    /**
     * Press Run on snippet `index` (its step on show) and wait for its ending status, which starts with a mark. Reads the
     * status, the summary (and the code spans in it), the called snippet's caption, the error card's sentence (null when
     * there is none) with its code spans, and how many snippets the lesson has.
     */
    async runSnippet(index) {
      const snippet = `document.querySelectorAll('.lesson .lesson-step')[${index}].querySelector('.snippet')`;
      await browser.evaluate(`${snippet}.querySelector('.btn').click()`);
      await browser.waitFor(`/^[✓✗⏱]/.test(${snippet}.querySelector('.snippet-status').textContent)`, 30_000, "the snippet's ending status");
      return browser.evaluate(`(() => {
        const s = ${snippet};
        const summary = s.querySelector('.snippet-summary');
        const card = s.querySelector('.error-detail p');
        return {
          snippets: document.querySelectorAll('.lesson .snippet').length,
          status: s.querySelector('.snippet-status').textContent,
          summary: summary.textContent,
          codes: [...summary.querySelectorAll('code')].map((e) => e.textContent),
          caption: s.querySelector('.snippet-call code')?.textContent ?? null,
          card: card ? card.innerText.replace(/\\s+/g, ' ').trim() : null,
          cardCodes: card ? card.querySelectorAll('code').length : 0,
        };
      })()`);
    },
  };
}

/** What the editor and Sandbox checks assert about the page as a whole: no console errors, no progress made. */
export function hygieneHelpers(browser) {
  /** The progress facts: the solved-level count and the lesson-level entries in the curriculum's progress. */
  const progressFacts = () =>
    browser.evaluate(`(() => { let p = {}; try { p = JSON.parse(localStorage.getItem('rank-and-file:progress') ?? '{}') ?? {}; } catch {} const e = Object.entries(p);
      return { solved: e.filter(([, v]) => v && v.stars > 0).length, lessons: e.filter(([k]) => /^ch\\d/.test(k)).length }; })()`);
  return {
    /** How many errors (exceptions, `console.error`, `log.error`) the console logged since `since`, the log's length at that point. */
    consoleErrors: (since) => browser.logs.slice(since).filter((line) => /\[exception\]|\[console\.error\]|\[log\.error\]/.test(line)).length,
    /** Fails unless there is no progress: no solved level and no lesson entry. */
    expectNoProgress: async (when) => {
      const p = await progressFacts();
      expect(p.solved === 0 && p.lessons === 0, `${when}: progress has ${p.solved} solved levels and ${p.lessons} lesson entries`);
    },
  };
}

/** The level editor's properties panel (also the Sandbox's board editor): its tabs, its fields, and the Piece field. */
export function propsHelpers(browser) {
  const openTab = (name) => browser.evaluate(`[...document.querySelectorAll('.props .tab')].find((t) => t.textContent === ${JSON.stringify(name)}).click()`);
  /** The field labelled `label`, as an expression for the page. */
  const fieldBox = (label) => `[...document.querySelectorAll('.props .field')].find((f) => f.querySelector(':scope > .field-label')?.textContent === ${JSON.stringify(label)})`;
  /** Wait for the heading over the abilities ("The <piece> can") to name the piece; `what` names the wait in a failure. */
  const waitPieceHeading = (name, what = `the heading to say the ${name.toLowerCase()}`) =>
    browser.waitFor(`document.querySelector('[data-field="api"] legend')?.textContent === 'The ${name.toLowerCase()} can'`, 30_000, what);
  return {
    openTab,
    fieldBox,
    waitPieceHeading,
    /** Choose a piece in the Level tab's Piece field, and wait for the heading over the abilities to follow it. */
    async pickPiece(name) {
      await openTab("Level");
      await browser.evaluate(`(() => { const s = ${fieldBox("Piece")}.querySelector('select'); s.selectedIndex = [...s.options].findIndex((o) => o.text === ${JSON.stringify(name)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await waitPieceHeading(name);
    },
  };
}

/** Find buttons by their label, within a CSS `scope`. */
export function buttonHelpers(browser) {
  const find = (label, scope) =>
    `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find((e) => e.textContent === ${JSON.stringify(label)})`;
  return {
    /** Click the button labelled `label`. Fails if there isn't one. */
    clickButton: (label, scope = "body") =>
      browser.evaluate(`(() => {
        const button = ${find(label, scope)};
        if (!button) throw new Error(${JSON.stringify(`no "${label}" button in ${scope}`)});
        button.click();
      })()`),
    /** Whether there's a button labelled `label`. */
    hasButton: (label, scope = "body") => browser.evaluate(`!!${find(label, scope)}`),
  };
}

/** Pressing Run and reading the outcome card. */
function runHelpers(browser) {
  /** Once a recording is playing: optionally jump to its end, then describe the outcome card. */
  async function outcome({ jump = true } = {}) {
    if (jump) await browser.evaluate(`(() => { const e = ${playbackButton(4)}; if (!e.disabled) e.click(); })()`);
    await browser.waitFor(`document.querySelector('.outcome-host .outcome')`, 30_000, "outcome card");
    return browser.evaluate(`({
      head: document.querySelector('.outcome-head strong').textContent,
      tone: document.querySelector('.outcome-host .outcome').className,
      buttons: [...document.querySelectorAll('.outcome-host .outcome-head a, .outcome-host .outcome-head button')].map((e) => e.textContent),
      note: document.querySelector('.outcome-host .case-note')?.textContent ?? null,
      text: document.querySelector('.outcome-host .outcome').innerText.replace(/\\s+/g, ' '),
      errorLine: !!document.querySelector('.level-right .cm-error-line'),
      warnMarks: document.querySelectorAll('.level-right .cm-lint-marker-warning').length,
      step: document.querySelector('.step-label').textContent,
      vars: [...document.querySelectorAll('.inspector tr')].map((r) => r.innerText.replace(/\\s+/g, ' ')),
      console: document.querySelector('.console').innerText,
      next: document.querySelector('.outcome-host a')?.textContent ?? null,
      stars: document.querySelectorAll('.outcome-host .stars li.earned').length,
    })`);
  }
  const press = (index) => browser.evaluate(`${playbackButton(index)}.click()`);
  return {
    outcome,
    /** The playback button `index` (see BUTTONS), as a JS expression for `evaluate`. */
    button: playbackButton,
    /** Click the playback button `index`. */
    press,
    /** Press "back to start" and wait until the step label reads step 0. */
    async toStart() {
      await press(0);
      await browser.waitFor(`/Step 0 /.test(document.querySelector('.step-label').textContent)`, 5000, "back at step 0");
    },
    /** Press Run, optionally jump to the end, and describe the outcome. */
    async run({ jump = true } = {}) {
      await browser.evaluate(`document.querySelector('.level-right .btn-primary').click()`);
      await browser.waitFor(`!document.querySelector('.outcome-host').textContent.includes('Running')`, 20_000, "run finished");
      return outcome({ jump });
    },
    /** A one-line description of an outcome, for a check's message. */
    brief: (r) => `${r.head}: ${r.text.slice(0, 110)}`,
  };
}
