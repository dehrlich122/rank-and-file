// The Settings menu: a modal dialog, opened from the top bar or with Esc.
//
// Every change applies straight away through the settings store; there's no
// Save button. The browser's <dialog> closes on Esc and keeps keyboard focus
// inside while it's open; on close, focus goes back to where it was.
import { lastChapterOf, PROMOTIONS, SKIN_NAMES } from "../promotion";
import { CODE_SIZES, SPEEDS, type CodeSize, type Piece, type Settings, type SettingsStore } from "../settings";
import { sound, TRACKS } from "../sound";
import { confirmStep, dialogHead, modal } from "./dialog";
import { h } from "./dom";

interface Choice<T> {
  value: T;
  label: string;
}

const GROUPS: Array<{ key: keyof Settings; title: string; hint?: string; choices: Choice<string | number | boolean>[] }> = [
  {
    key: "speed",
    title: "Playback speed",
    choices: SPEEDS.map((speed) => ({ value: speed, label: `${speed}×` })),
  },
  {
    key: "theme",
    title: "Theme",
    choices: [
      { value: "dark", label: "Dark (Night shift)" },
      { value: "light", label: "Light (Daylight terminal)" },
      { value: "system", label: "Match system" },
    ],
  },
  {
    key: "piece",
    title: "Piece",
    hint: "How your piece looks. Auto: each level uses the piece it was made for. Or pick a skin, once you have earned its promotion, to wear it on every level.",
    choices: [
      { value: "auto", label: "Auto" },
      { value: "pawn", label: "Pawn" },
      { value: "knight", label: `Knight · ${SKIN_NAMES.knight}` },
      { value: "bishop", label: `Bishop · ${SKIN_NAMES.bishop}` },
    ],
  },
  {
    key: "codePanel",
    title: "Code panel",
    hint: "Where the code, Variables and Console sit on a level. Narrow windows always put it at the bottom.",
    choices: [
      { value: "right", label: "Right" },
      { value: "bottom", label: "Bottom" },
      { value: "left", label: "Left" },
    ],
  },
  {
    key: "codeSize",
    title: "Code text size",
    hint: "The editor, lesson examples, console and scratch Python.",
    choices: (Object.keys(CODE_SIZES) as CodeSize[]).map((size) => ({
      value: size,
      label: { small: "Small", medium: "Medium", large: "Large", "x-large": "Extra large" }[size],
    })),
  },
  {
    key: "wrapLines",
    title: "Wrap long lines",
    hint: "In the code editor and lesson examples. The Wrap button above the editor switches it too.",
    choices: [
      { value: true, label: "On" },
      { value: false, label: "Off" },
    ],
  },
  {
    key: "motion",
    title: "Animations",
    choices: [
      { value: "system", label: "Match system" },
      { value: "full", label: "Full" },
      { value: "reduced", label: "Reduced" },
    ],
  },
];

/** Settings → Sound (M4.1): a slider for the music and one for the effects, and the credit the soundtrack asks for. */
function soundGroup(store: SettingsStore): { element: HTMLElement; sync: (settings: Settings) => void } {
  const sliders = ([["music", "Music"], ["effects", "Effects"]] as const).map(([key, label]) => {
    const input = h("input", { type: "range", min: 0, max: 100, step: 1, "aria-label": `${label} volume` });
    const value = h("span", { class: "slider-value small" });
    input.addEventListener("input", () => store.set({ [key]: Number(input.value) }));
    return { key, input, value, row: h("label", { class: "slider" }, h("span", {}, label), input, value) };
  });
  const track = TRACKS[0]!;
  const element = h(
    "fieldset",
    {},
    h("legend", {}, "Sound"),
    h("p", { class: "muted small" }, "0 turns one off. The speaker button in the top bar mutes both."),
    ...sliders.map((s) => s.row),
    h("p", { class: "muted small" }, `Now playing: ${track.title} · ${track.credit}`),
  );
  return {
    element,
    sync: (settings) => {
      for (const { key, input, value } of sliders) {
        input.value = String(settings[key]);
        value.textContent = `${settings[key]}%`;
      }
    },
  };
}

/** "Chapter N": the last chapter of the tier whose promotion earns `piece`, the one to clear to unlock it. */
function unlockingChapter(piece: string): string {
  const promotion = PROMOTIONS.find((p) => p.to === piece);
  const last = promotion && lastChapterOf(promotion.tier);
  return last ? `Chapter ${last.chapter}` : "its chapter";
}

export class SettingsDialog {
  readonly element: HTMLDialogElement;
  private readonly inputs: HTMLInputElement[] = [];
  private readonly soundSync: (settings: Settings) => void;
  private readonly openListeners = new Set<() => void>();
  private readonly show: () => void;

  constructor(
    private readonly store: SettingsStore,
    /** Settings → Reset progress, once the player has confirmed it. */
    onResetProgress: () => void,
    /** The pieces whose promotion has been earned (the rest are shown but can't be picked). */
    private readonly unlocked: () => Piece[] = () => ["pawn"],
  ) {
    const groups = GROUPS.map((group) =>
      h(
        "fieldset",
        {},
        h("legend", {}, group.title),
        group.hint ? h("p", { class: "muted small" }, group.hint) : null,
        h(
          "div",
          { class: "choices" },
          ...group.choices.map((choice) => {
            const input = h("input", {
              type: "radio",
              name: `setting-${group.key}`,
              value: String(choice.value),
              "data-key": group.key,
            });
            input.addEventListener("change", () => {
              if (!input.checked) return;
              sound.play("menu_choose");
              this.store.set({ [group.key]: choice.value });
            });
            this.inputs.push(input);
            return h("label", { class: "choice" }, input, h("span", {}, choice.label));
          }),
        ),
      ),
    );
    const soundSettings = soundGroup(store);
    this.soundSync = soundSettings.sync;
    this.element = h(
      "dialog",
      { class: "settings-dialog", "aria-labelledby": "settings-title" },
      dialogHead("settings-title", "Settings", "Done", () => this.element.close()),
      ...groups,
      soundSettings.element,
      resetProgress(() => {
        onResetProgress();
        this.lockPieces(); // the dialog stays open: a skin that is locked again shows it now
      }),
      h("p", { class: "muted small" }, "Esc opens and closes this menu. In the code editor, Ctrl+M then Tab moves focus out of the editor."),
    );
    this.show = modal(this.element);
    this.sync(store.get());
    store.subscribe((settings) => this.sync(settings));
  }

  open(): void {
    if (this.element.open) return;
    this.lockPieces();
    this.show();
    for (const listener of this.openListeners) listener();
  }

  /** Run `listener` whenever the menu opens (e.g. to pause playback). Returns an unsubscribe function. */
  onOpen(listener: () => void): () => void {
    this.openListeners.add(listener);
    return () => this.openListeners.delete(listener);
  }

  /** A skin whose promotion isn't earned yet is greyed out, and says what unlocks it. Auto is never locked. */
  private lockPieces(): void {
    const open = this.unlocked();
    for (const input of this.inputs.filter((i) => i.dataset.key === "piece")) {
      const locked = input.value !== "auto" && !open.includes(input.value as Piece);
      input.disabled = locked;
      const label = input.closest("label");
      label?.classList.toggle("locked", locked);
      label?.querySelector(".lock-note")?.remove();
      if (locked) label?.append(h("small", { class: "lock-note" }, ` locked until ${unlockingChapter(input.value)} is cleared`));
    }
  }

  private sync(settings: Settings): void {
    for (const input of this.inputs) {
      const key = input.dataset.key as keyof Settings;
      input.checked = String(settings[key]) === input.value;
    }
    this.soundSync(settings);
  }
}

/** Settings → Reset progress, with its confirm step (see dialog.ts). */
function resetProgress(onReset: () => void): HTMLElement {
  const slot = h("div", {});
  const startOver = (note?: string) => {
    const button = h("button", { class: "btn btn-small", onClick: ask }, "Reset progress…");
    slot.replaceChildren(button, ...(note ? [h("p", { class: "muted small" }, note)] : []));
    return button;
  };
  function ask(): void {
    slot.replaceChildren(
      confirmStep("Delete every solved level, star and hint, and the code you wrote for them? Your own levels and the Sandbox stay. This can't be undone.", "Yes, reset", "Cancel", (yes) => {
        if (yes) onReset();
        startOver(yes ? "Progress reset." : undefined).focus();
      }),
    );
  }
  startOver();
  return h(
    "fieldset",
    { class: "reset-progress" },
    h("legend", {}, "Progress"),
    h("p", { class: "muted small" }, "Solved levels, stars, hints and your code are saved in this browser."),
    slot,
  );
}
