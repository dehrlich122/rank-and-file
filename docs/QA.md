# QA log

Manual QA feedback from the designer while play-testing. Each item records what
was observed, what's wanted, and anything still open. New findings go at the
bottom with the next ID. When an item is fixed, note the commit and the retest
steps, then mark it **Verified** once the designer has re-checked it.

Status: **Open** → **Fixed** (awaiting retest) → **Verified**

Every fix also gets automated browser checks in `npm run e2e`, named after the
QA id (e.g. "QA-005: …"). If one ever fails, `e2e-results/report.json` shows
which step broke, with a screenshot.

No spoilers here either (see `CLAUDE.md`): describe levels by concept and
mechanic, never by solution code.

---

## Session 1 — 2026-09-26 · M1 vertical slice (`m1-vertical-slice`)

### QA-001 · Playback speed resets on every level · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `8d9687a` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - Speed is now a field of the shared settings store (`src/settings.ts`, together with QA-006). It's saved in localStorage, so it also survives a reload.
- **Area:** UI, playback controls
- **Observed:** The speed selector goes back to 1× whenever a new level opens.
  The select is rebuilt per level with 1× preselected
  (`src/ui/levelView.ts`, speed `<select>`), and `Player.speed` starts at 1
  (`src/ui/playback.ts`).
- **Wanted:** The speed the player picks stays in effect from level to level.
- **Notes:** Keep it as an app-wide setting that each new level view and
  `Player` read on creation. Remembering it across reloads too (localStorage,
  wrapped in try/catch) seems natural; confirm with the designer. Speed will
  likely also appear in the settings menu (QA-006), so build it as a field of
  that shared settings store rather than a one-off.
- **Retest:** Set 2× on level 1, go to level 2 via Next and via the level
  select: selector shows 2× and playback runs at 2×.

### QA-002 · Level 4 (`ch01-l04`, "The Password") redesign · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `bc8320d` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - "Exact match" means nothing is trimmed. A trailing space, a different capital or the quote marks all get the hamster line.
  - Every line printed next to a *still locked* gate gets the guard's reply, not just near misses. Once the gate is open, it stops listening.
  - The guard's reply appears in the console as a game message, set apart from printed output. The gate also flashes.
  - New brief and hints (no passphrase), plus one lesson line about reading the code you start with. The solution note was rewritten.
  - Retest feedback: a wrong phrase followed by walking into the gate shows two messages. See QA-008.
- **Area:** Level content + one new board mechanic
- **Observed:** The passphrase sits on a signpost off to the side, printing it
  anywhere in the program counts, and a comment is required
  (`min_comments: 1`). It feels odd, and it lets go of the ordering idea that
  level 3 builds up.
- **Wanted:**
  1. **Locked gate replaces the sign.** The gate is the obstacle and the goal
     is behind it. **Gate on b3** *(Designer, 2026-09-26)*: the square
     between the goal and the rest of the path. The old sign square (b4)
     becomes wall for now *(Designer, 2026-09-26)*. A visual design pass on
     the level can come in a later build.
  2. **Passphrase:** `Pawns never retreat`. It must be an **exact match**:
     same case, same punctuation, nothing extra. The printed line has to
     equal the passphrase, so printing it with the quote marks fails.
     *(Designer, 2026-09-26)*
  3. **Only works from 1 space away.** That means **adjacent (orthogonally),
     not necessarily facing** the gate *(Designer, 2026-09-26)*. Saying it
     anywhere else doesn't open the gate, so *when* you print matters as
     much as *what* you print. This keeps level 3's ordering lesson in play.
  4. **Guard lines** *(Designer, 2026-09-26)*:
     - **Wrong phrase:**
       `The guard called your mother a hamster! The gate remains locked.`
       Shown when anything other than the exact passphrase is printed while
       the pawn is adjacent to the locked gate. The gate stays locked and the
       run carries on.
     - **Walking into the locked gate:**
       `Does your father really smell of elderberries? Maybe try the passphrase first.`
       This is an error. The run stops there, the same as walking into a
       wall.
  5. **Passphrase arrives as a comment in the editor** (the level's `starter`
     code), not in the brief or instructions panel. Exact wording
     *(Designer, 2026-09-26)*:
     `# Tell the guard at the gate that 'Pawns never retreat'`
  6. **The lesson panel mentions comments.** It already covers them; make sure
     it still ties in.
  7. **No required comment.** Drop `min_comments`. The level shows why
     comments are useful by design and example instead of forcing one.
  8. **Keep the basic layout** otherwise.
- **Implementation notes:**
  - New tile: a gate that blocks movement until it's opened. That's an engine
    change: `board.py` / `world.py`, the board renderer (locked and open
    states), and the tile list in `docs/ARCHITECTURE.md`. `DESIGN.md` §3
    already lists "locked door". Put the passphrase in the level data (e.g.
    `legend: X: {tile: gate, passphrase: ...}`) so later levels can reuse the
    gate without engine changes.
  - Today's `say` objective means "printed at some point". The gate needs a
    positional check instead: each printed line is compared with the
    passphrase while the pawn is orthogonally adjacent to a locked gate.
    Facing doesn't matter. The wrong-phrase line is a game message, not an
    error. The walking-into-it line is a game error with its own
    player-facing text, like the wall error in `exceptions.py`. Keep both
    strings with the gate mechanic (engine, one place) so levels 4 and 5
    share them.
  - Rewrite the brief (drop the sign and password text) and the hints (hint 2
    refers to "the sign").
  - The comment's wording brings in a **guard** at the gate, and the wrong
    phrase response speaks as the guard. The art could show one too, but
    that's optional.
  - The comment marks the passphrase with single quotes, so
    `'Pawns never retreat'` is already a valid Python string. Copying it
    straight into `print()` works. Printing the quote marks themselves is the
    likely near miss. With exact matching, that gets the wrong-phrase line.
  - Tests: regenerate the reference solution by script without echoing it.
    Add naive solutions that should fail: printing before reaching the gate,
    walking up without printing, and a near-miss phrase (wrong case, or with
    the quote marks). `test_levels.py` covers the rest. Add engine tests for
    the gate itself (adjacent but facing away works, 2 squares away doesn't,
    a wrong phrase gives the hamster line and the run continues, walking into
    it gives the elderberries error and the run stops).
- **Open questions:** none.
- **Retest:**
  - The gate is on b3. It stays locked if the phrase is printed too early or
    from a square that isn't adjacent. It opens (visibly) when printed from an
    adjacent square, including while facing away from it. The goal can be
    reached only through it.
  - Printing a near miss (different case, missing word, with quote marks)
    next to the gate gives "The guard called your mother a hamster! The gate
    remains locked." and the gate stays shut.
  - Walking into the locked gate stops the run with "Does your father really
    smell of elderberries? Maybe try the passphrase first."
  - No comment is required. The brief and instructions panel don't show the
    passphrase. The starter code shows the comment above word for word.

### QA-003 · Autocomplete for calls you've already written · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `1f12e64` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - A call counts as typed once its opening `(` is typed. Pasting counts as typing, since it's the player's own action. Known calls last for the level until the tab is closed; they aren't saved across reloads.
  - Noticed while testing: pressing Enter after an unfinished line like `pawn.` gives the new line Python's continuation indent. That's CodeMirror's normal Python indentation.
- **Area:** UI, code editor + scratch REPL (feature request)
- **Observed:** Every call has to be typed out in full, every time. Real
  editors and REPLs rarely make you do that. The editor also already pops up
  CodeMirror's standard Python suggestions (every builtin, keywords, snippets
  like `def`, and local names), and Enter accepts them. That goes against the
  rules below and has to be replaced.
- **Rule:** A suggestion appears only if you've **already typed that call**
  *and* it's **real**. You type it in full the first time, and after that the
  editor offers it.
- **Wanted — methods (`pawn.`):**
  1. After typing `pawn.`, a dropdown lists the methods already used on `pawn`
     in this code. If `pawn.move()` and `pawn.turn_left()` are both in the
     code, both appear.
  2. **Only real API methods appear:** they must be in the level's `api`
     list, so a typo like `pawn.mvoe()` is never offered. *(Designer,
     2026-09-26)*
  3. **Chapter 1: no untyped methods.** Methods the level unlocks but you
     haven't typed yet are never offered. The designer may revisit this for
     later chapters. *(Designer, 2026-09-26)*
  4. Up and Down arrows move through the list. More letters narrow it:
     `pawn.t` leaves only `turn_left()`.
- **Wanted — accepting:**
  5. **Tab only** accepts. Enter, Space and typing straight through never pick
     from the list. *(Designer, 2026-09-26)*
  6. A faint **Tab** key label sits after the highlighted suggestion so it's
     clear what to press. *(Designer, 2026-09-26)*
- **Wanted — scratch REPL:**
  7. Same logic, but scoped to the scratch session: only calls already made
     in the scratch REPL are offered. Expect it to come up rarely.
     *(Designer, 2026-09-26)*
- **Wanted — only what the player typed:**
  8. **Chapter 1: only code the player typed themselves counts.** No
     autocomplete in the Learn-panel snippets. Calls that come pre-written in
     a snippet or in a level's starter code don't make that call "known".
     The designer may revisit this for later chapters, with more options.
     *(Designer, 2026-09-26)*
- **Plain calls (`print()` etc.) — approved *(Designer, 2026-09-26)*:**
  - Use the same two rules as methods. A name is offered only if it's
    **already been called** in this code (or this scratch session) and it's
    **real**: a Python builtin now, or later a function the player defined
    with `def`. A typo like `prnit()` is never offered.
  - The list opens from the first letter of a name that isn't after a `.`, and
    each letter narrows it. `p` offers `print()`, and at `pa` it's ruled out,
    so the list closes. *(The designer's own idea; this just writes it down.)*
  - Tab-only accepting is what makes this safe. The list will pop up often
    while you type other names (like `pawn`), but typing straight through
    never picks from it.
  - No suggestions inside comments or strings. This matters in level 4, where
    you type the passphrase comment and then print the passphrase string.
  - Calls only. Plain names that aren't being called (like `pawn` itself, or
    variables) aren't offered for now. Revisit in Chapter 2 when variables
    arrive.
- **Notes:**
  - Switch off the standard Python sources with
    `autocompletion({ override: [ourSource] })` in `src/ui/editor.ts`. Also
    drop Enter from the completion keymap and put `acceptCompletion` on Tab
    ahead of `indentWithTab`, so Tab still indents when the list is closed.
  - Find the calls already written from the syntax tree (`CallExpression` /
    `MemberExpression`), never with regexes. Record only calls inside ranges
    the player changed (transactions with an `input` user event), so
    pre-written starter code doesn't count. Suggested default: once typed, a
    call stays known for that level even if the line is later deleted. Filter methods against
    `LevelInfo.api` (`src/py/protocol.ts`, from `Level.describe()`), so the
    engine doesn't need to change. For plain calls, check the builtins list
    (and later, the `def`s in the code).
  - Write it generally (any `<object>.`, not just `pawn`) so it keeps working
    for later pieces and the player's own classes.
  - Insert `move()` with the cursor after the parentheses (between them until QA-033).
  - Tab label: CodeMirror's `addToOptions` renders one extra element per
    option. Show it only on the selected row (`[aria-selected]`), in the muted
    text color.
  - Scratch REPL: the input is a plain `<input>` today (`src/ui/repl.ts`).
    The simplest way to share this code is to switch it to a one-line
    CodeMirror editor. Arrow keys there already step through REPL history, so
    they should move through the list only while it's open. The set of known
    calls follows the session, so "Reset session" clears it.
  - If untyped methods are ever offered in later chapters, make that a data
    flag (e.g. in `levels/chapters.yaml`), not a code change.
- **Open questions:** none. The spec is settled for Chapter 1.
- **Retest:**
  - The standard Python suggestions no longer appear. On a fresh level,
    typing `pawn.` offers nothing.
  - After one `pawn.move()`, `pawn.` offers `move()`. After adding
    `pawn.turn_left()`, both appear and arrows switch between them.
    `pawn.t` narrows to `turn_left()`.
  - Tab inserts the suggestion with the cursor after `()` (QA-033). Enter makes a new
    line even with the list open. Tab still indents when the list is closed.
    The faint Tab label shows on the highlighted row only.
  - A misspelled call already in the code (e.g. `pawn.mvoe()`) is never
    offered.
  - Scratch: nothing is offered until a call has been made in that session.
    After "Reset session", nothing is offered again.
  - Learn-panel snippets never show suggestions. A call that comes with a
    level's starter code isn't offered until the player types it themselves.
  - Plain calls: after one `print(...)`, `p` offers `print()`
    and `pa` closes the list. Nothing pops up inside a comment or a string.

### QA-004 · Level 5 (`ch01-l05`, "The Winding Path") rework · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `bdf8755` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - The script found a minimum of 11 lines with the gate, so `par` is 11 and `max_lines` is 13. One move per line needs 19.
- **Area:** Level content (reuses QA-002's gate)
- **Depends on:** QA-002. The locked gate mechanic has to exist first. Its
  rules carry over unchanged: an exact passphrase match, said from an
  adjacent square (facing doesn't matter), the hamster line for a wrong
  phrase, and the elderberries error for walking into the locked gate.
- **Observed:** The level is a pure route-planning review: calls, arguments
  and sequencing. `print()` and comments from level 4 don't come back.
  `max_lines` equals par, so the limit is exactly the minimum with no slack.
- **Wanted:**
  1. **Bring `print()` back** through the same locked gate from level 4.
     Passphrase: `Checking out`, exact match.
  2. **The gate sits in the middle of the run**, not at the end just before
     the goal. **Gate on b5** *(Designer, 2026-09-26; moved from b4 for an
     extra planning step)*: on the b-file stretch, partway along the route.
  3. **The starter code already has a comment** carrying useful information,
     as a reminder that comments are worth reading. As in level 4, the
     passphrase isn't in the brief or the instructions panel. Exact wording
     *(Designer, 2026-09-26)*:
     `# Tell the guard you are 'Checking out' to get to the next chapter.`
  4. **Line limit = minimum + 2.** Adding the gate raises the minimum, so
     `max_lines` becomes the new minimum plus 2.
  5. Keep the winding layout otherwise.
- **Implementation notes:**
  - Work out the new minimum with the solution-search script after the gate
    is placed, never by hand, and without echoing solutions. Keep `par` at
    that minimum and set `max_lines` to par + 2. Line counting ignores
    comment-only lines, so the starter comment doesn't eat into the limit.
  - Update `trains:` (it now reviews `print()` and comments too) and the
    brief, which currently says "exactly enough lines". Rewrite the hints so
    they mention the gate and the comment in the code. Check that the lesson
    still fits within 150 words; it could briefly note that comments can
    carry useful information.
  - Tests: regenerate the reference solution by script. The existing naive
    solution (expects `constraint`) needs rechecking against the new limit.
    Add naive solutions that should fail: the old route with no passphrase
    (blocked at the gate), the passphrase printed from a square that isn't
    adjacent (gate stays locked), and a near-miss phrase.
- **Open questions:** none.
- **Retest:**
  - The gate is on b5, mid-route and not next to the goal.
  - It opens only when exactly `Checking out` is printed from an adjacent
    square. A near miss gets the hamster line. Walking into the locked gate
    stops the run with the elderberries error.
  - The starter code shows the comment above word for word. The brief and
    instructions panel don't show the passphrase.
  - A shortest solution fits with 2 lines to spare, and the limit still
    rejects a solution that moves one square per line.

---

## Session 2 — 2026-09-26 · M1 vertical slice (`m1-vertical-slice`)

### QA-005 · Playback buttons: new scheme, Play doubles as Run · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `a0ac8e7` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - **Choice to check on retest:** after an edit, the board stays where the last run left it, and the outcome card dims with "Your code has changed since this run". The label under the buttons says "Code changed since the last run." The next run starts from the beginning.
- **Area:** UI, playback controls
- **Observed:** The five buttons under the board are ⏮ (back to the start),
  ◀ (step back), ▶/⏸ (play/pause), ▶| (step forward) and ⏭ (jump to the
  end), made by the `control(...)` calls in `src/ui/levelView.ts`. Step back
  and step forward don't match (◀ vs ▶|), and step back looks almost like
  Play. All five stay disabled until the code has been run with the Run
  button.
- **Wanted** *(Designer, 2026-09-26)*, left to right:
  1. **Double left arrow:** rewind to the beginning, before any line has run.
  2. **Single left arrow:** back one step.
  3. **Play:** plays through all the steps. It **can double as Run**.
  4. **Single right arrow:** forward one step.
  5. **Double right arrow:** jump to the outcome, or to the error if the run
     failed.
- **Decided** *(Designer, 2026-09-26)*:
  6. **Edited code runs fresh.** If the code has changed since the last run,
     Play runs the new code instead of replaying the old run.
  7. **The Run button stays** next to the editor, and Ctrl+Enter still runs.
  8. **The right arrows run too** when there's no run of the current code
     (on a fresh level, or after an edit). The single right arrow runs the
     code and shows step 1. The double right arrow runs it and jumps to the
     outcome or error. The left arrows stay disabled at the start.
- **Notes:**
  - The behavior behind 1, 2, 4 and 5 already exists (`seek(0)`,
    `previous()`, `next()`, `seek(last)` on `Player` in
    `src/ui/playback.ts`), and the last frame is already where the outcome or
    error appears. The work is the icons, the tooltips, and running from
    Play and the right arrows.
  - Tooltips and aria-labels: "Back to the start", "Step back",
    "Play" / "Pause" / "Replay", "Step forward", and "Jump to the outcome"
    (or "Jump to the error" when the run failed).
  - The single right arrow must not look like Play. Glyphs like ⏮ ⏭ ⏸ can
    also turn into color emoji on Windows, depending on the font. Draw the
    icons as inline SVG (or plain text arrows) from one place, so the visual
    pass can reskin them.
  - Running from the controls: when there's no recording of the current
    code, Play, single right and double right call the same path as `run()`
    first, then play, step once or jump to the end. They're enabled as soon
    as the level has loaded. Play still turns into Pause while playing.
  - Knowing when the recording is out of date: remember the code each
    recording was made from and compare it with the editor's code. The
    editor's `onChange` already fires on every edit, and edits already clear
    the step and error highlights. Suggested default: once the code changes,
    drop the old recording, so the left arrows disable just as they do at the
    start.
  - Keep Stop. It's the only way to halt a program that's still running in
    Python (it restarts the worker), which Pause can't do.
- **Open questions:** none.
- **Retest:**
  - Left to right: double left, single left, Play, single right, double
    right. The hover text matches each one.
  - On a fresh level, Play runs the code and plays it, single right runs it
    and shows step 1, and double right runs it and jumps to the end. The
    left arrows are disabled until there's a run. Pause works while playing.
  - After a run, edit the code and press Play: the new code runs, not the
    old recording. The same goes for either right arrow.
  - Double right lands on the outcome card, or on the error with its line
    marked. Double left goes back to before the first line.
  - The Run button and Ctrl+Enter still work.

### QA-006 · Settings menu on every screen · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `8d9687a` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - Animations offers **Match system / Full / Reduced** (default: Match system).
  - Code text sizes are Small 13, Medium 15, Large 17 and Extra large 20 px.
  - Clicking outside the menu also closes it.
  - The Settings button sits at the right of the top bar.
  - Colour tokens now use `light-dark()`, so forcing a theme just switches `color-scheme`.
- **Area:** UI, app shell (feature request)
- **Observed:** There's no settings menu. The only preference in the game,
  playback speed, is a dropdown under the board, and it resets on every level
  (QA-001).
- **Wanted** *(Designer, 2026-09-26)*:
  1. An **obvious way to open settings on every screen**: a menu you can
     click in the UI.
  2. **Esc** opens it too.
  3. It holds **settings for the UI**.
- **Decided** *(Designer, 2026-09-26)*:
  4. **First version has four settings:** playback speed, theme (light, dark
     or follow the system), code text size, and animations (full or reduced).
  5. **Esc opens settings from inside the code editor too.** Ctrl+M
     (CodeMirror's switch that makes Tab move focus) stays the keyboard way
     out of the editor, since Esc-then-Tab no longer does that.
  6. **The speed dropdown under the board stays** as a shortcut. It and the
     setting are the same value, so changing one changes the other.
- **Notes:**
  - The top bar (`src/app.ts`) is shared by every screen, so one Settings
    button there covers the level select, every level and the harness.
  - A `<dialog>` opened with `showModal()` closes on Esc and keeps focus
    inside while it's open. Make sure focus goes back where it was on close,
    and restore it by hand if the browser doesn't.
  - **Esc already has jobs in the code editor.** CodeMirror uses it to close
    the autocomplete list (QA-003 adds that list), close the search panel
    (Ctrl+F) and collapse multiple cursors. Rule: an Esc that closes or
    cancels something does only that, and an Esc that nothing used opens
    settings. To wire it, listen on `document` and skip events that are
    already `defaultPrevented` (CodeMirror sets that on keys it handles).
  - Opening settings pauses playback, like a game's pause menu. A program
    still running in Python can't be paused, only stopped.
  - One small settings store (e.g. `src/settings.ts`) that screens read on
    creation and that notifies them on change, saved in localStorage (wrapped
    in try/catch, with defaults if it's unavailable). QA-001's speed becomes
    one field of it.
  - Plain styling for now (visual pass deferred). Colors come from the CSS
    custom properties.
  - **Per setting:**
    - **Playback speed:** the same values as today's dropdown (0.5×–4×).
      This is QA-001's setting, so fixing one fixes the other.
    - **Theme:** today dark mode only follows the system
      (`@media (prefers-color-scheme: dark)` in `src/styles.css`). Add a
      `data-theme` attribute on `<html>`: the dark tokens apply under
      `:root[data-theme="dark"]`, and under the media query only when the
      theme isn't forced to light. The board and CodeMirror already read the
      CSS variables, so they follow.
    - **Code text size:** a few fixed sizes. The editor's size is set in
      `EditorView.theme` in `src/ui/editor.ts` (15px, 14px for snippets).
      Move it to a CSS variable so one setting covers the editor, lesson
      snippets, console and scratch REPL.
    - **Animations:** today they're reduced only by the OS
      (`@media (prefers-reduced-motion: reduce)` in `src/styles.css`). The
      setting follows the OS by default. "Reduced" applies the same rules
      through a `data-motion` attribute.
- **Open questions:** none.
- **Retest:**
  - The level select, a level and the harness all show the Settings button
    in the same place.
  - Esc opens settings from the board, the Learn panel, the scratch REPL and
    the code editor. With the autocomplete list or the search panel open, Esc
    only closes that. Ctrl+M then Tab moves focus out of the editor.
  - Esc or the close button closes settings, and focus goes back where it
    was. Playback that was running is paused.
  - Each of the four settings takes effect right away, carries over to the
    next level, and survives a reload.
  - Changing speed in the dropdown under the board shows up in settings, and
    the other way round. The theme can be forced light or dark
    whatever the system says, and set back to follow the system.

### QA-007 · Selected text doesn't show on highlighted lines · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `7366901` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
- **Area:** UI, code editor (bug)
- **Observed:** Highlighting text on line 1 to copy and paste it doesn't
  work. Line 1 had the yellow playback highlight (the step line) at the time
  *(Designer, 2026-09-26)*.
- **Reproduced (2026-09-26):** In a fresh editor, selecting on line 1 works.
  It fails on any line the last run marked: the yellow step line, or the red
  line for an error. After a run that ended with an error on line 1, dragging
  across line 1 does select the text (copying would work), but no highlight
  is drawn, so it looks like nothing happened.
- **Cause:** CodeMirror draws the selection in a layer behind the text. The
  step-line and error-line backgrounds (`--step-line` and `--error-line` in
  `src/styles.css`, used by `.cm-step-line` and `.cm-error-line`) are solid
  colors, so they paint over it. The cursor-line tint (`--active-line`) is
  see-through, which is why unmarked lines are fine.
- **Wanted:** Selected text is visibly highlighted on every line, marked or
  not, and can be copied.
- **Notes:**
  - Fix: make `--step-line` and `--error-line` translucent (a color with
    alpha) in both the light and dark blocks, close to how they look now.
    The lesson snippets and the harness use the same editor setup and tokens,
    so they're covered too.
- **Open questions:** none. The designer's case (yellow line 1) matches the
  cause above.
- **Retest:**
  - Step a run to step 1 so line 1 is yellow, then drag across line 1: the
    selection is visible, and Ctrl+C then Ctrl+V pastes it.
  - The same on a line marked red by an error.
  - Both again in dark mode.

---

## Session 3 — 2026-09-26 · retesting round 1 (`m1-vertical-slice`)

### QA-008 · Level 4: a wrong passphrase shows two messages · Verified

- **Verified** by the designer, 2026-09-26.
- **Fixed** in `5127e8b` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - Pointer wording: "The guard didn't accept what line N printed." It sits on its own line under the elderberries line, and points to the most recent wrong phrase said at that gate. The same applies in level 5.
- **Area:** Gate mechanic (QA-002), so levels 4 and 5
- **Observed:** A wrong passphrase printed next to the locked gate gets the
  guard's hamster line, and the program carries on. When the pawn then walks
  into the gate, the run stops with the elderberries error. One mistake shows
  two messages. This is what QA-002 specified.
- **Designer's question:** Thinking like a Python programmer, would the error
  usually be caught at the wrong `print()`, or when the pawn tries to move
  into the locked square?
- **Answer:**
  - **At the move.** `print()` can't fail because of *what* it prints. It
    writes the text and returns. Nothing goes wrong until the program tries
    something that can't be done, here walking into a locked square, and
    that's the line the error points to.
  - It's one of the most common patterns in real code: the mistake is on one
    line, and the crash comes later on another. Working back from the crash
    to the cause is a core debugging skill. In this level, the guard's reply
    in the console is the clue that leads back to the `print()`.
  - Stopping the run at the `print()` would teach something that isn't true
    of Python. A wrong value stops a program on the spot only when it's
    passed to something that checks it and raises an error (like `int("abc")`).
    A later piece of the API could work like that (a method that takes the
    phrase), but `print()` never does.
  - The guard's reply isn't an error. It works like a warning or a log line:
    the program notices, says so, and keeps going.
- **Recommendation:** Keep the behavior. One wrinkle: the elderberries line
  ends "Maybe try the passphrase first", which reads oddly when the player
  *did* try, just with the wrong words. Option: when a wrong phrase was said
  at that gate earlier in the run, the error card adds a line under the
  elderberries text pointing back to it (e.g. "The guard didn't accept what
  line N printed."). The elderberries line itself stays word for word.
- **Decided** *(Designer, 2026-09-26)*:
  1. **Keep both messages.** A wrong phrase gets the hamster line and the run
     carries on. Walking into the locked gate stops the run with the
     elderberries error, as QA-002 specifies.
  2. **Add the pointer line.** When a wrong phrase was said at that gate
     earlier in the run, the error adds a line under the elderberries text
     pointing back to the line that printed it. The elderberries line stays
     word for word. Walking in without having said anything shows the
     elderberries line alone.
- **Notes:**
  - The guard event is already attached to the step of the `print()` that
    caused it, so its line number is in the recording. The pointer can come
    from the engine (add it to the friendly text when raising
    `GateLockedError`, which keeps it in one place) rather than the UI working
    it out.
  - Tests: an engine case in `engine/tests/test_errors.py` or the gate tests
    for "wrong phrase, then walk in" (pointer present) and "walk in without
    saying anything" (no pointer).
  - If more than one wrong phrase was said at the gate, point to the most
    recent one.
- **Open questions:** none.
- **Retest:**
  - Level 4: print a near miss next to the gate, then walk into it. The
    console shows the hamster line, and the run stops with the elderberries
    error plus a line naming the line that printed the near miss.
  - Walk into the gate without printing anything: the elderberries error
    alone, with no pointer line.
  - Print the right phrase from too far away, then walk in: no pointer line,
    since the guard never heard it.
  - Level 5: the same with its gate.

### QA-009 · Settings: code panel on the right, bottom or left · Verified (right, left) · bottom → QA-012

- **Retest** *(Designer, 2026-09-26)*: right and left look good. Bottom is off by a fair margin; continued in QA-012.
- **Fixed** in `3641cd8` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - Bottom: the code row takes about 40% of the window's height. The editor is on the left, with Variables above Console on the right.
  - Windows 1180px wide or less ignore the setting and keep today's layout.
- **Area:** UI, level screen layout + settings menu (feature request, builds
  on QA-006)
- **Observed:** A level is always three columns: Learn/Challenge on the left,
  the board in the middle, and the code on the right (the `.level` grid in
  `src/styles.css`). The only exception is below 1180px wide, where the code
  already drops to a full-width row under the other two.
- **Wanted** *(Designer, 2026-09-26)*:
  1. A new setting in the menu moves the code panel: **right** (today's
     layout, the default), **bottom** or **left**.
  2. **Bottom:** the Learn/Challenge panel stays as it is, on the left.
  3. **Left:** the Learn/Challenge panel swaps to the right side, so it's code
     | board | Learn/Challenge.
- **Decided** *(Designer, 2026-09-26)*:
  4. **The whole code column moves:** the Run/Stop bar, editor, Variables and
     Console, not just the editor.
  5. **Bottom is full width,** under both the Learn panel and the board, like
     today's narrow layout.
- **Notes:**
  - Settings: a new field in `Settings` (`src/settings.ts`, with `DEFAULTS`,
    `sanitize` and `settings.test.ts`) and a new group in
    `src/ui/settingsDialog.ts`.
  - Do the layout in CSS only: a `data-` attribute on `<html>` set by
    `applyToDocument` (the same pattern as theme and animations) that
    switches the `.level` grid's `grid-template-areas`. Nothing gets rebuilt,
    so switching while a level is open keeps the code, its undo history and
    the playback position.
  - Bottom already exists as the layout below 1180px, so it can reuse those
    rules. With the code full width, the editor can sit on the left with
    Variables and Console beside it instead of stacked under it.
  - The Scratch Python drawer lives in the Learn/Challenge panel, so it moves
    with it.
  - Narrow screens: three columns don't fit below 1180px, which is why the
    code goes to the bottom there today. **Right and left apply on wide
    screens only, and narrower screens keep today's layouts** *(Designer,
    2026-09-26)*.
- **Open questions:** none.
- **Retest:**
  - Settings shows the new option, with right selected by default.
  - Bottom: the whole code column (Run/Stop, editor, Variables, Console)
    runs full width under both the Learn panel and the board, and
    Learn/Challenge stays on the left.
  - Left: code | board | Learn/Challenge, and Scratch Python moves with
    Learn/Challenge.
  - Switching layouts mid-level keeps the code, undo history and playback
    position. The choice carries over to the next level and survives a
    reload.

### QA-010 · Learn panel in steps, with a next page · Verified

- **Retest** *(Designer, 2026-09-26)*: okay. A design-pass idea is under Revisit later: make it more obvious that there are more steps.
- **Fixed** in `9559bfd` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - A lesson with one snippet (level 5) has one step. It shows only "Start the challenge →", with no step count and no Back button.
- **Area:** UI, Learn panel (feature request, goes with QA-009)
- **Observed:** The whole lesson is one scrolling column in the Learn tab
  (`src/ui/lesson.ts`), with "Start the challenge →" at the end.
- **Wanted** *(Designer, 2026-09-26)*: the Learn panel is **chunked into
  steps**, and past the page limit there's a **next page** instead of a
  longer scroll. The lesson text itself stays the same.
- **Decided** *(Designer, 2026-09-26)*:
  1. **Every layout,** not only with the code at the bottom.
  2. **One step per runnable snippet.** The lesson sets the page breaks, not
     the panel's height. A step that's still too tall for the panel scrolls
     inside it.
- **Notes:**
  - Each lesson is a heading and short paragraphs around 1–3 runnable
    snippets (≤150 words, enforced by `test_levels.py`). Ending a step after
    each snippet gives 2–3 pages per lesson with no changes to the lesson
    files. Text after the last snippet joins the last step.
  - Build every step once and show one at a time (`hidden`), so a snippet's
    code, mini board and output survive flipping pages.
  - Back and Next buttons with "Step 2 of 3" at the bottom of the panel. On
    the last step, Next becomes "Start the challenge →". A level opens on
    step 1. Going to the Challenge tab and back keeps the step you were on.
  - The Challenge tab stays one page. It's short.
- **Open questions:** none.
- **Retest:**
  - In each of the three layouts (QA-009), level 1's lesson shows step 1 of
    N, with one step per runnable snippet. Next and Back move between steps,
    and the last step ends with "Start the challenge →".
  - Run a snippet, go to the next step and back: its code, board and output
    are still there.
  - Switch to Challenge and back: still on the same step.

### QA-011 · Collapse the Learn/Challenge panel; the board grows · Reworked → QA-013

- **Retest** *(Designer, 2026-09-26)*: not happy with it in any layout, and especially with the code at the bottom. Collapsing should make the board easier to see and work with, but it made it harder. Continued in QA-013.
- **Fixed** in `a6689a7` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - The board lost its old 560px cap in every layout, so on big windows it's larger even with the panel open.
  - **To check on retest:** in the Bottom layout, the playback controls and outcome sit *beside* the board, and the board already fills its row's height. Height is the limit there (the "whichever comes first" case), so collapsing widens the board's column but doesn't make the board itself bigger. With the code on the right or left, the board grows (e.g. 444 → 530 px in a 1400×860 window).
- **Area:** UI, level screen layout (feature request, desktop only; goes
  with QA-009)
- **Observed:** The Learn/Challenge panel is always open, and the board has
  a fixed cap: at most 560px wide and 60% of the window's height (`.board`
  in `src/styles.css`). Extra room in its column goes unused.
- **Wanted** *(Designer, 2026-09-26)*:
  1. The Learn/Challenge panel can be **collapsed and expanded**.
  2. The **board grows** into the room that frees up, and shrinks back when
     the panel expands.
  3. **Desktop only.** Mobile needs its own UI (see "Revisit later").
- **Decided** *(Designer, 2026-09-26)*:
  4. **Collapsed lasts for the level.** It stays as you left it while you're
     on a level, including when switching tabs or layouts. Each new level
     opens with the panel expanded, because every level starts with its
     lesson. It isn't a saved setting.
- **Is it possible?** Yes. The board is an SVG that scales cleanly to any
  size. Swap the fixed caps for "fill the middle column, keep the board's
  shape", and it grows and shrinks with whatever room the layout gives it.
  Height is the real limit on laptop screens, since the board shares its
  column with the playback controls and the outcome card, so it grows until
  it runs out of height or width, whichever comes first. The same change
  also helps QA-009's layouts.
- **Notes:**
  - Collapsed, the panel becomes a narrow strip with an expand button, not
    nothing at all, so it's always clear how to get it back. The collapse
    button sits in the panel's tab bar.
  - It works in every QA-009 layout: the strip is on the left when the code
    is on the right or at the bottom, and on the right when the code is on
    the left.
  - Hide the panel, don't rebuild it, so the lesson step (QA-010), snippet
    runs and Scratch Python session survive collapsing. Scratch Python lives
    in this panel, so it's out of sight while collapsed.
  - The grid column shrinks to the strip's width, and the board's column
    takes the rest. The resize follows the animations setting (instant when
    reduced).
  - Only the board needs to grow. The code column keeps its width.
- **Open questions:** none.
- **Retest:**
  - Collapse the panel: it becomes a strip with an expand button, and the
    board grows into the space. Expand it: the board shrinks back.
  - Collapse it, then change the code-panel layout in Settings: it stays
    collapsed. Go to the next level: it opens expanded.
  - Collapse and expand keep the lesson step, snippet results and Scratch
    Python history.
  - Works with the code on the right, at the bottom and on the left.
  - With reduced animations, the change is instant.

### QA-012 · Bottom layout: controls and outcome too wide · Verified

- **Verified** *(Designer, 2026-09-26)*: approved. The error/success card will change in the design pass (see Revisit later); fine for testing functionality now.
- **Retest** *(Designer, 2026-09-26)*: the empty space to the right of the board stays for now; an idea for it is under Revisit later (design pass).
- **Fixed** in `1b1f9b2` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - Beside the editor, from top to bottom: the playback bar (buttons, slider, step, speed on one line), then the outcome or error card (scrolls if it's long), then Variables and Console side by side.
  - The board's row keeps an empty space on the right, the same width as the Learn panel, so the board is centred on the screen.
- **Area:** UI, level layout (continues QA-009)
- **Observed** *(Designer, 2026-09-26)*: with the code at the bottom, the
  whole playback line (buttons, slider, speed) and the outcome/error card are
  far too wide. They stretch across the board's row, beside the board.
- **Wanted** *(Designer, 2026-09-26)*: preferably fit them into the area next
  to the editor, where Variables and Console are. Otherwise, at least make
  them narrower so the board is larger and more central.
- **Decided:** the preferred option.
  - In the Bottom layout, the playback bar and the outcome card move into
    the code row, beside the editor, with Variables and Console.
  - The board then has its row to itself, fills that row's height, and sits
    in the middle of the screen (see QA-013).
- **Notes:**
  - The playback bar and outcome card are *moved* between the board panel
    and the code row when the layout changes (not rebuilt), so the playback
    position and the outcome survive a switch.
  - Narrow windows (1180px and below) keep today's layout, as QA-009 decided.
- **Retest:**
  - Bottom: the playback buttons, slider and speed, and the outcome or error
    card, sit beside the editor, together with Variables and Console. Nothing
    of theirs is left in the board's row.
  - The board fills the height of its row and is centred on the screen.
  - Switch between Bottom and Right mid-run: the playback position and the
    outcome card come along. Right and left are unchanged.

### QA-013 · Collapsing the Learn panel: the board stays put · Verified

- **Verified** *(Designer, 2026-09-26)*: approved.
- **Retest** *(Designer, 2026-09-26)*: with the code on the left or right, the code area is now a little too narrow. Continued in QA-014.
- **Fixed** in `1b1f9b2` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - The Learn and code panels are both 29% of the window width, kept between 340 and 440px. In a 1400px window, the code panel is now 406px wide (it was about 510) and the board is 514px.
  - Collapsed, the panel becomes a strip at the outer edge of its column. The rest of that column is left empty, so nothing else moves.
- **Area:** UI, level layout (reworks QA-011)
- **Observed** *(Designer, 2026-09-26)*: collapsing made things worse in
  every layout, and most of all with the code at the bottom. The board
  shifted sideways, and the code area grew too, although it never needs to.
- **Wanted** *(Designer, 2026-09-26)*: keep the board in the centre of the
  screen in most cases, and don't have it shift. The code area doesn't need
  to enlarge.
- **The trade-off:** collapsing frees space on one side of the board only,
  so the board can either stay put or grow into that space, not both.
- **Decided** *(Designer, 2026-09-26, "Board stays put")*:
  - The Learn and code panels have **equal fixed widths**, so the board sits
    in the middle of the screen and is as large as the window allows.
  - **Collapsing only hides the lesson.** The panel shrinks to its strip
    against the outer edge, and nothing else moves or resizes.
  - The code panel never enlarges.
  - With the code at the bottom, the board is centred in its row (QA-012).
- **Retest:**
  - With the code on the right or left, the board is in the middle of the
    screen. Collapse and expand the Learn panel: the board and the code
    panel don't move or change size; only the lesson panel shrinks to its
    strip and back.
  - The same with the code at the bottom.
  - Collapsed still lasts for the level, and still keeps the lesson step,
    snippet results and Scratch Python (as in QA-011).
  - With reduced animations, the change is instant.

### QA-014 · Code panel a little too narrow on the left or right · Verified · wrapping → QA-015

- **Verified** *(Designer, 2026-09-26)*: the width looks good. The panel should behave a little differently, though: long lines should wrap instead of running off the side. Continued in QA-015.
- **Fixed** in `0d81b06` (2026-09-26); awaiting the designer's retest.
- **Observed** *(Designer, 2026-09-26)*: after QA-013, the code area is a
  little too narrow when it's on the left or right.
- **Wanted** *(Designer, 2026-09-26)*: about 25% wider.
- **Done:**
  - With the code on the left or right, the code column is now 1.25× the
    Learn column. In a 1400px window, it's 508px instead of 406px. Bottom is
    unchanged.
  - **Trade-off:** the board keeps QA-013's promise of never moving or
    resizing when the Learn panel collapses, and it's centred in its own
    column. But with a wider panel on one side, it now sits about 50px off
    the exact screen centre (towards the Learn panel), and it's 413px in a
    1400×860 window instead of 514px. Keeping it exactly centred would mean
    widening the Learn panel too, which would shrink the board to about
    340px. The Bottom layout keeps it exactly centred.
- **Retest:**
  - With the code on the right, and on the left, the editor has noticeably
    more room. Collapsing the Learn panel still moves nothing else.
  - Judge whether the board's size and position still feel right.

### QA-015 · Wrap long lines in the code editor · Verified

- **Verified** *(Designer, 2026-09-26)*: approved.
- **Fixed** in `987abfa` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - A new setting, **Wrap long lines** (On or Off), is On by default.
  - A **Wrap** button at the right end of the code toolbar switches the same setting. It's highlighted while wrapping is on.
  - It applies to the level's code editor and the lesson examples. Scratch Python's input is a single line, so it's unchanged.
  - **Added:** when a line wraps, its extra rows start two columns past the line's own indentation. Otherwise a wrapped line inside a loop would start at the left edge and look dedented, and in Python indentation means something. The line numbers also show which rows belong to one line: only the first row gets a number.
- **Area:** UI, code editor + settings menu (continues QA-014)
- **Observed** *(Designer, 2026-09-26)*: long lines of code run off the side
  of the code panel.
- **Wanted** *(Designer, 2026-09-26)*:
  - Long lines wrap by default, so code doesn't continue off the screen.
  - A text wrapping option in the Settings menu.
  - A toggle on the code area to turn wrapping on or off.
- **Decided:** one setting, with two ways to change it. The Settings menu and
  the toggle in the code toolbar are two views of the same setting (like the
  playback speed, QA-001), so they always agree. The choice carries over to
  other levels and survives a reload.
- **Retest:**
  - Type a long line in a level's editor (a long comment will do). It wraps
    onto more rows instead of running off the side, and there's no sideways
    scrollbar.
  - Indent a long line: its wrapped rows start a little to the right of the
    line's own text, never at the left edge.
  - Press **Wrap** above the editor: long lines run off the side again and
    the button is no longer highlighted. Settings → Wrap long lines now says
    Off. Switch it back On in Settings: the editor wraps again straight away,
    and the button lights up.
  - The lesson examples in the Learn panel follow the same setting.
  - The choice carries over to other levels and survives a reload.
  - Playback's line highlight and the error line still cover the whole
    wrapped line.

## Session 4 — 2026-09-26 · M2 play-test (`m2-feedback-depth`)

The rest of PR #3's manual test list passed *(Designer, 2026-09-26)*:
- saved progress and Reset progress
- stars and par
- hints
- the solution comparison
- giving up
- "Next level" after Chapter 1

Item 6 (hidden boards) became QA-016.

### QA-016 · "Hidden boards": the name, and a goal that seems to move · Verified

- **Verified** *(Designer, 2026-09-26)*: passes, looks good.
- **Fixed** in `bec7f85` (2026-09-26); awaiting the designer's retest (steps under **Retest**).
  - The practice level is now **Blindfold**. It has one map, with no flag and four **?** squares (b3, b5, b6, b8). The Challenge panel says the goal is hidden on one of them and the code runs once for each.
  - After a run, each ? square shows ✓ or ✗. Above the board, a row of buttons names every case ("b3 ✗", "b6 ✓", …) and replays that case's run, with the flag where the goal was.
  - The outcome card follows the whole run: its headline (e.g. "Not there yet"), its colour, and "It worked for 1 of the 4 places the goal could be. This run is the one with the goal on b3." Replaying a case that worked still offers no "Next level" or comparison.
  - "Hidden board" is gone from everything the player reads. The engine calls these **cases**. Other whole maps (`variants`) still work, shown as "board 2", …, for later levels whose layout varies.
  - The lesson, brief, first hint and solution note are rewritten, the spoiler parts blind again.
- **Retest:**
  - Testing ground → Blindfold. Before running, the board shows four ? squares and no flag. The Challenge panel says the goal is on one of them and your code runs once for each.
  - Run code that counts its way to one ? square. The card says how many places it worked for. Each ? shows ✓ or ✗, and the row above the board names the cases.
  - Click a case in the row. Its run replays, with the flag where the goal was in that case. A case that worked still doesn't offer "Next level".
  - Solve it properly. The card says it worked for all 4 places, with three stars, and every case in the row is ✓.
  - Nothing on the page says "hidden board".
- **Area:** hidden boards (M2 step 6), the practice level "Hidden Corridors"
- **Observed** *(Designer, 2026-09-26)*:
  - The flag (goal) looks reachable with an ordinary move.
  - Reaching it, the goal then seems to shift somewhere else, which only
    happens once you've hit the target. It reads as though the goal moved.
  - The name "hidden board" feels odd.
- **Asked** *(Designer, 2026-09-26)*: why call it a hidden board? What
  terminology might fit better? Is there a reason for this terminology in
  Python programming?
- **Clarified** *(Designer, 2026-09-26)*:
  - Swapping the words won't be enough. The lesson's description ("the same
    kind of place, a little different each time") is odd too.
  - From the player's side the board stays the same. The success criteria
    only change if you run the obvious code, so it feels like a
    bait-and-switch.
  - Better: **hide the goal entirely**, or **randomize it** around a few
    spaces, as an honest example of a hidden target.
  - Or use chess feint terms: **Decoy**, **Trap**, **Deflection**, rather
    than "variations".
- **Background** *(Claude)*:
  - "Hidden board" isn't a Python term. It comes from `DESIGN.md`'s "hidden
    board variants".
  - The idea it borrows is **hidden test cases**, from autograders and coding
    sites. You see an example, but your code is judged on inputs you haven't
    seen, which catches hard-coded answers.
  - In Python itself, the matching idea is running the same test on several
    inputs: `@pytest.mark.parametrize`, and tests in general, which the
    curriculum reaches in Chapter 15.
- **What makes it feel like the goal moves:**
  - The extra boards are never shown before a run.
  - They only run after the visible board is solved.
  - The failing one is then drawn in the visible board's place.
- **Options for the name** *(Claude, proposed)*:
  - **Test boards** (recommended): "Your code must also pass 3 test boards."
    It's the vocabulary of real testing, and it doesn't suggest a trick.
  - **Hidden tests:** closest to the autograder term, but it keeps "hidden".
  - **Variations:** plain, and also a chess term (an alternative line of
    play), but it teaches nothing about programming.
- **Options for the goal seeming to move** *(Claude, proposed)*:
  - Show the test boards before a run: small previews in the Challenge panel.
  - Show every board's result as a row (your board ✓, test 1 ✗, …), so a
    failure reads as another board, not the same one changing.
  - Both.
- **Decided** *(Designer, 2026-09-26)*:
  - **Hidden goal.** No flag is drawn. The squares where the goal might be
    are marked **?**. The code runs once for each possible spot and must
    find the goal every time. Afterwards each spot shows ✓ or ✗, and any
    spot's run can be replayed. The reason to ask `at_goal()` instead of
    counting is plain from the start, and nothing seems to move.
  - **No "hidden board" wording** anywhere the player reads it. The lesson,
    goals and outcome describe it plainly, e.g. "the goal could be on any ?
    square", "found the goal from 3 of 4 spots".
  - **Chess feint terms** (Decoy, Deflection) go in level titles and flavour
    only. "Trap" is kept for Chapter 9's traps, which raise exceptions.
- **Plan** *(Claude)*:
  - The engine keeps its general mechanism (`variants`). A level can say the
    goal is hidden. Its description then lists the candidate squares instead
    of the goal, and a run reports every board's outcome, not just the first
    failure.
  - The board draws the ? squares and each spot's ✓ or ✗. Clicking a spot
    replays that run.
  - Hidden Corridors gets a rewritten brief, lesson, hints and note. The
    spoiler parts are written blind again.
  - `ARCHITECTURE.md` and `M2.md` are updated to match.

## Session 5 — 2026-09-27 · M3.1 play-test (`m3-1-toolkit`, PR #8)

### QA-017 · Pits are too much like walls · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `15a0499` (2026-09-27); awaiting the designer's retest (steps
  under **Retest**).
  - A chaser whose step lands on an open pit falls in and is gone. The
    console says "The chaser fell into the pit on …".
  - Planks lie on the board and are picked up by walking over them. The
    console says how many the pawn carries. `pawn.bridge()` lays one over
    the pit ahead, and the board draws the plank over it. With no plank, or
    no open pit ahead, it's an error.
  - Stepping Stones is reworked around a plank. **Pitfall** is a new
    Testing-ground level (the last in the list).
  - Deferred: a general inventory for carried items (planks now, keys
    later), to be done when a second item arrives.
- **Retest:**
  - Testing ground → Stepping Stones:
    - The board shows the trench of pits and a plank.
    - The Challenge panel's Obstacles section explains pits and bridging.
    - Walking into a pit still reads "Lost".
    - `pawn.bridge()` with no plank, or with no pit ahead, is an error that
      says why.
    - Pick up the plank (the console says so), bridge a pit (a plank
      appears over it) and walk across.
  - Testing ground → Pitfall:
    - The Obstacles section says a chaser doesn't see pits.
    - Lure the chaser into a pit. It disappears, the console says it fell,
      and the way is clear.
  - Hovering an open pit says it's a pit, not that it's bridged.
- **Area:** pits (M3.1 step 1); Testing ground 2, Stepping Stones
- **Observed** *(Designer, 2026-09-27)*: it's not clear how a pit differs
  from a wall here. Both stop the code, and both let you run again.
- **Asked** *(Designer, 2026-09-27)*:
  - What makes them structurally different?
  - Can a pit be hopped over?
  - Can something be built to go over a pit, rather than around it?
  - Pits need better differentiation to be worth much. If they're worth
    anything, it's as a problem like a wall that has different ways to get
    past it.
- **Answer** *(Claude)*: today, almost nothing sets them apart.
  - **A wall** is a bump. The move never happens, the pawn stays where it
    was, and the run ends as an error ("Python stopped", with a traceback).
  - **A pit** is a loss. The pawn steps in, and the run ends as "Lost".
  - That error/loss difference is the only one. Nothing can jump a pit or
    cross it, and chasers avoid pits just as they avoid walls. So in play,
    a pit is a wall with a different message.
- **Decided** *(Designer, 2026-09-27)*: fix it in PR #8 in two ways:
  - **Pits swallow enemies.**
  - **Planks bridge pits.**
  - Not chosen: jumping (a knight's move, better kept for the knight tier),
    and hidden pits (they need sensing, from Chapter 4).
- **Plan** *(Claude)*:
  - **Swallowing:**
    - A chaser no longer avoids pits. If its step lands on one, it falls in
      and is gone. The console says so, and it no longer counts as an enemy.
    - Walls still hold a chaser, so luring one into a pit is a new tactic.
    - Patrols keep their fixed routes, which never cross a pit.
  - **Planks:**
    - A new `plank` tile, picked up by walking over it. The console says
      how many the pawn now carries. A level can also hand some out at the
      start (`start: {planks: 1}`).
    - `pawn.bridge()`, a new ability, lays a plank over the pit ahead. It's
      an action, so it costs a tick. The pit becomes floor, for enemies too.
    - With no plank, or no pit ahead, it's an error, as bumping a wall is.
    - Walls can't be bridged.
  - **Levels:**
    - Stepping Stones is reworked: a row of pits cuts the goal off, and a
      plank lies off to one side.
    - A new Testing-ground level, **Pitfall**: a chaser guards the way, and
      pits are the way to be rid of it.
  - The Obstacles text explains both rules.

### QA-018 · The idiomatic solution can be copied for three stars · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `120930a` (2026-09-27); awaiting the designer's retest (steps
  under **Retest**).
  - The third star is now "No hints or solution seen". A run that misses it
    says why: "(you looked at the solution)", "(you opened 2 hints)", or
    both.
  - When seeing the solution would cost the star, Compare asks first in
    the Challenge panel ("Show it" / "Not yet"). From the outcome card, it
    opens the panel at the question. With nothing to lose (three stars
    already, a hint open, or the solution seen before), it opens straight
    away.
  - "Show me a solution" counts as seeing it. Best stars are never taken
    back.
- **Retest:**
  - Solve a Testing-ground level with one line over par (two stars), then
    press Compare on the outcome card. The Challenge panel asks first.
    "Not yet" keeps the solution closed; "Show it" opens it.
  - Run the idiomatic solution. It's solved with two stars, and the third
    says "(you looked at the solution)".
  - Press Compare again. It opens straight away.
  - On a level already solved with three stars, Compare opens straight
    away, and the level keeps its three stars.
  - The Challenge panel's Stars section says "Solve it without opening a
    hint or seeing the solution."
- **Area:** stars and the solution comparison (M2)
- **Observed** *(Designer, 2026-09-27)*: viewing the idiomatic solution
  doesn't count against the no-hints star. So a player can view it, write
  the code exactly as shown, and earn three stars.
- **Wanted** *(Designer, 2026-09-27)*: viewing the idiomatic solution should
  leave you at two stars at most, the same as opening a hint.
- **Plan** *(Claude)*:
  - The third star becomes "no hints and no solution seen".
    - The UI tells the engine whether the solution was seen, as it does
      for hints.
    - A run that misses the star says why: the hints opened, the solution
      seen, or both.
  - A new progress flag records that the solution was seen. Opening the
    comparison sets it, and so does "Show me a solution".
  - Opening the comparison would give up the star, so it asks first, inside
    the Challenge panel, the way "Show me a solution" does. When the level
    already has three stars, there's nothing to lose, and it opens straight
    away.
  - Best stars are never taken back. A level solved with three stars keeps
    them after its solution is viewed.

### QA-019 · Pursuit's lesson snippet has no chaser in it · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `e3e7a76` (2026-09-27); awaiting the designer's retest (steps
  under **Retest**).
  - A level can give its lesson a board of its own (`lesson_board`).
  - Pursuit's lesson has two snippets on a board with a chaser straight
    ahead and a wall between. Turning on the spot, the chaser gets no
    closer. Stepping aside, it slides round the wall.
  - Pitfall's snippet has a pit between the pawn and a chaser. Two waits,
    and it falls in.
  - Snippets show the game's messages under their output, and a snippet
    that ends in a loss reads "Lost".
  - Other obstacle lessons (The Sentry's Round, Clockwork, Portcullis, The
    Capture) still use the plain board. They can get boards of their own
    if wanted.
- **Retest:**
  - Testing ground → Pursuit, Learn tab. Each snippet's board shows the
    chaser and the wall. Run the first: the pawn turns, and the chaser
    stays behind the wall. Run the second: the chaser moves round the wall
    toward the pawn, step by step.
  - Testing ground → Pitfall, Learn tab. Run the snippet: the chaser steps
    into the pit and disappears. Under the snippet, "The chaser fell into
    the pit on c2." appears before the printed line.
- **Decided** *(Designer, 2026-09-27)*: yes. As new obstacles or
  interactions are introduced, they're shown in the sample code. The rule
  is in `CLAUDE.md`.
- **Extended** in `6d25779`: every Testing-ground lesson that brings in
  something new has a lesson board and snippets that show it at work:
  - **Stepping Stones:** a long move falls into a pit (Lost); a plank
    bridges it.
  - **Checkpoints:** a waypoint ticked off in the middle of a move.
  - **The Sentry's Round:** stepping out too soon is caught (Lost); waiting
    lets the patrol pass.
  - **Clockwork:** a loop winds the patrol two steps, and the same prints
    copied out wind it three.
  - **Portcullis:** arriving early bumps the shut gate; waiting gets
    through.
  - **The Toll:** collect two gems, then answer the guard.
  - **The Capture:** take one enemy; trying the armoured one is an error.
  - A snippet can be marked meant to lose (`python run lost`), as one can
    be marked meant to fail.
- **Retest (extension):** on each of those lessons' Learn tabs, the
  snippet's board shows the obstacle, and running it shows it at work.

- **Area:** lesson snippets (M1), Testing ground 5 (Pursuit)
- **Observed** *(Designer, 2026-09-27)*: Pursuit's sample code doesn't make
  any sense. It should show the chaser at work as the code runs.
- **Cause** *(Claude)*: every lesson snippet runs on the same small, empty
  board. Pursuit's snippet just walks the pawn about. Pitfall's is worse: it
  prints "The chaser took two steps" on a board with no chaser.
- **Plan** *(Claude)*:
  - A level can give its lesson a board (`lesson_board`: map, legend,
    enemies, start). The level checker validates it like the level's own
    map. Levels without one keep the plain board.
  - Pursuit and Pitfall get boards with a chaser, and snippets that show it
    moving: for Pursuit, stepping toward the pawn and held by a wall; for
    Pitfall, falling into a pit.
  - Snippets show the game's messages (e.g. "The chaser fell into the pit")
    under their output, as the level's console does. A snippet that ends
    in a loss reads "Lost", not "Python stopped".

### QA-020 · `range()` isn't well explained in Clockwork's lesson · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `1c19fa3` (2026-09-27); awaiting the designer's retest.
- **Retest:** Testing ground → Clockwork, Learn tab. It's three steps now:
  - `range(3)` and the numbers it hands the loop, printed round by round.
  - A loop of moves: the pawn walks three squares, and the clockwork
    patrol takes two steps.
  - The same moves copied out: the patrol takes three.
- **Area:** Testing ground 6 (Clockwork), its lesson
- **Observed** *(Designer, 2026-09-27)*: `range()` isn't well explained in
  this lesson.
- **See also** QA-021, the same level's patrol.
- **Cause** *(Claude)*: the lesson gives `range(3)` half a sentence ("counts
  0, 1, 2"). It doesn't say where the numbers stop, what the loop variable
  holds, or that the repeated lines can be moves.
- **Plan** *(Claude)*: rewrite the lesson in three steps:
  1. What `range(3)` hands the loop: 0, 1 and 2, one per round, starting at
     0 and stopping just before 3, so "three rounds". Each round, the loop
     variable holds that round's number (printed).
  2. A loop of moves: the pawn walks three squares, but the loop is only
     two lines of code, so the clockwork patrol takes two steps.
  3. The same moves copied out: three new lines, three steps.

### QA-021 · Clockwork's patrol seems to stop at a5 instead of turning back · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `16bb3ee` (2026-09-27); awaiting the designer's retest (steps
  under **Retest**).
  - A clockwork enemy's gear badge counts its steps: ⚙ 0, ⚙ 1, ⚙ 2… While
    a loop repeats lines, the count stops, and so does the patrol. A
    clockwork timed gate's badge counts the same way ("⚙ 2 · every 3").
  - The Obstacles text for a new-line patrol adds: "While your code only
    repeats lines that have already run, it stands still." The lesson says
    it too.
  - The same commit fixes a slip in QA-020: the lesson's copied-out moves
    matched Chapter 1 level 1's reference solution word for word. The
    bundle check caught it. Each copied line now names its round in a
    comment.
- **Decided** *(Designer, 2026-09-27)*: show it with a count on the gear,
  and say it in words. (Not chosen: moving the patrol's start.)
- **Retest:**
  - Testing ground → Clockwork. Before running, the patrol's badge reads
    ⚙ 0.
  - Run code with a loop. The count goes up only on lines that run for the
    first time, and stays put, with the patrol, while the loop repeats.
  - The Obstacles section says it stands still while your code only
    repeats lines.
  - On the Learn tab, the second snippet shows the count stopping at 2.
- **Area:** clockwork obstacles (M3.1 step 4), Testing ground 6 (Clockwork)
- **Observed** *(Designer, 2026-09-27)*: the patrol stops once it reaches a5,
  instead of turning back and carrying on with its patrol.
- **Answer** *(Claude)*: it isn't a route bug, but it clearly doesn't read
  as intended.
  - Checked with the engine: nine new lines of code take it d5 → e5 → a5
    and back to e5, turning at both ends.
  - A clockwork patrol only steps when a line runs for the first time. A
    loop repeats old lines, so once the code runs no new ones, it stands
    still.
  - A five-line program gives it five steps, and five steps from d5 end
    exactly on a5. So it looks as if it stopped at the end of its route.
  - Nothing on the board shows that it's waiting for a new line. The
    Obstacles text says what moves it, but not that it stands still
    otherwise.


### QA-022 · Is The Toll teaching variables? · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `fc26f1a` (2026-09-27); awaiting the designer's retest.
  - The lesson snippet prints the answer directly (`print(2)`), with no
    variable, and the text says where to stand.
  - Counting gems in a variable is noted in `docs/M3/M3.md` as an idea for
    Chapter 2's level specs.
- **Decided** *(Designer, 2026-09-27)*: drop the variable, and keep the level
  about its two mechanics.
- **Retest:** Testing ground → The Toll, Learn tab. The snippet collects two
  gems, prints 2 next to the gate, and walks through. Nothing mentions
  variables.

- **Area:** Testing ground 8 (The Toll), its lesson
- **Asked** *(Designer, 2026-09-27)*: is The Toll supposed to teach creating
  variables? Neither the lesson nor the Challenge information makes it
  clear.
- **Answer** *(Claude)*: no. It's a Testing-ground level for two mechanics,
  collecting gems and a guard who asks a question.
  - Printing the answer directly passes the guard; no variable is needed.
  - The Trains line and the goals don't mention variables.
  - The confusion came from the lesson snippet written for QA-019
    (`gems = 2`, then `print(gems)`). It brings in a variable with no
    explanation.
  - Variables belong to Chapter 2 (M3.2), where counting gems in a variable
    fits naturally.


### QA-023 · The Toll teaches nothing that level 1.4 didn't · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `656ab0f` (2026-09-27); awaiting the designer's retest.
  - The Toll's Trains line and brief now say it's a demo of two mechanics
    that teaches nothing beyond level 1.4, and that both come into their
    own later, when the code has to work the answer out as it runs.
- **Decided** *(Designer, 2026-09-27)*: keep it as a demo, and say so.
  - Not chosen: an answer that varies between boards (`print(pawn.gems)`),
    or removing the level.
  - The idea that makes a question guard worth having is in `docs/M3/M3.md`
    for Chapter 2: an answer that can't be known ahead of time.
- **Retest:** Testing ground → The Toll. The level list and the Challenge
  panel say it's a demo with nothing new to learn.

- **Area:** gems and guards with a question (M3.1 steps 2-3), Testing ground
  8 (The Toll)
- **Observed** *(Designer, 2026-09-27)*: after QA-022, it's not clear what
  the gems are for, or what The Toll teaches that level 1.4 (the guard's
  gate) didn't.
- **Answer** *(Claude)*: nothing new.
  - The gems are waypoints you count, and the guard's question is 1.4's
    passphrase, worked out by counting on the board before writing any
    code.
  - A question only differs from a passphrase when its answer can't be
    known ahead of time, so the program has to find it out as it runs. On
    one fixed board, you can always count by eye.
  - This is the same kind of gap as QA-017 (pits were walls with a
    different message).


### QA-024 · Portcullis: a gate that shuts on the pawn should crush it · Verified

- **Verified** *(Designer, 2026-09-27)*: tested, checks out.
- **Fixed** in `bc8c4b1` (2026-09-27); awaiting the designer's retest (steps
  under **Retest**).
  - A timed gate is open for its first `open` ticks (default 2) of every
    `every`, starting open. Its badge reads "2 of 3".
  - Anything under a shut gate after a tick is crushed: the pawn loses the
    run ("crushed by the gate on …"), and a chaser is gone. Walking into a
    shut gate still bumps, like a wall.
  - Portcullis is regenerated for the new timing: new par, and new hints,
    written blind as before. Its lesson shows a bump, a crush and a clean
    pass.
- **Decided** *(Designer, 2026-09-27)*:
  - A level sets how long a gate stays open, 2 ticks by default.
  - A shutting gate crushes enemies too.
- **Retest:**
  - Testing ground → Portcullis. The gates' badges and the Obstacles text
    say how long each is open and that it crushes.
  - Walk straight through: the run is lost, crushed.
  - Walk into a shut gate: a bump, as before.
  - Arrive at each gate as it opens and step out the next tick to get
    through.
  - Learn tab: the three snippets show a bump, a crush and a clean pass.

- **Area:** timed gates (M3.1 step 3), Testing ground 7 (Portcullis)
- **Asked** *(Designer, 2026-09-27)*: can the gate open before the move and
  close after it, so that a pawn on the gate square at any time the gate is
  shut is lost?
- **Answer** *(Claude)*: yes, with one catch.
  - Today a timed gate is open for a single tick of each cycle ("every 3" is
    open on ticks 0, 3, 6, …).
  - Stepping onto the gate square takes a tick, and stepping off takes
    another. So a one-tick opening would always shut with the pawn on it.
  - For the rule to work, a gate has to stay open long enough to pass
    through: at least two ticks.

## Session 6 — 2026-09-29 · Testing-ground hints (`tg-hints`, PR #10)

The designer's answer to PR #8's question: are the Testing-ground hints good
enough, or should they be rewritten?

### QA-025 · Stepping Stones: hint 2 gives too much away · Verified

- **Verified** *(Designer, 2026-10-07)*: retested thoroughly and approved.
- **Fixed** in `05221bc` (2026-09-29).
  - Hint 2 only explains the plank: walk over it to pick it up, and lay it
    over a pit as a bridge you can walk on. It has no code.
  - Hint 3 shows the code for bridging (`pawn.bridge()`, then
    `pawn.move()`) instead of the first lines of the route.
  - Hint 1, the reference solution and par are unchanged.
- **Retest:** Testing ground → Stepping Stones. Open hints 2 and 3: hint 2
  explains, and hint 3 shows the code.

- **Area:** Testing ground 2 (Stepping Stones), its hints
- **Observed** *(Designer, 2026-09-29)*: hint 2 is a little on the nose.
- **Wanted** *(Designer, 2026-09-29)*: hint 2 could just explain that the
  plank can be used to build a bridge over pits. The code for building the
  bridge could then come in hint 3.


### QA-026 · The Sentry's Round turns, in the level that brings in `wait()` · Verified

- **Verified** *(Designer, 2026-10-07)*: retested thoroughly and approved.
- **Fixed** in `03c75c5` (2026-09-29), with a level test in `b9f4034`.
  - `scripts/solve.py` now weighs a solution by lines, then turns. Among
    the shortest programs it takes the one that turns least, so idle ticks
    go to `wait()`.
  - The Sentry's Round is regenerated. Par is still 3, and the reference
    and hint 3 wait instead of turning.
  - The fix changed three references: this one, Pursuit (QA-027) and
    Portcullis (QA-028). The other Testing-ground levels already turned
    only where they had to.
  - New level test: where `wait()` is unlocked, a reference never turns
    more than it needs to between one step and the next, and never after
    its last step.
- **Retest:** Testing ground → The Sentry's Round. Hint 3 uses `wait()`,
  with no turns. After solving, the solution in the comparison waits too.

- **Area:** Testing ground 4 (The Sentry's Round), its reference solution and
  hint 3; `scripts/solve.py`
- **Observed** *(Designer, 2026-09-29)*: the idiomatic solution uses
  `turn_left()` and `turn_right()`, and so does hint 3. That feels odd in the
  level where `wait()` is introduced.
- **Cause** *(Claude)*:
  - Hint 3 on the M3.1 levels is "One way to start:" plus the first lines
    of the reference solution, and `scripts/solve.py` finds the reference.
  - A turn spends a tick just like `wait()`. The search only counted lines,
    and it tried turns before `wait()`, so it passed time by turning away
    and back.


### QA-027 · Pursuit: hint 3 turns on the spot · Verified

- **Verified** *(Designer, 2026-10-07)*: retested thoroughly and approved.
- **Fixed** in `c522931` (2026-09-29).
  - `wait()` is unlocked. The reference takes the same route as before, but
    waits one tick where it spun for two, so par goes from 5 to 4.
  - Hint 3 is regenerated, and it waits. Hints 1 and 2 are unchanged.
  - The lesson's first snippet waits two ticks instead of turning on the
    spot.
- **Decided** *(Designer, 2026-09-29)*: unlock `wait()` in Pursuit, and
  accept par 4.
  - Not chosen: keep Pursuit without `wait()`, and reword hint 3 to explain
    turning on the spot.
- **Retest:** Testing ground → Pursuit.
  - The Challenge panel lists `wait()`, and par is 4.
  - Hint 3 uses `wait()`.
  - Learn tab: the first snippet waits two ticks, and the chaser stays
    behind its wall.

- **Area:** Testing ground 5 (Pursuit), its reference solution and hint 3
- **Observed** *(Designer, 2026-09-29)*: hint 3 is another odd one, with
  `turn_left()` and `turn_right()` in it. Hints 1 and 2 are good.
- **Cause** *(Claude)*: the same as QA-026. Pursuit has no `wait()`, so
  turning away and back is the only way it can pass time.


### QA-028 · Portcullis: hint 3 starts oddly, and the gates' cycle could be a hint · Verified

- **Verified** *(Designer, 2026-10-07)*: retested thoroughly and approved.
- **Fixed** in `9721bc1` (2026-09-29).
  - Hint 2 ends with the designer's reminder: "Don't forget: the gates keep
    cycling on every tick, so time your loops carefully!" ("run for every
    tick" became "keep cycling on every tick".)
  - The reference is regenerated with the QA-026 search, and its longest
    run of waits is a `for` loop. Par goes from 8 to 7.
  - Hint 3 is regenerated from it, and it only waits: no turns, and the
    pawn never faces the edge. The note says a loop does the longest wait.
- **Decided** *(Designer, 2026-09-29)*: the reference uses the loop, par 7.
  - Not chosen: one `wait()` per line, par 8.
- **Retest:** Testing ground → Portcullis.
  - Hint 2 ends with the reminder.
  - Hint 3 only waits.
  - Par is 7. After solving, the comparison's solution uses a loop.

- **Area:** Testing ground 7 (Portcullis), its hints
- **Observed** *(Designer, 2026-09-29)*: basically fine, except the weird
  "One way to start" hint, which has you run your pawn into a wall.
- **Wanted** *(Designer, 2026-09-29)*: if the gates run on loops, mention it
  in a hint, e.g. "Don't forget, gates run for every tick, so time your loops
  carefully!"
- **Cause** *(Claude)*: the same as QA-026. The reference passed time with
  turns, so its opening lines turned the pawn toward the edge of the board.

## Session 7 — 2026-09-30 · M3.2 play-test (`m3-2-chapter-2`, PR #12)

### QA-029 · Signposts on 2.1 and 2.2 teach nothing · Verified

(The designer filed this as QA-025, which was taken, so it's QA-029.)

- **Verified** *(Designer, 2026-09-30)*: all of that looks good.
- **Fixed** in `2d7ceec` (2026-09-30); awaiting the designer's retest.
  - **2.1:**
    - The signpost is gone.
    - The one rule is "Your code may contain only one number, written
      once" (`max_numbers: 1`), plus the 10-line limit.
    - Par 8, as before.
  - **2.2** brings in `squares_ahead()` and does `+`, `-` and `*` on what the
    pawn counts, on three boards:
    - Walk up the hall to the door, one square before its end, then twice
      as far along the gallery.
    - The halls differ, so the numbers can't be known ahead of time. Par 4.
    - Its lesson brings in counting together with the sums.
  - **2.3** is only about `//` now. Its lesson and second hint changed.
  - `max_numbers` replaces the two signpost rules, which are removed from
    the engine. Signposts as tiles are unchanged.
  - References, wrong attempts and third hints were regenerated blind.
- **Decided** *(Designer, 2026-09-30)*:
  - 2.1's rule: only one number, written once. That's the designer's "write
    the number once", with the loophole closed: each stretch could otherwise
    be a different sum.
  - 2.2: count, then do the sums.
  - Not chosen: 2.1 with "each number only once"; 2.2 built on one number
    with a rule.
- **Retest:**
  - **2.1:** no signpost, and the Challenge panel lists the one-number rule.
    Writing the number twice, or two different numbers, gets a message
    that says why.
  - **2.2:**
    - Three board tabs, and the Codex marks `squares_ahead` as New.
    - The lesson counts, then does sums.
    - Numbers typed for board 1 fail on another board.
  - **2.3:** the lesson is about `/` and `//`, and `squares_ahead` isn't New
    any more.

- **Area:** 2.1 The Surveyor's Road and 2.2 Doing the Sums: their signposts
  and the "numbers must come from the signposts" rule
- **Observed** *(Designer, 2026-09-30)*:
  - **2.1:** why is there a signpost? There's no information to be gleaned
    from it. It feels like a red herring, and makes the challenge less
    clear. The rule to write the number only once is enough to teach how
    to assign a variable.
  - **2.2:** there are no numbers on the signpost, and no obvious function
    to read it. Signs are fine, but this isn't teaching the skill it claims
    to.
- **Why** *(Claude)*:
  - The numbers were there, but only in the Challenge panel's signpost
    quotes and in a hover tooltip on the sign. Nothing on the board shows
    them.
  - Even when found, they tell you nothing the board doesn't already show:
    you can count the squares. So "numbers must come from the signposts" is
    an arbitrary rule, not a reason to do the sums in code. It's the same
    gap as QA-023: code only needs to work something out when the answer
    can't be known ahead of time.


### QA-030 · 2.4: a typo in the guard's answer, and the guard only says "Wrong!" · Verified

- **Verified** *(Designer, 2026-09-30)*: all of that looks good.
- **Fixed** in `3afd893` (2026-09-30); awaiting the designer's retest.
  - 2.4 and 2.6 start with the comment `# Tell the guard "I walked X
    squares."`, to copy from instead of retyping.
  - A guard who asks a question now answers a wrong line one of two ways:
    - the answer's words with a different number: "Do you not know how to
      count!?"
    - anything else, such as a typo: "I can't understand you!", with a
      pointer to say it exactly the way the question shows
  - It used to say "Wrong!" every time. The Testing ground's The Toll gets
    the same replies.
  - 2.4's lesson now shows the miscount reply before the right answer.
- **Retest:**
  - 2.4: the editor starts with the comment.
  - Print the sentence with a wrong number, then with a typo, next to the
    gate. Each gets its own reply in the console.
  - The Learn tab's guard snippet shows "Do you not know how to count!?".

- **Area:** 2.4 Halt! (and 2.6, which has the same guard), and guard replies
- **Observed** *(Designer, 2026-09-30)*: the f-string seemed to print
  correctly and the count was right, but the guard refused. The cause was a
  typo in the sentence. The guard's only reply was "Wrong!".
- **Wanted** *(Designer, 2026-09-30)*:
  - Put the guard's sentence in the code as a comment, e.g. Tell the guard
    "I walked X steps.", so it can be copied without typos.
  - Better guard feedback in the console: "Do you not know how to count!?"
    for a calculation error, and "I can't understand you!" for a typo.



### QA-031 · The wait's second remainder is unnecessary · Verified

- **Verified** *(Designer, 2026-09-30)*: all of that looks good.
- **Fixed** in `7bc114e` (2026-09-30); awaiting the designer's retest.
  - 2.5's and 2.6's reference solutions take the remainder once. Their
    third hints quote the new line.
  - 2.5's solution note says why a whole extra cycle is fine.
  - The generator now accepts any wait that gets through on each board,
    not just the shortest.
- **Retest:** 2.5 and 2.6: hint 3 and the solution after solving have one
  `%` in the wait. Both still solve every board.

- **Area:** 2.5 Keeping Time and 2.6 The Gauntlet: the reference solution
  and hint 3
- **Observed** *(Designer, 2026-09-30)*: the second remainder operator seems
  unnecessary; taking the remainder again gives the same result. It's an
  extra bit of code that muddles both the hint and the idiomatic solution.
- **Why** *(Claude)*:
  - Without it, a pawn that would arrive exactly as the gate opens waits
    a whole cycle instead of none. That's harmless, since the gate opens
    again, so the simpler expression works on every board.
  - The generator only kept the outer remainder because it looked for the
    shortest wait on each board.


### QA-032 · Several boards are hard to follow · Verified

- **Verified** *(Designer, 2026-09-30)*: all of that looks good.
- **Fixed** in `22ff6bf` (2026-09-30); awaiting the designer's retest.
  - The board on show is large, and the level's other boards sit small
    beside it, in the space narrow boards leave (below it on narrow
    windows).
  - **Before a run:** "Board 1 of 3. Your code has to work on every board.",
    with every other board visible as it starts.
  - **After a run:** the first board that failed is on show and replays.
    Each small board shows how it ended, with ✓ or ✗ (a crushed or caught
    pawn shows as lost).
  - Clicking a small board puts it on show, and replays it after a run.
  - The hidden-goal levels (the ? squares) keep their row of buttons.
  - The board area no longer shrinks under the controls and outcome, so a
    tall board can't overlap the playback bar.
- **Decided** *(Designer, 2026-09-30)*: a main board plus small boards
  beside it. The small ones show how each board ended; they don't play
  along.
  - Not chosen: small boards that play along, playing each board in turn,
    or all boards side by side.
- **Retest:**
  - 2.3 (or any multi-board level): before running, the caption and the
    small boards. Click one to put it on show.
  - Run code that works on some boards but not others: the failing board
    is on show, and the small boards show ✓ and ✗.
  - Click a ✓ board to replay it.
  - 2.5: the tall corridor fits above the playback controls.

- **Area:** the board tabs on levels with other boards (2.2 to 2.6)
- **Observed** *(Designer, 2026-09-30)*: the idea of multiple boards is
  great, but the display makes it hard to understand for someone who
  didn't work on the project.
- **Ideas** *(Designer, 2026-09-30)*:
  - Run all the boards in succession automatically, to show why the code
    failed on some but worked on others.
  - All boards visible at once, though that takes a lot of screen space.
  - Or use the negative space: a main board front and centre, and the
    other boards smaller off to the side, where they can be selected.


## Session 8 — 2026-09-30 · M3.3 play-test (`m3-3-chapter-3`, PR #13)

No findings. *(Designer, 2026-09-30)*: "that was a very good set of
levels." The designer called Chapter 3 feature-complete, which started the
pre-merge pass.

The pass reworded two older error messages to name types the beginner way.
The designer skipped their retest *(Designer, 2026-09-30)*: unit tests check the exact wording.

## Session 9 — 2026-10-02 · M3.4 play-test (`m3-4-chapter-4`, PR #14)

The designer played all six Chapter 4 levels.

- **QA-033 · Autocomplete leaves the cursor inside the brackets** *(Designer, 2026-10-02)*
  - They prefer the cursor after the closing bracket, outside the call.
  - **Fixed:** Tab now puts the cursor after `()`. A call that takes an
    argument needs one Left arrow to get back inside. The e2e check that
    asserted the old position now asserts the new one.
- **QA-034 · 4.1 True or False: "the hall" is ambiguous** *(Designer, 2026-10-02)*
  - The guards' questions don't say whether the hall's length is counted
    before or after the turn. It only worked once they realised it meant
    the stretch before the turn.
  - They suggested `#Gate 1:` / `#Gate 2:` comments in the code, or showing
    the question in the console before the answer.
  - **Fixed (wording):** the brief now says the hall is the stretch walked
    before the turn and to count it before leaving; the guards open with
    "Gate 1." / "Gate 2." and say "before your turn" / "that same hall".
    Level regenerated; the reference is unchanged.
  - **Not done:** starter-code comments or echoing the question to the
    console. Say if the wording isn't enough.
- **4.2:** no notes.
- **Notes, no action** *(Designer, 2026-10-02)*:
  - 4.3: solved without `else`, using a `while` loop and a nested `if`.
    Within par.
  - 4.4: solved a different way from the intended one, with `while`, still
    within par. `while` isn't taught yet, but they're fine with it being
    used.
  - 4.5 and 4.6: solved with `while` rather than `for`; a good general
    challenge. 4.6 was one program that worked on every board.
- **Idea, for the visual design pass** *(Designer, 2026-10-02)*: a red
  hatched line on the board along the squares an enemy piece threatens.
- **Idea, for the visual design pass** *(Designer, 2026-10-02)*: animate the
  rook moving to capture the pawn when it takes it.
- **Retest** *(Designer, 2026-10-02)*: skipped; the designer asked to merge
  after the pre-merge pass.

## Session 10 — 2026-10-02 · M3.5 play-test (`m3-5-chapter-5`, PR #15)

No findings. *(Designer, 2026-10-02)*: "chapter 5 is awesome." The designer
called Chapter 5 feature-complete, which started the pre-merge pass.

The pass changed nothing a player can see: the `/simplify` cleanups were in the
level generator, the lint's property check and the tests, and Chapter 5's
levels, solutions and lessons are byte for byte the same (sha256). The
designer asked to merge after the retest list.

## Session 11 — 2026-10-02 · M3.6 play-test (`m3-6-chapter-6`)

The designer played Chapter 6: "mostly excellent", with one note.

- **QA-035 · 6.6: nothing says that a `for` loop goes through `split()`'s pieces** *(Designer, 2026-10-02)*
  - 6.6 is a great challenge, but lists haven't been taught, so it isn't clear
    that `split()` on its own works as the thing a `for` loop goes through. The
    intended solution is out of reach without that. They suggested one more panel
    in the Learn portion.
  - **Fixed:** 6.6's lesson now has three panels. The first shows that `split()`
    gives back a list (the pieces in square brackets, and a list is a row of
    items picked by position). The second shows a `for` loop going through it one
    piece at a time. The third is the old one, on a piece's first character and
    the rest. 6.5's lesson also says the pieces come back as a list, so the idea
    starts a level earlier. Only the lessons changed: the levels, references and
    pars are the same.
- **Pre-merge pass** *(2026-10-02, after the designer called M3.6 feature-complete)*:
  - `/simplify` cleaned up the Codex's call finder (one parse per snippet, one
    branch for text methods in `help()`), the generators' shared pieces (`said`
    and the line budget now live in `levelgen.py`), and merged the signpost and
    rune blocks in the Challenge panel. Chapter 5 and 6's levels, solutions and
    lessons are byte for byte the same (sha256).
  - Eight e2e checks were added (all 194 pass): the six reference solves, the
    chapter list and mastery tag, the rune on the board (tooltip, Challenge panel,
    lighting up as it is read), the "not standing on a rune" message, the Codex's
    Text group and method hover, the pit snippet in 6.4, and QA-035's three panels.
  - One thing a player can notice: `help(len)` now shows the game's own entry,
    since `len` is in the Codex, instead of Python's. The e2e check for Python's
    own help now uses `abs`.

## Session 12 — 2026-10-03 · M3.7 step 2 (motion) play-test (`m3-7-look-and-feel`)

The designer ran step 2 with Animations on Full. Rook glitch: "looks great", don't touch.

- **QA-036 · Step 2's motion mostly didn't show** *(Designer, 2026-10-03)*
  - No cyan streak behind the hero or magenta one behind enemies; the rook jumped
    instead of sliding; no green ring or glowing goal on completion; the gate
    went from closed to open at once. The rune's green flash did show.
  - **Cause, two things.** (1) The dev server hadn't picked up the CSS edit, so the
    page had the new board code but the old styles; that is why the check I ran
    first looked fine (it only counted streak elements). (2) The rook's slide was
    cancelled by my own code: moving its element in the document (to draw it over
    the pawn) resets its transition.
  - **Fixed:** the rook is reordered first and the browser sees it there before it
    slides. Checked in headless Chrome with Animations on Full: the streak fades
    in and out, the rook's position moves through in-between values, the goal and
    a green ring animate on a solved run, and the gate has running transitions.
    If the page still looks unchanged, restart the dev server (`npx vite --force`)
    and hard-refresh.
- **QA-037 · The streak led the piece, like a beam** *(Designer, 2026-10-03)*
  - The hero's cyan streak and the enemies' magenta one appeared in full at the start of a move,
    ahead of the piece, and looked odd in width.
  - **Fixed:** the streak is now a comet tail: it is drawn out from the square the piece left at
    the pace the piece slides, so the piece is always its head and it never gets ahead. It is
    thinner, fades from nothing at the tail to its colour at the head, and fades away after the
    piece arrives. Enemies' is the same in magenta and a little thinner.
- **QA-038 · Multi-square moves, and a bolder trail** *(Designer, 2026-10-03)*
  - A pawn's hops are right as they are, since it only ever takes one step. When pieces with other
    movement come, `move()` with a number should be one smooth motion, as in chess. The trail
    could be bolder in opacity and width.
  - **Done:** for any piece but the pawn, a run of moves the same way is played as one slide to
    where it ends (`playableEvents` in `src/ui/motion.ts`, with tests); the pawn is unchanged.
    No level uses another piece yet, so it can't be seen in play until one does. The trail is
    wider (8 and 4.5, from 5 and 3) and more opaque (a faint tail from the start, a solid head).
- **QA-039 · The trail's fade** *(Designer, 2026-10-03)*
  - Asked for a gentler fade, back to front. I rubbed the trail out from its tail to the piece
    (`055d116`); the designer said it looked worse, so it was **reverted** (`git revert`).
    The trail fades all at once, as in QA-038. Revisit only if the designer asks.

## Session 13 — 2026-10-03 · M3.7 step 3 (chrome) play-test (`m3-7-look-and-feel`)

- **QA-040 · Clearing Chapter 6 gave no promotion** *(Designer, 2026-10-03)*
  - Chapter 6 was cleared, but earlier chapters weren't, and neither the ceremony nor the knight came.
  - **Cause:** I made the pawn tier's promotion wait for every chapter in the tier. Nothing is locked, so
    that held it back for anyone who plays out of order.
  - **Fixed:** the promotion is earned by clearing the tier's last chapter (Chapter 6's five core levels).
    The knight unlocks with it, and Lessons shows "watch again" on Chapter 6. The ceremony plays after the
    next solved run (any level) if it hasn't been shown yet, so a player who has already cleared Chapter 6
    can open it from Lessons now.
- **QA-041 · Changing the piece in Settings didn't change the start menu's piece** *(Designer, 2026-10-03)*
  - **Cause:** the start menu drew its piece once, when it opened.
  - **Fixed:** it follows Settings → Piece while it is open (the same way the boards do). An e2e check covers it.
- **Pre-merge pass** *(2026-10-03, after the designer called M3.7 feature-complete)*:
  - `/simplify` (four reviews) fixed: sprites are built once and copied (a wall, an enemy or the hero was rebuilt for every tile, board and
    thumbnail); the lost event names the enemy by its place in the level's list rather than by square, and enemies are drawn over the piece
    from the start, which removes the DOM reorder and forced reflow in the rook's capture; the board's facing is read from the previous state
    instead of kept twice; the "seen" record is one list of keys; the tier's last chapter is worked out once (`lastChapterOf`); `svg()` moved to
    `src/ui/svg.ts` and the icons use it; contrast maths is one file (`src/contrast.ts`) shared by the build check and the style guide; named
    menu entries in the voice; `complete-mock` became `complete-wrap`; a Lessons board that loads after leaving isn't built; dead options
    removed. Skipped on purpose: `pawnModel("high")` and `rookModel` options (the kept `design/` pages use them); the
    pawn-only slide rule in `motion.ts` (the designer's decision, for pieces that don't exist yet); skin choice inside the board; the route table;
    the promotion's timed jump; the light-theme filter list; lazy-loading the style guide.
  - Nine e2e checks were added for the look, chrome and motion (style guide and its colour strip; the promotion refused, shown, remembered and
    replayable; the knight on a level's board; the Run complete banner and the frame flicker; the trail, the beacon, the gate and the rook's
    slide under Full motion; plus step 4's keyboard checks). They caught a real bug in the style guide's colour strip (a lost backslash made every
    ratio NaN), fixed. Full e2e: 205/205.
  - What a player may notice: enemies are now drawn over the piece (only visible when they share a square); the record of what has been shown once
    changed shape, so a browser that has already seen the promotion or a crown will see each once more.

## Session 14 — 2026-10-07 · before M4 (`m4-0-plan`)

The designer retested the Testing-ground hint fixes and answered the questions left open before M4. M4's plan is `docs/M4/M4.md`.

- **QA-025 to QA-028** *(Designer, 2026-10-07)*: retested thoroughly and approved. All four are Verified.
- **The tick counter** (PR #8's question) *(Designer, 2026-10-07)*: the timed gate's badge ("2 of 4 · tick N") is fine for now. No
  separate counter on the board.
- **QA-042 · "Show me a solution" after three tries, hints or not** *(Designer, 2026-10-07)* · Verified
  - **Observed:** the offer only comes once every hint is open and three more runs have failed (M2).
  - **Wanted:** the solution is available after three tries, whether or not hints have been opened.
  - **Fixed** in `71353eb` (M4.0; `docs/M4/M4.md` has the details):
    - The third failed run of a level offers "Show me a solution…", with or without hints. A failed run is any run that
      doesn't solve the level, and replays don't count, as before.
    - The offer sits in the Challenge panel's Solution section, so a level with no hints gets it too. After the first failed
      run, a line there counts the runs left.
    - A failed run's outcome card offers "Need a hint?" while hints remain, and "Show me a solution…" once it's on offer, side
      by side.
    - Hints, the third star and "solved with help" don't change. A count saved under the old rule carries over.
    - vitest covers the rule. The M2 e2e checks for giving up now follow it.
  - **Verified** *(Designer, 2026-10-08)*: merged as PR #18 after the retest.
  - **Retest:**
    1. Pick a level you haven't played (or Settings → Reset progress), and fail it twice without opening a hint. Nothing is
       offered yet. After the first failure, the Challenge panel's Solution section counts the runs left.
    2. Fail it a third time. The outcome card shows "Need a hint?" and "Show me a solution…". Each opens the Challenge panel
       on its own button.
    3. "Not yet" cancels. "Show it" opens the comparison, and in Lessons the level reads "Solution seen", with no stars.
    4. Solve it afterwards: it counts, with two stars at most.
    5. Replay a failed run (back to the start, then to the end): it doesn't count again.
- **Sound comes in M4** *(Designer, 2026-10-07)*: a soundtrack (credited "Music by Karl Casey @ White Bat Audio") and sound
  effects, on and quiet by default, with a mute button (M4.1). The CRT scanlines stay under "Revisit later".
- **"References wait rather than spin" on every level** *(Designer, 2026-10-07)*. The level test from QA-026 skipped levels
  without `wait()`; now it runs on all of them.
  - A loop's last lap may end on the loop's own turn. Only one reference needed that: a Testing-ground loop whose lap ends
    turning, on a level whose only clock counts new lines.
  - All 45 levels pass, and no level or solution changed (`fd69616`).
- **Merged branches stay** *(Designer, 2026-10-07)*: unless there's a reason to delete them, keeping them does little harm.

---

## Session 15 — 2026-10-08 · M4.3 (`m4-3-editor-rules`)

Found while building the Rules and Hints tabs, not by the designer.

- **QA-043 · Editing a second field in the editor's properties dropped the first field's change** *(found 2026-10-08, M4.2's code)* · Fixed
  - **Observed:** in the Level tab, type a title, then click into Brief and type: the saved level has the brief and the old
    title. The same for planks, facing and abilities, a square's details (a sign's words, then a gate's question) and an
    enemy's settings. Reproduced on `main` before the fix.
  - **Cause:** a field changed the draft through the draft the panel was drawn from. The panel isn't redrawn while you type
    (so the cursor stays put), so a second field still held the draft from before the first change.
  - **Fixed** in M4.3 step 2: `ctx.change` takes an update of the draft *as it is now*, and every field uses it. The buttons
    that change which fields exist (remove a corner, remove an enemy, change an enemy's kind) rebuild the panel, which
    they didn't before, so a removed route corner is gone from its list at once.
  - **Retest:**
    1. Level tab: type a title, then a brief, then "what it trains". Leave and reopen the level: all three are there.
    2. Place a gate: type a passphrase, then a question; both are kept. Same with a patrol's clock, then "Loops round".
    3. Remove a route corner with its × button: it leaves the list immediately.

---

## Session 16 — 2026-10-22 · M4.3 step 5, automated (`m4-3-editor-rules`)

The autonomous run (`docs/WORKFLOW.md`): no designer play-test. Found by the orchestrator's screenshot pass and the
workers' reports; the e2e checks of WPs 5f and 5g stand in for the hand test.

- **QA-044 · Importing a level that carried a solution hid the notice that said so** *(found 2026-10-22, WP 5e's report)* · Fixed
  - **Observed:** the notice "its solution was left out" was written to My levels just before the page moved to the
    editor, so nobody could read it.
  - **Fixed:** such an import now stays on My levels, says "Added <file> to your levels. Its solution was left out…",
    and the level is in the list. An import with nothing left out opens the editor as before.
  - **Retest:** export a level with a kept solution, import the file: the notice shows and the level is listed; open it:
    the Rules tab says no solution is kept.
- **QA-045 · The Share dialog's "Download a .yaml file" stretched across the dialog** *(found 2026-10-22, screenshot)* · Fixed
  - **Fixed:** the button keeps its own width, as in the design sheet.

---

## Session 17 — 2026-11-15 · M4.4 Free Play, automated (`m4-4-free-play`)

The autonomous run: found by workers that drove the real app in headless Chrome from a journey script (two sizes, both
themes) and looked at screenshots. Part 1 covered the hub, Challenges, My levels, tags and filters, Test-play and
Shared with me; no console errors on any of them.

An item marked Fixed with only a **Plan** line was built as the plan says. Details worth knowing: only a real engine
refusal shows "has problems" on a My levels row (a crash or a hang shows nothing); the tag columns are 6rem and 8.5rem;
on a board with no level (the Sandbox, lesson snippets) errors and `help(pawn)` say "Here it knows…"; Settings → Piece
says "Knight · Charger"; on a wide window the Sandbox's editor fills the board's height with Run under it.

**M4.3's hand test** *(Designer, 2026-11-15)*: done on this branch's build (M4.3 plus Free Play), with the lists from
`docs/M4/M4.3.md` (Shared with me at its new place); "checked out", no findings. The designer's M4.4 findings, if any,
follow the automated ones.

- **QA-046 · A title over 60 characters makes a level the list can't tag, and nothing says why** *(found 2026-11-15, automated)* · Fixed
  - **Observed:** the editor's Title field takes any length. Past 60 characters the engine refuses the level (Problems
    says so in the editor), and My levels shows that row with no tier tag and no sign that the level is refused.
  - **Plan:** the Title field stops at the engine's limit; a row whose level the engine refuses says so in the list.
- **QA-047 · Free Play's pages have no gap under the top bar, and three heading styles** *(automated)* · Fixed
  - **Observed:** the `h1` on the hub, Challenges, My levels and Shared with me sits flush under the bar (Lessons has
    24px). The hub and Challenges headings are cyan display type in mixed case; My levels and Shared with me are plain
    white sans; Lessons is uppercase display.
  - **Plan:** one heading style and Lessons' top padding on every Free Play page (Sandbox and Skins to be measured).
- **QA-048 · "Open a link or code": the empty box, where the message shows, and the input's look** *(automated)* · Fixed
  - **Observed:** with the box empty, Open says "That isn't a link or code…"; the message appears below the filter row,
    away from the input, and doesn't visibly change on a second try; the input is a native grey box on the dark theme;
    Esc in the box opens Settings and leaves the form open.
  - **Plan:** "Paste a link or code first" for an empty box; the message directly under the input; the app's input
    style; Esc closes the form first.
- **QA-049 · The filter row shows over empty lists; no way to clear filters that match nothing** *(automated)* · Fixed
  - **Observed:** Tier, Difficulty and Sort show above "You haven't made a level yet", above an empty Shared with me and
    above a set with no challenges. "No levels match these filters." offers nothing to press. About 55px of empty space
    sits between the row and the list.
  - **Plan:** no filter row when a list has nothing in it; "Clear filters" beside the no-match message; a tighter gap.
- **QA-050 · My levels' tags jump about** *(automated)* · Fixed
  - **Observed:** tags are right-aligned beside the buttons, so their place shifts from row to row; the tier tag arrives
    about a second after the row (and reads "-" first after a reload), which shifts the layout; at 1000px the "edited"
    line wraps with an orphan.
  - **Plan:** a fixed place for the tags; space kept for the tier tag while the engine works it out; the date kept whole.
- **QA-051 · "Or start from a lesson level's board": a native select, and "Copy it" wraps under it** *(automated; older than M4.4)* · Fixed
  - **Plan:** the styled select the filters use; the button on the select's line.

Part 2 (Sandbox, Skins, the pointers, Save to the repo, unknown routes). The console was clean except where noted.

- **QA-052 · Reset progress leaves the knight chosen in Settings → Piece** *(automated)* · Fixed
  - **Observed:** wear the Charger, then Reset progress: the board and Skins fall back to the pawn, but the setting stays
    `knight`. Settings → Piece then shows the knight ticked and locked and the pawn unticked, and the knight comes back
    worn by itself when the tier is cleared again.
  - **Fixed:** Reset progress puts the piece back to the pawn, and an open Settings dialog shows the pawn ticked and
    the knight locked at once.
  - **Retest:** wear the Charger (Free Play → Skins), Settings → Reset progress: Settings → Piece shows the pawn.
- **QA-053 · Running empty or comment-only code throws in the page** *(automated)* · Fixed
  - **Observed:** in the Sandbox, Run with nothing (or only a comment): the status stays "Line –" and the console has
    `RangeError: Invalid line number 0` from the editor's active-line marker (the snippet player shared with lessons).
  - **Cause:** the engine reports line 0 for a run in which no line ran, and the editor's marker only checked the
    line wasn't past the end.
  - **Fixed:** no line is marked and the status reads "✓ Finished", in the Sandbox, lesson snippets and levels.
  - **Retest:** Sandbox, delete all the code, Run: "✓ Finished".
- **QA-054 · The Sandbox's editor has no Codex tooltips** *(automated)* · Fixed
  - **Observed:** hovering `move` shows nothing there; it does in a level and in a lesson snippet. `help()` works.
  - **Plan:** the Sandbox editor gets the same tooltips, for what the player has met.
- **QA-055 · Save to the repo: a stale solution file, a refused level saved silently, Esc, console noise** *(automated; dev only)* · Fixed
  - **Observed:** saving again after removing the kept solution leaves the old `drafts/<id>.py`; a draft the engine
    refuses is saved with no word about it; Esc on "Replace it?" opens Settings and leaves the question up; a replace
    logs two 409 errors in the console.
  - **Plan:** a save with no solution removes the old `.py` and says so; a refused draft is still saved (drafts are
    work in progress) but the status says the engine refuses it; Esc answers "Keep it"; no console errors on the way.
  - **Fixed** as planned. Esc answers "no" only on this confirm step; whether every in-page confirm step should do
    the same is open for the designer (today Esc there opens Settings).
  - **Retest:** keep a solution, Save to the repo, remove the solution, save again and replace: the status says the old
    `.py` was removed. Delete `drafts/` afterwards.
- **QA-056 · Unknown Free Play routes fall back to the start menu** *(automated)* · Fixed
  - **Observed:** `#/free/nonsense`, `#/free/` and `#/free/sandbox/extra` all show the start menu with the bad address
    left in the bar. (So do `#/nonsense` and `#/level/nonsense`, as before M4.4.)
  - **Fixed:** an unknown `#/free/…` goes to the hub, and extra path after a known section to that section; the
    address is corrected and Back still works.
- **QA-057 · Reset progress says it clears "the code you wrote" but keeps the Sandbox's** *(automated)* · Fixed
  - **Fixed:** Reset progress clears the Sandbox's code too; it shows its starting code again.
  - **Undone by QA-061** *(2026-11-16)*: the Sandbox now holds a board the player made, so Reset progress leaves
    it alone, as it leaves My levels, and the confirm step says so. The Sandbox has its own Start over.
- **QA-058 · The Sandbox's layout** *(automated)* · Fixed
  - **Observed:** at 1440 × 900 the board sits to the right under the editor and runs past the fold (its first rank and
    file letters cut); at 1000 × 800 the pawn's start row is below the fold; the line of abilities has no label and big
    gaps round it; while Python loads there is no board and no note, and Run is live. Errors say "In this level it
    knows…" where there is no level.
  - **Plan:** code and board side by side on a wide window, the board within the fold; "You can use: …" before the
    abilities; a loading note where the board will be; the Sandbox's wording for an ability it doesn't have.
- **QA-059 · The Skins page** *(automated)* · Fixed
  - **Observed:** no line saying what the page is; "Worn" and "Locked" are look-alike disabled buttons; on a fresh
    browser nothing on the page takes the Tab key, so a keyboard player can't reach a locked card's words; the gallery
    says "Charger" where Settings → Piece says "Knight".
  - **Plan:** an intro line; "Worn" and "Locked" as words with their own look, not disabled buttons; cards reachable
    by Tab; Settings → Piece names the skin as the gallery does ("Knight · Charger").
- **QA-060 · The promotion screen's Free Play link is below the fold** *(automated)* · Fixed
  - **Fixed:** in a window under 980px high the ceremony is drawn tighter (a smaller sun, less space), so the buttons
    and the link are in view at 1440 × 900 and 1000 × 800. Taller windows are unchanged.
  - **Retest:** replay the promotion from Lessons in a normal laptop window: the Free Play link shows without scrolling,
    and the ceremony still looks right.
- **QA-061 · The Sandbox is bare; the level editor is the better sandbox** *(Designer, 2026-11-15, hand test)* · Fixed, to retest
  - **Observed:** "kind of janky… very bare bones, only gives access to some of the features. The level editor
    currently works more effectively as a sandbox." (It is an empty 8 × 8 board, a code box and Run, with only the
    abilities of lesson levels already solved: decision 7 in `docs/M4/M4.4.md`, made without the designer.)
  - **Decided** *(Designer, 2026-11-15)*: **the Sandbox becomes the editor.** Free Play's Sandbox row opens a scratch
    level in the editor's test-play: paint what you like, write code against it, nothing to name or save. It replaces
    the separate Sandbox screen. To be built in a later QA package, not in this pass; until then the Sandbox stays as
    polished by QA-054 and QA-058.
  - **Spec** *(2026-11-16)*: `docs/M4/M4.4-QA-061.md`, on the branch `qa-061-sandbox-editor`.
  - **Fixed** *(2026-11-16)*: the Sandbox row opens a board of the player's own on the real level screen, with every
    ability on; "Change the board" opens the real editor on it. Nothing to name, save or publish. Four choices
    were made without the designer and wait for a yes or no ("As built" and "For the designer" in the spec):
    Reset progress leaves the Sandbox alone; errors say "In this level it knows" everywhere; the Sandbox shows no
    stars; there is no "Keep as one of my levels".
  - **Retest** (Free Play → Sandbox):
    1. It opens straight on a board with a code box: an 8 × 8, the piece bottom-left, a goal top-right. No Learn
       tab, no hints, no tier tag. The Challenge tab says what the Sandbox is and lists no stars.
    2. Write code that uses a late ability (a turn, a loop): it runs. Reload: the code is still there.
    3. Reach the goal: the card says so, shows no stars and no "Compare" button, and offers "Change the board".
    4. "Change the board": the editor, without title, brief, difficulty, Hints tab, Par, Share, Export or
       "← My levels". Paint a wall, press "Write code": the wall is on the level screen. My levels doesn't list it.
    5. In the editor's Level tab untick an ability, go back and call it: the error says "In this level it knows…".
    6. Erase the goal: Problems says so and "Write code" is off. Open Free Play → Sandbox again: it lands in the
       editor. Put a goal back: the level screen opens again.
    7. "Start over" asks first, says the code goes too, and gives back the empty 8 × 8 and the starting code.
    8. Settings → Reset progress: the question says your own levels and the Sandbox stay, and they do.
    9. The Free Play hub's Sandbox row reads "A board of your own to paint and code on" with the board's size.
- **QA-062 · In the editor, Undo stays off for a moment after painting** *(automated, 2026-11-16)* · Open, no change made
  - **Observed:** after painting a square, the toolbar's Undo (and the test-play button) stay greyed until the
    engine has answered, up to about 1.5 s. A player who paints and presses Undo at once finds it off. Seen in the
    Sandbox's editor; it is the editor's own behaviour, so My levels has it too. Ctrl+Z was not tried.
- **For the designer (no change made):**
  - Facing north, the worn Charger on a board is a narrow spire that looks little like the horse head on its card
    (which faces east). M3.7's approved design; say if it should change.
  - `import os` works in the Sandbox as in lesson snippets (it sees only Pyodide's own in-browser files).
  - The Difficulty filter lists only the keywords (`pass` … `while True:`), with no pips or numbers. A first-time
    player can't tell which is easiest from the select alone (the sort's "Easiest first" helps).
  - In greyscale the step-5 tag's text is a little dimmer than the others; it still reads by keyword and pips.

## Session 18 — 2026-11-17 · M4.5 The Last Rank, automated (`m4-5-last-rank`)

The autonomous run: one worker drove the real app in headless Edge over the filled set (the hub, the Challenges
list, the five challenge screens and a run on each; 1440×900 and 1000×700, both themes). It never opened a hint, a
solution or the comparison. Nobody has played the five yet: this round looked at the screens, not at whether the
puzzles are good. **Not reached** (the worker ran out of room): the light theme at 1000×700 was measured but not
looked at; a wrong attempt at 1000×700; Animations full during a run.

- **QA-063 · A solved challenge's card is wider than the board's column, and its way on is cut off** *(automated)* · Fixed, to retest
  - **Observed:** at 1440×900, after a correct run on any of the five, the "Run complete" banner and the card are
    about 460px wide in a column of about 410px. The middle panel gets a sideways scrollbar and "Next challenge →"
    (or "Back to Free Play") is cut until the player scrolls. Every time, both themes. At 1000×700 it fits.
  - **Likely why:** the card's head holds "Solved!", "Compare with an idiomatic solution" and the way on in one row
    that doesn't wrap; "Next challenge →" is longer than a lesson level's way on. Whether a lesson level with
    several boards does it too was not checked; the fix's check covers one.
  - **Fixed** in `f763d9a` (2026-11-17): the card's head row wraps (headline, compare, way on, in that order), so
    the card is never wider than its column. A lesson level with several boards never overflowed; it has a guard
    check all the same. Checks: the card and its way on lie inside the panel, with no sideways scroll, on
    challenges 1 and 5 and on a lesson level.
- **QA-064 · Wide boards are drawn small beside the other boards** *(automated)* · Fixed, to retest
  - **Observed:** at 1440×900 the finale's boards (9 and 12 squares wide) share the column with the three small
    boards beside them, so the board on show is about 280px wide: squares of about 23px, rank and file labels of
    about 6px, and half the stage's height empty under it. Whole and unclipped, but hard to read. At 1000×700 it is fine.
  - **Decided without the designer:** in a level where any board has more than 8 columns (wider than a
    chessboard), the small boards go in a row under the board on show (as they already do in a narrow window), for
    every board of that level, so the layout doesn't change as the player switches boards. Every other level keeps
    QA-032's layout, small boards beside. To widen it to every board that is wider than tall (a bigger board on
    show for boards like 7 × 5 too), say so: it is one condition.
  - **Fixed** in `1ebe2e3` and `22257c9` (2026-11-17). The finale's board on show is now the column's full width
    (about 425px, from 282). **Seven levels change** (every level with several boards was measured): challenges
    2 and 5, and five lesson levels with a board of 9 to 12 columns: `ch02-l06` (9 wide), `ch03-l02` (10 × 8) and
    Chapter 6's last three, `ch06-l04` to `-l06` (9 × 9, 12 × 12, 11 × 11), whose squares were as small as the
    finale's. The other twenty levels with several boards are as before. With Settings → Code panel at the bottom
    the board on show is held by the panel's height, so it is whole but no bigger than before. **To look at:** a
    big square board is now taller on screen as well as wider, with the small boards under it, so the playback
    bar and the card sit about 150px lower; on a short window (768 high) that means more scrolling in the panel.
    Checks: under and at least 380px wide on every board of the finale, at 1440×900, 1000×700 and with the code
    at the bottom; beside on a challenge with tall boards, a tall lesson level and a 7 × 5 lesson level.
- **QA-065 · Backticks show in the plank's line under Obstacles** *(automated; older than M4.5, since M3.1)* · Fixed, to retest
  - **Observed:** "A plank laid over a pit (\`bridge()\`) makes it safe to cross." shows its backticks. Any level
    with a plank has it. The Challenge panel's lists print the engine's sentences as plain text.
  - **Fixed** in `568f4d3` (2026-11-17): the Goal, Obstacles, Rules and Stars lists show a code span as code. The
    engine's sentence is unchanged. Check: the plank's line has `bridge()` as code and no list shows a backtick.
- **Retest (QA-063 to QA-065), at a window about 1440 wide:**
  1. Solve challenge 1: the card under the board fits, with no sideways scrollbar, and "Next challenge →" is whole.
  2. Open challenge 5 (and 2): the three small boards are in a row under the board on show, which fills the
     column; click through the four boards and the arrangement stays. Challenge 1 (tall boards) still has them beside.
  3. Lessons → Chapter 2, level 6, Chapter 3, level 2 and Chapter 6, levels 4 to 6 (a board 9 to 12 squares
     wide): small boards under, the board on show bigger than it was. Is the playback bar still where you want
     it under Chapter 6, level 5's board? Chapter 2, level 2: small boards beside, as before.
  4. Challenge 5 → Challenge tab → Obstacles: the plank's line shows `bridge()` as code, no backticks.
- **For the designer (no change made):**
  - **A narrow window plays the run out of sight** (older than M4.5; every level). At 1000×700 the code sits under
    the board and the page scrolls. After typing and pressing Run, the board is above the window for the whole
    playback and nothing scrolls back to it. Recommended: on Run, scroll the board into view when it is out of it.
  - **The wait for a verdict.** Run plays board 1 only; the other boards show ✓ or ✗ on their small boards and
    play when clicked (a failed run jumps to the first board that failed, which reads well). The card comes at the
    end of playback. At 1× the reference takes, per board: The Toll Road 10 to 19 s, Leg by Leg 13 to 18 s, The
    Written Hour 2 to 5 s, The Long Gallery 13 to 24 s, The Last Rank 18 to 26 s. Nothing says a small board can
    be clicked to watch it. This is how every level with several boards works; the challenges only make it longer.
  - **"The Codex has everything"** (the set's line on Challenges) against a challenge's Codex tab, which lists the
    abilities that challenge allows (The Written Hour has no turns and no look, on purpose) plus the tier's Python
    and text entries. It works as designed; the line may promise more than a player then finds.
  - **Small things on the Challenges list:** with filters that match nothing, the set's head still shows above "No
    challenges match these filters."; row 5's long "Draws on" line wraps inside a chapter's name; the difficulty
    tags are right-aligned, so their left edges don't line up.
- **Looked at and fine:** all 20 boards render whole at both sizes in both themes, and the piece stays in view
  during playback at 1440×900; the list's rows, head line, pulse on the hardest tag, Tab order, focus ring and
  Enter; crumbs, tabs, brief and chips on each challenge; no "undefined" or console errors; a wrong attempt's card
  names the board and gives a cause a learner can act on; ✓, stars and the counts after solving; Lessons' pointer.

## Session 19 — 2026-11-18 · M5.1 QA1, the knight as a piece (`m5-1-knight`, PR #27)

The designer's play-test of the three knight practice levels. **QA1 passed with nothing to fix** *(Designer,
2026-11-18)*: "All play well and are good levels." His answers to the nine choices made during the build
(`docs/M5/M5.1.md`, "Hand-test list"):

| # | Choice | Answer |
|---|---|---|
| 1 | Decisions 1 to 3, now playable | The levels play well; no objection raised, so the three decisions stand *(the orchestrator's reading)* |
| 2 | South leans to the same side as north | "This looks good, keep it." |
| 3 | What a jump changes shows when it lands | Yes |
| 4 | The jump's sound | "Sounds great." |
| 5 | Under Auto, the title screen, gallery and editor's palette show the pawn | "Fine for now." |
| 6 | The promotion button switches back to Auto | Okay |
| 7 | The rings once a run is lost | **The rule, in his words:** on a lost run the rings go; on a bumped run the rings stay. A lost run has no more moves; a bumped run could continue from the square it bumped from. The first half is tested; the second is pinned in the QA2 pass |
| 8 | "Your knight is called knight." | Fine |
| 9 | The 5 px corner cut on a jump that turns first | Not noticed. Left as it is |

**QA2 passed** *(Designer, 2026-11-18)*: after the `/simplify` pass he went through the four-item retest list
(`docs/M5/M5.1.md`, "Retest list"): "All of the tests passed." No finding. Then "merge 27".

### QA-066 · Look Before You Leap (`practice-13`): the reference writes jumps out; the designer's solve looks before every jump · Closed, left as it is

- **Observed** *(Designer, 2026-11-18)*: the designer solved it with a loop that looks at the preferred landing
  square before every jump and takes the other jump when that square is a pit, a wall or off the board. The
  reference is shorter than what he wrote, but it looks only where the three boards differ and writes the other
  jumps out as plain jumps. "I actually like my solution better because it doesn't rely on hard coding."
- **Why it happens:** the reference comes from the generator's search for the shortest program that solves every
  board (6 lines, the par). The boards differ only at the first landing, so the shortest program looks as little
  as it can. Nothing on the boards asks for a look before each leap, which is what the level's name promises.
- **Noticed while logging it:** his solve has three branches that make the same jump. Joined into one condition
  (`or`, Chapter 4), the same idea is 5 lines: shorter than the reference, and inside par.
- **Options, for the designer:**
  1. *The reference only:* the level keeps its boards; the reference becomes the loop that looks before every
     jump, and the comparison note says why (it works whatever is on the landing squares). Par stays 6.
  2. *The boards too (recommended):* what is on the landing squares also differs later on the route, so a
     program that looks once fails a board and the loop is what the level needs, not a matter of taste
     (the rule from QA-023 and QA-029: the code works out what can't be known ahead). The reference and the
     hints follow from the new boards.
  3. Leave it: a practice level, and both ways pass.
- **Decided** *(Designer, 2026-11-18)*: option 3. "It's not a real issue, and also it is a good test case." The
  level, its boards and its reference stay.

## Session 20 — 2026-11-20 · M5.2 QA1, Chapter 7, Spellbook (`m5-2-chapter-7`, PR #28)

The designer's play-test of Chapter 7's seven levels. **QA1 passed with nothing to fix** *(Designer,
2026-11-20)*: "I've completed the chapter 07 levels. They are excellent and can ship."

No finding, so no QA item. He overruled none of the choices the build made (`docs/M5/M5.2.md`, "As built", every
"for QA1"): they stand *(the orchestrator's reading: he raised no objection; the wordings were not answered one
by one)*. The pass started the `/simplify` pass on the M5.2 diff.

## Session 21 — 2026-11-26 · M5.3 QA1, Chapter 8, The Satchel (`m5-3-chapter-8`, PR #29)

The designer's play-test of Chapter 8. **QA1 passed** *(Designer, 2026-11-27)*: "Okay, tested the chapter 8
programs. They are good, and the changes I called for are already in." Two findings, both fixed during the
play-test (QA-067, QA-068). He overruled none of the choices the build made (`docs/M5/M5.3.md`, "As built",
every "for QA1"), so they stand *(the orchestrator's reading: he raised no objection; they were not answered one
by one)*. That includes item 11 of the hand-test list, 8.5's board at about 31 px a square beside the satchel:
he played the level, asked for the gates' words and for nothing about its size. The pass started the
`/simplify` pass on the M5.3 diff.

### QA-067 · 8.3 The Satchel: boards 1 and 2 ask the same thing of the program · Fixed: two boards

- **Observed** *(Designer, 2026-11-26)*: "8.3 how are boards 1 and 2 different? they accept the exact same
  solution..."
- **Why it happens:** the three boards share one map and differ only in which two of the three keys lie on the
  two key stones. Board 1 holds iron and bone (only the iron door opens), board 2 iron and brass (**both** doors
  open), board 3 bone and brass (only the brass door opens). Board 2 refuses nothing: whichever door a program
  takes, it passes. So a program that never asks the satchel anything and always takes the iron door passes
  boards 1 and 2 and stops at the locked door on board 3. The level as a whole still needs the question (boards
  1 and 3 between them), but board 2 adds nothing to it.
- **Where it came from:** the spec's "two of three kinds, a different two on every board". Three kinds have
  exactly three pairs, and one of them is the pair that opens both doors.
- **A limit worth knowing:** with two doors, any three boards include two that want the same door. Only two
  boards, or a third door, give boards that each refuse what another accepts.
- **Options, for the designer:**
  1. *Two boards (recommended):* drop board 2. One board opens only the iron door, the other only the brass
     door; nothing is there twice. Par and the lesson stay; the hints and the note are checked for "three boards".
  2. *Three boards, board 2 given a job:* board 2 holds the same two keys as board 1 with the stones swapped,
     so the key that matters is picked up at the other stone. A program that asks the satchel by place (the
     first item, as 8.1 taught) then fails, and `in` is what the level needs. Boards 1 and 2 still both pass
     a program that always takes the iron door.
  3. Leave it: the board where either door opens stays as a board with nothing to decide.
- **Decided** *(Designer, 2026-11-26)*: option 1. "yeah drop it to 2 boards, it's enough to get the point across
  and the third board was a red herring."
- **Done** (`4996341`): `scripts/gen_satchel.py` draws as before and drops the pair that opens both doors, so
  the map and the other two boards are as they were: board 1 holds iron and bone, board 2 bone and brass. Only
  the level file changed (ten lines out). The reference, its note, the hints, par (12 lines) and the lesson are
  unchanged; the reference solves both boards with three stars and the three wrong attempts end as before. No
  hint and no note speaks of a number of boards (counted by a script, not read). `npm run check` exit 0.
- **Its e2e check** (M5.3-Q67, `d40278e`): one `satchel` check expected at least two small boards beside the
  large one on 8.3, and there is one now; an `implementer` changed the number and a comment. `satchel` 26 of 26.

### QA-068 · 8.5 In Order: two gates side by side, both marked "?" · Fixed: a gate may carry a word; 8.5's say "smallest" and "in order"

- **Observed** *(Designer, 2026-11-26)*: "8.5 the gates with two question marks don't scan easily better to
  replace the '?' with a real piece of information, like 'max' and 'list'".
- **Why it happens:** every guard's gate that asks a question carries the same badge, "?" (`board.ts`, the
  gate's art); what it asks is in its tooltip and in the Challenge panel only. 8.5 is the first level with two
  such gates on neighbouring squares, so the board itself does not say which guard asks what.
- **The fix, as a rule for every level:** a gate in a level file may carry a short `label` (1 to 8 characters,
  only on a gate that asks a question), and the board shows it in the badge where "?" is; a gate without one
  keeps "?". The engine checks it and reports it with the gate's question; the editor's gate gets the field
  too (it builds its fields from what the engine offers). No older level changes.
  - Eight characters is what the badge holds inside one square (its pill is 6.5 units a character plus 8, in
    a square of 64).
  - On 8.5 a square is about 31 px at 1400 by 860 (the hand-test list's item 11), so the badge's text is under
    5 px high there, whatever it says. The words help most once that board is larger.
- **Packages:** Q68-1 the engine and the protocol; Q68-2 the board and the editor; then 8.5's two labels
  (level content, Fable's, by the generator); Q68-3 the e2e check.
- **The words, for the designer:** "min" would name the built-in the level asks the player to find. Three
  pairs were put to him: "smallest" / "in order" (what each guard asks, in the brief's words; recommended),
  "number" / "list" (the kind of answer), "min" / "list" (nearest his example).
- **Decided** *(Designer, 2026-11-26)*: "smallest" / "in order".
- **Done:** Q68-1 `54a16ec` (the rule in the engine, the protocol), Q68-2 `0216adf` (the badge, the editor's
  field "A word on the gate (optional)"), 8.5's labels `458e319` (level content), Q68-3 `795a59d` (e2e). The
  details are in `docs/M5/M5.3.md`, "As built", QA1. After the last merge, from the main checkout: `npm run
  check` exit 0, `satchel` 28 of 28, `editor` 50 of 50; `app` 161 of 161 after Q68-2.
- **Pinned in e2e:** on 8.5 the left gate says "smallest" and the right one "in order", neither says "?", each
  tooltip still gives the whole question, each pill sits inside its own square and they do not touch; an
  older gate (The Toll, `practice-08`) still says "?"; in the editor the word's field follows the question's,
  the badge follows the field, and the engine's two sentences answer a word with no question and a word of 9
  characters.
- **Measured, and left with item 11 of the hand-test list:** at 1400 by 860 each pill on 8.5 is 28.9 px wide
  with 1.9 px between them, so eight characters are about 3 px each. The words are there and they fit; they
  are small because that board is (about 31 px a square beside the satchel).

## Session 22 — 2026-12-05 · M5.4 QA1, the promotion to bishop and The Knight's Tour (`m5-4-promotion-and-mastery`, PR #30)

The designer's look at the second promotion, the bishop skin and the Knight tier's five challenges. **QA1 passed
with nothing to fix** *(Designer, 2026-12-05)*: he answered the PR's seven questions, each "as built"
(`docs/M5/M5.4.md`, "QA1's answers"):

- The skin keeps its name, "Prelate".
- The Prelate's lit marks reach about 2 px past its outline facing east or west (the review's finding):
  "leave them."
- The Tier filter set by a "this tier's challenges" link stays for the visit: "that's fine."
- "Hardest first" sorts inside each set: yes.
- The new set's "0 of 5 solved" wraps under its heading: "leave it."
- The set's three departures from its sketches (a landing in challenge 3, a second value from challenge 4's
  examiner, a second guard and a limit of par + 1 in the finale): yes, each is clear and the finale is a finale.
- The finale's gate labels, "largest" and "held": kept.

No finding, so no QA item *(the orchestrator's reading: he raised nothing beyond the seven answers; the
hand-test list's other items were not answered one by one)*. By decision 9 of the spec there is no `/simplify`
pipeline for this milestone, so nothing changed after QA1 and the retest list is empty.

## Session 23 — 2026-12-05 · M5.5 QA1, the level editor learns the Knight tier (`m5-5-editor-knight-tier`, PR #31)

The designer's hand-test of the knight in the editor: the piece's control, keys and doors, the solvability
check, copying a Chapter 8 level, export, import and share, and the Sandbox's board as a knight, on the dev
server from the branch. **QA1 passed with nothing to fix** *(Designer, 2026-12-05: "All good. Let's move
forward with the simplify pass and QA2")*.

No finding, so no QA item *(the orchestrator's reading: "all good" covers the list's sixteen items, the five
"to judge" among them: decision 2's reversal, digits kept as a number unless the level has a name that reads
the same, a renamed key in a door's suggestions after a redraw, typed Sandbox code never replaced, the
Sandbox's starter following the piece; they were not answered one by one)*.

**The `/simplify` pass** (decision 10 of the spec) then ran on the milestone's code diff: eleven changes
applied, nine of them inside the e2e checks and two one-line edits in the editor's UI, none changing what a
player sees or what the engine answers (`docs/M5/M5.5.md`, "As built"). `npm run check` exit 0 and the full
e2e 414 of 414 after it. **The retest list for QA2 is empty.**

---

## Queued work

Planned tasks that aren't QA findings, in the order they should happen.

### After the next QA pass: checks for redundant code *(Designer, 2026-09-26)* · Done

- **Done** in `f86163d` (tools) and `3b7cbcd` (first `/simplify` sweep), 2026-09-26.
  - `npm run check` now runs `npm run lint`:
    - knip (TypeScript)
    - ruff and vulture (Python; vulture catches unused functions)
    - jscpd (copy-pasted blocks)
    All pass. Config is in `knip.json`, `pyproject.toml` and `.jscpd.json`.
  - The allowlist `scripts/vulture_allowlist.py` covers names used only from JavaScript, from player code, or through JSON. The glob-loaded engine files needed no allowlisting.
  - Tool findings fixed:
    - un-exported names used only in their own file
    - one copy-pasted block (the e2e suites' shared helpers, now `scripts/e2e/helpers.mjs`)
    - unused protocol parameters
    - import order
  - `/simplify` findings fixed:
    - The Challenge panel's goal and rule wording now comes from the engine (`Level.describe()`).
    - The watchdog's timeout isn't hard-coded in messages any more.
    - Playback frames share one console log instead of copying it per step.
    - A test-only method was removed.
  - The four `/simplify` review agents stopped early at the account's session usage limit, so the same four angles (reuse, simplification, efficiency, altitude) were reviewed directly.
  - Step 4 (`/simplify` at the end of every round) is in `CLAUDE.md`.

- **When:** after the designer's next round of testing is logged and its
  fixes (plus QA-008) are in. Do it before new features, so the first sweep
  covers everything built so far.
- **Why:** nothing checks for redundant code today. The TypeScript compiler
  catches unused variables, parameters and imports (`noUnusedLocals`,
  `noUnusedParameters` in `tsconfig.json`), but nothing covers the Python
  engine, files or exports nobody uses, or copy-pasted logic.
- **Steps:**
  1. Add three development-only tools and run them in `npm run check`:
     - `knip` (TypeScript): unused files, exports and dependencies.
     - `ruff` (Python, via `requirements-dev.txt`): unused imports and
       variables, and general tidiness. Add `vulture` too if unused functions
       should be caught.
     - `jscpd`: copy-pasted blocks across TypeScript and Python.

     The engine itself stays free of third-party imports. These only run
     during development.
  2. Run them over the whole codebase once and fix what they find. Expect
     false positives from code that's loaded by name rather than imported:
     the engine files pulled in by `import.meta.glob` in `src/py/worker.ts`,
     and the `bridge.py` functions the worker calls. Allowlist those in the
     tools' config, don't delete them.
  3. Run `/simplify` on that cleanup, for the things tools can't judge:
     near-duplicate functions, code more general than it needs to be, or
     something rebuilt where an existing helper would do.
  4. From then on, run `/simplify` at the end of every round of fixes,
     before committing.
     - **Changed** *(Designer, 2026-09-27)*: `/simplify` and the e2e
       checks (writing and running them) now happen once per PR, just
       before it's merged, not after each QA fix. They cost too many
       tokens. See `CLAUDE.md`.
     - **Changed** *(Designer, 2026-09-30)*: the pass starts when the
       milestone is feature-complete, and the designer retests what it
       changed before the merge. The M3.2 pass had shipped player-visible
       changes that were never played. See `CLAUDE.md`.
- **Done when:** `npm run check` runs all three tools and passes, and
  `CLAUDE.md` lists them under Commands. Its line "No linter or formatter is
  configured" gets updated too.

---

## Revisit later

- **CRT scanlines option** (design pass). Faint scanlines over the board only, off by default, never over code or text. A good idea, but not
  urgent: saved for a future design pass. *(Designer, 2026-10-03)*
- **Rewards for mastery sets** (a later design and experience pass). Clearing a tier's mastery set earns nothing yet. The designer has
  ideas for skins and trophies. *(Designer, 2026-10-07)*

Deferred on purpose. Not bugs, but don't lose them.

- **Game-wide visual design pass, after the vertical slice.** This covers
  the whole game, not just Level 4 (whose old sign square is plain wall for
  now, QA-002). *(Designer, 2026-09-26)* Until then, keep new visuals on the
  seams that already exist so the pass is a reskin, not a rewrite:
  - Colors go in the CSS custom properties in `src/styles.css`, with dark
    mode. Never hard-code colors in TS.
  - Each tile type gets its own draw function and CSS classes in
    `src/ui/board.ts`. When the gate is added, turn the per-tile `if` chain
    into a tile-type → draw-function table.
  - Level files name tile types only, never colors or art.
  - UI icons (playback buttons, the Settings button) are drawn from one
    place, so the pass can swap them. (QA-005, QA-006)
- **Autocomplete in later chapters:** whether to offer methods that are
  unlocked but not typed yet, and whether to suggest in Learn-panel snippets
  and starter code. Chapter 1 counts only what the player typed. (QA-003)
- **Variable names in autocomplete:** revisit in Chapter 2 when variables
  arrive. (QA-003)
- **Guard art at the gate:** optional. (QA-002)
- **Bottom layout, the empty space right of the board** (design pass). One idea: Variables move there, and Console takes the whole area under the playback slider beside the editor. *(Designer, 2026-09-26; QA-012)*
- **The outcome/error card, reworked in the design pass.** It works for testing functionality now. *(Designer, 2026-09-26; QA-012)*
- **Make it obvious a lesson has more steps** (design pass). For example, the Next button could name what's coming ("Step 2 →", "Step 3 →") instead of a plain "Next →". *(Designer, 2026-09-26; QA-010)*
- **Saving progress across devices.** Progress is saved per browser
  (localStorage), so a phone and a computer each keep their own; the
  designer's testing confirmed it. *(Designer, 2026-09-29)*
  - Real syncing needs a server and a sign-in. Accounts are out of scope in
    `DESIGN.md` §7, so it pairs with the mobile phase below.
  - A server-free step, if wanted sooner: Export/Import progress in
    Settings (a file). It doubles as a backup: Safari on iPhone can clear a
    site's data after about a week without a visit.
- **Mobile UI.** Phones need a different UI entirely, not a squeezed
  desktop layout. Not in this milestone, and it may become a phase 2 build.
  `DESIGN.md` §7 already lists mobile layout as out of scope for now.
  Everything in QA-009 to QA-011 is desktop only. *(Designer, 2026-09-26)*
- **Moving obstacles and a finish-line objective, for later levels.** Obstacles
  that move on conditions. One example: an obstacle that moves each time a line
  runs *for the first time*, so a loop body only triggers it on its first pass,
  which rewards loops. That pairs naturally with a **finish line** objective
  (pass through it) as an alternative to the **set target** (end the program on
  the goal square). Early levels keep the set target. *(Designer, 2026-09-26)*
  Engine note: events already carry the full world state (the piece, and from
  QA-002 the opened gates), so moving obstacles would add their positions to
  that state. **Now planned:** M3.1's obstacle toolkit (`docs/M3/M3.md`): patrols,
  chasers, a clock set per obstacle (including this first-time-a-line-runs
  trigger), and waypoints you pass over.
