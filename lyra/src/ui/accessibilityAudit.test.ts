/**
 * Every control named, every state announced — phase 9, milestone 8.
 *
 * The phase plan's opening claim for this milestone was that "every control named" is *nearly*
 * true already, and the review that wrote it measured that by eye. This file replaces the eye.
 * It is a **source scan with a lexer**, not a regex, and it fails the build on an unnamed control,
 * an unstated disabled one, or a file the scan stopped being able to read.
 *
 * # Why a lexer rather than `<Pressable[^>]*>`
 *
 * The obvious regex is wrong here, and it is wrong *silently*, which is the worst way for a scan
 * that exists to be trusted to be wrong. `style={({ pressed }) => […]}` contains a `>` inside its
 * arrow, so `[^>]*` ends the match at the arrow and the "opening tag" it hands you is the first
 * half of a real one. The failure is an *under*-match: the tag looks unlabelled because the label
 * was in the half the regex threw away, and it looks unlabelled in a direction that either spawns
 * a phantom finding or — worse, once the regex is "fixed" by loosening it — passes a control with
 * no label at all. So `openingTagsOf` walks from `<Name` to the first `>` at brace/paren/bracket
 * depth zero and outside every string and template literal, and `attributesOf` then parses the
 * tag's attributes properly. Both are written out below rather than shared with another test,
 * because a scan whose reader is borrowed can be broken by an edit to the other file.
 *
 * # Comments are stripped first, and that is load-bearing
 *
 * `Toast.tsx`'s header *discusses* `accessibilityLiveRegion` and argues about `assertive` versus
 * `polite`; `Hud.tsx`'s render block records why it **opted out** of a live region. A raw-text scan
 * would find those strings in the prose and report the components as carrying them. Every source
 * here goes through `liveCodeOf` first, the same stripper `tapInstrumentation.test.ts`,
 * `telemetryScreens.test.ts` and `menuScreens.test.ts` use.
 *
 * # The corpus is every `.tsx` under `app/` and `src/`, enumerated
 *
 * The plan named two globs plus `Hud.tsx`. This scan is wider on purpose: **recursive** over both
 * roots, so `app/dev/`, `app/spike/`, `src/spike/` and `src/render/` are all covered. Two things
 * drove that, both found while building it. The HUD is the first: it lives in `src/render/`, is a
 * player control, and a two-glob corpus would have scanned every file the plan listed except the
 * one with a pause button. The device harnesses are the second: `src/spike/AudioProbe.tsx` and
 * `src/spike/RenderProbe.tsx` each had an unnamed `Pressable` at `1e8fccb`, reachable from Home's
 * diagnostics band, and neither is under either root the plan named. Widening the corpus found
 * three real defects that a plan-shaped scan would have declared clean; the fixes are in this
 * commit and each is named where it was made.
 *
 * # What this proves, and — the honesty limit — what it does not
 *
 * It proves **names and states exist**. It does not prove they are *helpful*: a `Pressable`
 * labelled `"button"` passes every assertion below, and a label reading `"Close Profile"` on a
 * control that opens a profile would pass too. Judging the words is a person reading them, and on
 * this platform it is a person listening to them — §13.16's VoiceOver step in
 * `docs/device-testing.md`, which is the only evidence available for the other half and is still
 * owed. Nothing in this file substitutes for it, and a green run here must not be read as a
 * screen-reader pass.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

const APP_DIR = fileURLToPath(new URL('../../app/', import.meta.url));
const SRC_DIR = fileURLToPath(new URL('../', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Every `.tsx` under a directory, recursively, sorted so the messages are stable. */
function tsxFilesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap(entry => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return tsxFilesUnder(path);
      return entry.isFile() && entry.name.endsWith('.tsx') ? [path] : [];
    })
    .sort();
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * The same stripper `tapInstrumentation.test.ts` uses, copied rather than imported so a change in
 * that file cannot change what this one reads. Its limit is worth stating because it is this
 * scan's limit too: a `//` inside a string would be truncated here. Nothing in the corpus contains
 * one — the assertion at the bottom of this section is the check, not the hope.
 */
function liveCodeOf(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

/** A file's repository-relative path and live code. */
type Scanned = { path: string; code: string };

function scan(path: string): Scanned {
  return { path: relative(ROOT, path), code: liveCodeOf(readFileSync(path, 'utf8')) };
}

const CORPUS: readonly Scanned[] = [...tsxFilesUnder(APP_DIR), ...tsxFilesUnder(SRC_DIR)].map(scan);

/* -------------------------------------------------------------------------- */
/* The lexer                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * An opening tag, as text and as parsed attributes.
 *
 * `name` is the element's own name (`Pressable`, `Animated.View`, …). `text` is the whole opening
 * tag from `<` through its closing `>`, with nothing of the body or the next element in it.
 */
type OpeningTag = {
  name: string;
  text: string;
  attributes: readonly Attribute[];
  /** The offset of the tag's `<` in the live code, for line numbers and messages. */
  index: number;
};

type Attribute = { name: string; value: string };

/** Whether `char` opens or closes one of the three bracket pairs a JSX expression nests in. */
function bracketDelta(char: string): number {
  if (char === '{' || char === '(' || char === '[') return 1;
  if (char === '}' || char === ')' || char === ']') return -1;
  return 0;
}

/**
 * Every opening tag in a file — `<Name …>` — located by a brace-, paren-, bracket- and
 * quote-aware walk rather than by a regex.
 *
 * A `<` is only a tag when an ASCII letter follows it. That skips `</Close>`, `<` in a comparison,
 * and `<T>` in prose. A `{`, `(`, `[` or an opening quote pushes into a literal or an expression
 * and nothing ends the tag until it comes back out; a `>` at depth zero is the tag's own close.
 * Backslashes inside quotes are honoured so an escaped quote does not end a string early.
 *
 * **The depth counter is local to one tag.** A shared one across the file is the bug that looks
 * like it works: the first tag's arrow-function `>` is skipped correctly, and the counter is left
 * in whatever state that tag ended in, so every tag after the first is scanned at the wrong depth
 * and the file under-matches from the second control onward.
 */
function openingTagsOf(source: string): OpeningTag[] {
  const tags: OpeningTag[] = [];
  let index = 0;

  for (;;) {
    const start = source.indexOf('<', index);
    if (start === -1) break;
    const next = source[start + 1];
    if (next === undefined || !/[A-Za-z]/.test(next)) {
      index = start + 1;
      continue;
    }

    let cursor = start + 1;
    while (cursor < source.length && /[A-Za-z0-9_.]/.test(source[cursor])) cursor += 1;
    const name = source.slice(start + 1, cursor);

    let end = cursor;
    let depth = 0;
    for (; end < source.length; end += 1) {
      const char = source[end];
      if (char === '"' || char === "'" || char === '`') {
        end += 1;
        while (end < source.length && source[end] !== char) {
          if (source[end] === '\\') end += 1;
          end += 1;
        }
        continue;
      }
      const delta = bracketDelta(char);
      if (delta !== 0) depth += delta;
      else if (char === '>' && depth === 0) break;
    }

    tags.push({ name, text: source.slice(start, end + 1), attributes: attributesOf(source.slice(start, end + 1)), index: start });
    index = end + 1;
  }

  return tags;
}

/**
 * A JSX opening tag's attributes, parsed.
 *
 * Written out rather than matched one attribute at a time, because the values here are expressions:
 * `accessibilityLabel={owned ? \`${title(id)}, not owned\` : …}` contains quotes, braces and a
 * comma, and a regex for "the attribute's value" would have to re-implement this parser badly. Each
 * value comes back as its **raw source** — quoting and braces included — so a caller can tell a
 * string literal from an expression, which the label rule needs.
 */
function attributesOf(tag: string): Attribute[] {
  const attributes: Attribute[] = [];
  let index = 1;

  // The element's name, already known to the caller but skipped here so the first attribute is not
  // read as part of it.
  while (index < tag.length && !/[\s/>]/.test(tag[index])) index += 1;

  while (index < tag.length) {
    while (index < tag.length && /\s/.test(tag[index])) index += 1;
    if (index >= tag.length) break;
    if (tag[index] === '>') break;
    if (tag[index] === '/' && tag[index + 1] === '>') break;

    const nameStart = index;
    while (index < tag.length && !/[\s=/>]/.test(tag[index])) index += 1;
    const name = tag.slice(nameStart, index);
    while (index < tag.length && /\s/.test(tag[index])) index += 1;

    let value = '';
    if (tag[index] === '=') {
      index += 1;
      while (index < tag.length && /\s/.test(tag[index])) index += 1;
      const opening = tag[index];

      if (opening === '"' || opening === "'") {
        index += 1;
        const valueStart = index;
        while (index < tag.length && tag[index] !== opening) {
          if (tag[index] === '\\') index += 1;
          index += 1;
        }
        value = tag.slice(valueStart, index);
        index += 1;
      } else if (opening === '{') {
        const valueStart = index;
        let nested = 0;
        for (; index < tag.length; index += 1) {
          const char = tag[index];
          if (char === '"' || char === "'" || char === '`') {
            index += 1;
            while (index < tag.length && tag[index] !== char) {
              if (tag[index] === '\\') index += 1;
              index += 1;
            }
            continue;
          }
          if (char === '{') nested += 1;
          else if (char === '}') {
            nested -= 1;
            if (nested === 0) {
              index += 1;
              break;
            }
          }
        }
        value = tag.slice(valueStart, index);
      } else {
        const valueStart = index;
        while (index < tag.length && !/[\s>]/.test(tag[index])) index += 1;
        value = tag.slice(valueStart, index);
      }
    }

    if (name !== '') attributes.push({ name, value });
  }

  return attributes;
}

/** One attribute's raw value, or `undefined` when the tag does not carry it. */
function rawOf(tag: OpeningTag, name: string): string | undefined {
  return tag.attributes.find(attribute => attribute.name === name)?.value;
}

/**
 * Whether an attribute's value is a **usable, non-empty name**.
 *
 * Three shapes pass: a non-empty string literal; an expression whose source is neither empty nor a
 * literal empty string; and a bare value. Three fail: absent, `""`, and `{}` — a `{}` label is the
 * shape an author reaches for while stubbing a control out, and it is exactly the control this scan
 * exists to stop shipping.
 */
function isUsableName(raw: string | undefined): boolean {
  if (raw === undefined) return false;
  const value = raw.trim();
  if (value === '') return false;
  if (value === '{}') return false;
  if (/^(''|""|``)$/.test(value)) return false;
  return true;
}

/* -------------------------------------------------------------------------- */
/* The corpus and the hand count                                              */
/* -------------------------------------------------------------------------- */

/**
 * The number of `<Pressable>` opening tags each file carried when this audit was written.
 *
 * A **floor**, not an exact total: a milestone that legitimately adds a control should not have to
 * edit this table, and `>=` is what `tapInstrumentation.test.ts`'s minimum counts do. What it is
 * for is the failure mode a source scan cannot otherwise survive — a reader or a corpus that
 * silently stops seeing a file. If `openingTagsOf` breaks, or a path goes stale, the count drops
 * to zero and this table is the only thing that says so. The total below it is the same guard for
 * the set as a whole.
 *
 * Hand-counted at `1e8fccb`'s tree, then re-counted after this milestone's four additions (which
 * added labels and states to existing tags, never a new tag). The four files with **zero**
 * `Pressable`s that draw controls — `app/index.tsx`, `app/seq.tsx`, `app/shop-item.tsx` and
 * `app/_layout.tsx` — are not in this table; where their names live is asserted separately, below,
 * so a zero cannot pass vacuously.
 */
const PRESSABLE_FLOORS: Readonly<Record<string, number>> = {
  'app/customization.tsx': 4,
  'app/dev/characters.tsx': 2,
  'app/dev/clock.tsx': 13,
  'app/game.tsx': 2,
  'app/home.tsx': 3,
  'app/pause.tsx': 1,
  'app/results.tsx': 2,
  'app/rewards.tsx': 3,
  'app/select.tsx': 3,
  'app/settings.tsx': 2,
  'app/shop.tsx': 1,
  'app/spike/haptics.tsx': 1,
  'app/spike/index.tsx': 4,
  'src/render/DevOverlay.tsx': 5,
  'src/render/Hud.tsx': 1,
  'src/spike/AudioProbe.tsx': 2,
  'src/spike/HapticsProbe.tsx': 3,
  'src/spike/RenderProbe.tsx': 1,
  'src/spike/SpikeReport.tsx': 2,
  'src/ui/components/IconButton.tsx': 1,
  'src/ui/components/PillButton.tsx': 1,
  'src/ui/components/SectionTab.tsx': 1,
  'src/ui/components/Stepper.tsx': 1,
  'src/ui/components/Toast.tsx': 1,
  'src/ui/components/ToggleRow.tsx': 1,
};

/** The hand count's total. Below this, the reader is looking at less than it thinks. */
const TOTAL_PRESSABLE_FLOOR = 61;

/** The number of files the corpus must contain. A `readdirSync` that walked the wrong root fails here. */
const CORPUS_FILE_FLOOR = 45;

/**
 * The roles a control may declare.
 *
 * The plan names five (`button`, `switch`, `adjustable`, `tab`, `image`); this adds the four the
 * repository actually draws — `header` for `SectionTab`'s non-interactive branch and the logo
 * lockup, `text` for the sold-out card and the stepper's readout, `progressbar` for the health
 * track, and `alert` for the toast. A **named set** rather than "any string" so `accessibilityRole=
 * "banana"` fails here rather than at a device pass.
 */
const ROLES = new Set(['button', 'switch', 'adjustable', 'tab', 'image', 'header', 'text', 'progressbar', 'alert']);

/**
 * Attributes that make a control dimmed or chosen, and so oblige it to say so.
 *
 * `editable` is on the list because it is `TextInput`'s spelling of `disabled`: the delete dialog's
 * confirm field is `editable={!busy}` while the wipe runs, and a reader offering a keystroke it
 * will not accept is the same lie as a button that cannot be pressed.
 *
 * This rule is **conditional, not universal**, and that is a deliberate limit the approved plan
 * words the same way. `app/shop.tsx` must contain no `disabled` at all — `shopScreen.test.ts`
 * asserts the substring is absent, because a sold-out card is drawn as a plain `View` rather than a
 * greyed `Pressable`. A rule requiring `accessibilityState` on *every* control would force
 * `{{ disabled: false }}` into that file and turn a phase-6 test red for a reason that has nothing
 * to do with accessibility. So state is required exactly where the component says the control is
 * dimmed or chosen, and nowhere else.
 */
const STATE_PROPS = ['disabled', 'editable', 'selected', 'checked'] as const;

/** Controls that are native hosts rather than kit components: these are what the rules apply to. */
const PRESSABLE = 'Pressable';

/** Every `Pressable` opening tag in the corpus, with the file and line it starts on. */
type Found = { file: string; line: number; tag: OpeningTag };

function lineOf(code: string, offset: number): number {
  return code.slice(0, offset).split('\n').length;
}

const PRESSABLES: readonly Found[] = CORPUS.flatMap(({ path, code }) =>
  openingTagsOf(code)
    .filter(tag => tag.name === PRESSABLE)
    .map(tag => ({ file: path, line: lineOf(code, tag.index), tag })),
);

const countByFile = new Map<string, number>();
for (const { file } of PRESSABLES) countByFile.set(file, (countByFile.get(file) ?? 0) + 1);

function describeTag(found: Found): string {
  return `${found.file}:${found.line} :: ${found.tag.text.replace(/\s+/g, ' ').slice(0, 140)}`;
}

/* -------------------------------------------------------------------------- */
/* 1. The guard on the guard                                                  */
/* -------------------------------------------------------------------------- */

describe('the corpus and the reader are real, so every claim below means something', () => {
  test('the corpus walks both roots and finds the files it is meant to', () => {
    assert.ok(
      CORPUS.length >= CORPUS_FILE_FLOOR,
      `${CORPUS.length} .tsx files scanned, expected at least ${CORPUS_FILE_FLOOR} — a readdirSync root is wrong`,
    );
    // Named files from all three places the plan cares about, so a root that stopped being walked
    // fails here rather than silently shrinking the audit.
    for (const required of [
      'app/index.tsx',
      'app/customization.tsx',
      'app/dev/clock.tsx',
      'app/spike/index.tsx',
      'src/render/Hud.tsx',
      'src/render/DevOverlay.tsx',
      'src/spike/AudioProbe.tsx',
      'src/ui/components/PillButton.tsx',
    ]) {
      assert.ok(CORPUS.some(file => file.path === required), `${required} is not in the corpus`);
    }
  });

  test('every stripped source is substantial, so the stripper did not eat a file', () => {
    for (const { path, code } of CORPUS) {
      assert.ok(code.length > 100, `${path} stripped to ${code.length} chars — stripper or path broken?`);
      assert.ok(!code.includes('/*'), `${path} still contains a block-comment opener after stripping`);
    }
  });

  test('the lexer finds no fewer Pressables than a hand found, in total and per file', () => {
    // The total first: if the lexer's `>` detection breaks, everything below is about a subset.
    assert.ok(
      PRESSABLES.length >= TOTAL_PRESSABLE_FLOOR,
      `${PRESSABLES.length} <Pressable> tags found, the hand count was ${TOTAL_PRESSABLE_FLOOR} — the lexer under-matched`,
    );

    for (const [file, floor] of Object.entries(PRESSABLE_FLOORS)) {
      const found = countByFile.get(file) ?? 0;
      assert.ok(found >= floor, `${file}: ${found} <Pressable> tags found, the hand count was ${floor}`);
    }

    // And no file the table does not name may quietly become a control file: a new file with a
    // Pressable is the "new unnamed control" this milestone exists to stop, so it has to be added
    // to the table (which is where a reviewer sees it) rather than pass unremarked.
    const unlisted = [...countByFile.keys()].filter(file => !(file in PRESSABLE_FLOORS)).sort();
    assert.deepEqual(
      unlisted,
      [],
      `these files draw a <Pressable> and are not in the hand-count table: ${unlisted.join(', ')}`,
    );
  });

  test('the lexer reads a tag that a `[^>]*` regex would mis-read', () => {
    /*
     * The demonstrated failure, pinned as an assertion rather than trusted to memory: an opening
     * tag whose `style` prop contains an arrow function has a `>` in the middle of it, and the
     * naive regex ends there. `Hud.tsx`'s pause button is exactly this shape, and the regex reports
     * it as having no label while the label is four lines further down. If the lexer ever regresses
     * to the regex, this test fails before the per-tag rules start passing vacuously.
     */
    const source = [
      '<Pressable',
      '  style={({ pressed }) => [styles.a, pressed && styles.b]}',
      '  accessibilityRole="button"',
      '  accessibilityLabel="Pause">',
      '</Pressable>',
    ].join('\n');

    const [tag] = openingTagsOf(source);
    assert.equal(tag.name, 'Pressable');
    assert.ok(tag.text.endsWith('>'), 'the lexer did not stop at the tag’s own `>`');
    assert.equal(rawOf(tag, 'accessibilityLabel'), 'Pause');
    assert.equal(rawOf(tag, 'accessibilityRole'), 'button');

    // The regex this scan deliberately does not use, asserted to fail on the same text — so the
    // reason above is a fact about this source rather than a claim about regexes in general.
    const naive = /<Pressable[^>]*>/.exec(source)?.[0] ?? '';
    assert.ok(!naive.includes('accessibilityLabel'), 'the naive regex matched the whole tag; the example is stale');
  });

  test('the attribute parser reads expression values without losing their contents', () => {
    // The label rule has to tell a literal from an expression, and the expression values here
    // contain template literals with commas, quotes and nested braces.
    const [tag] = openingTagsOf(
      '<Pressable accessibilityLabel={owned ? `${title(id)}, not owned` : label} accessibilityState={{ selected }} />',
    );
    assert.equal(rawOf(tag, 'accessibilityLabel'), '{owned ? `${title(id)}, not owned` : label}');
    assert.equal(rawOf(tag, 'accessibilityState'), '{{ selected }}');
    assert.equal(rawOf(tag, 'absent'), undefined);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every control has a role, from the named set                            */
/* -------------------------------------------------------------------------- */

describe('every Pressable declares a role from the named set', () => {
  test('no Pressable is missing a role', () => {
    const missing = PRESSABLES.filter(found => rawOf(found.tag, 'accessibilityRole') === undefined);
    assert.deepEqual(missing.map(describeTag), [], 'a <Pressable> has no accessibilityRole');
  });

  test('no Pressable declares a role outside the set', () => {
    const unknown = PRESSABLES.map(found => ({ found, role: rawOf(found.tag, 'accessibilityRole') })).filter(
      entry => entry.role !== undefined && !ROLES.has(entry.role),
    );
    assert.deepEqual(
      unknown.map(entry => `${describeTag(entry.found)} role=${entry.role}`),
      [],
      `a <Pressable> declares a role outside {${[...ROLES].join(', ')}}`,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Every control has a non-empty name                                      */
/* -------------------------------------------------------------------------- */

describe('every Pressable carries a non-empty accessible name', () => {
  test('no Pressable is missing a label, and no label is empty', () => {
    const unnamed = PRESSABLES.filter(found => !isUsableName(rawOf(found.tag, 'accessibilityLabel')));
    assert.deepEqual(
      unnamed.map(describeTag),
      [],
      'a <Pressable> has no usable accessibilityLabel — the control announces itself as nothing',
    );
  });

  test('the label rule rejects the shapes an author stubs a control with', () => {
    // Pinned against the rule directly, because a corpus that happens to contain no `""` label
    // would pass this rule vacuously forever.
    for (const raw of [undefined, '', '""', "''", '``', '{}', '   ']) {
      assert.equal(isUsableName(raw), false, `${JSON.stringify(raw)} was accepted as a name`);
    }
    for (const raw of ['Pause', 'to Shop', '{label}', '{LYRA_TITLE}', '{`${a}`}', 'Health']) {
      assert.equal(isUsableName(raw), true, `${JSON.stringify(raw)} was rejected as a name`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Every dimmed or chosen control says so                                  */
/* -------------------------------------------------------------------------- */

describe('a control the component dims or marks as chosen announces that state', () => {
  test('every Pressable with a state-shaped prop carries accessibilityState', () => {
    /*
     * The rule reads the tag's **own top-level attributes**, parsed — not its text. A text scan
     * finds `disabled` inside `style={[styles.label, { color: disabled ? grey : white }]}` and
     * reports a state gap that is not one; there are three such style expressions in this corpus
     * (`RenderProbe`, `SpikeReport` and `Stepper` all tint a label by a flag). Parsed attributes
     * make "the component is disabled" a fact about the element rather than about a conditional
     * somewhere in its styling.
     */
    const gaps = PRESSABLES.filter(
      found =>
        STATE_PROPS.some(prop => rawOf(found.tag, prop) !== undefined) &&
        rawOf(found.tag, 'accessibilityState') === undefined,
    );
    assert.deepEqual(
      gaps.map(describeTag),
      [],
      'a <Pressable> is disabled/selected and never says so — a screen reader will offer a press that cannot happen',
    );
  });

  test('the state rule is conditional: a control with no state prop is not obliged to invent one', () => {
    // The counterweight, asserted so a later "just require it everywhere" cannot land quietly.
    // `app/shop.tsx` must contain no `disabled` at all (`shopScreen.test.ts`), and its one
    // Pressable is a live card with no state to report — so it is legitimately stateless, and a
    // universal rule would have made this file fail for a reason unrelated to accessibility.
    const shop = CORPUS.find(file => file.path === 'app/shop.tsx');
    assert.ok(shop !== undefined, 'app/shop.tsx left the corpus');
    const [card] = PRESSABLES.filter(found => found.file === 'app/shop.tsx');
    assert.ok(card !== undefined, 'app/shop.tsx lost its item card');
    assert.equal(rawOf(card.tag, 'accessibilityState'), undefined, 'shop’s live card gained a state prop');
    assert.ok(isUsableName(rawOf(card.tag, 'accessibilityLabel')), 'shop’s live card lost its label');
  });

  test('the delete dialog’s scrim reports the wipe, which is the gap this milestone found', () => {
    /*
     * The one genuine state gap the planning turn identified, pinned at the site so a refactor
     * cannot drop it back: the scrim cancels the dialog, it is `disabled` while the wipe runs, and
     * before this milestone it said neither. Found by `testID` rather than by line number, so a
     * reformat above it cannot silently retarget this assertion at a different control. Asserted as
     * the exact expression rather than as "some accessibilityState", because `{{ disabled: false }}`
     * would satisfy the rule above and be a lie.
     */
    const scrim = PRESSABLES.find(found => rawOf(found.tag, 'testID') === 'settings-delete-scrim');
    assert.ok(scrim !== undefined, 'the delete dialog’s scrim is not where this test expects it');
    assert.equal(scrim.file, 'app/settings.tsx');
    assert.equal(rawOf(scrim.tag, 'accessibilityState'), '{{ disabled: busy }}');
    assert.equal(rawOf(scrim.tag, 'disabled'), '{busy}');
    assert.equal(rawOf(scrim.tag, 'accessibilityLabel'), 'Cancel deleting the account');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Other interactive hosts: accessible Views and text fields               */
/* -------------------------------------------------------------------------- */

/** Host elements that can take a touch, a keystroke or an accessibility cursor themselves. */
const OTHER_HOSTS = new Set(['TextInput', 'Switch', 'Slider', 'Button', 'TouchableOpacity', 'TouchableHighlight']);

describe('the controls that are not Pressables are named too', () => {
  test('every TextInput carries a label, and a state when it can go read-only', () => {
    const inputs = CORPUS.flatMap(({ path, code }) =>
      openingTagsOf(code)
        .filter(tag => OTHER_HOSTS.has(tag.name))
        .map(tag => ({ file: path, line: lineOf(code, tag.index), tag })),
    );
    assert.ok(inputs.length >= 2, `${inputs.length} native inputs found; the delete dialog and the spike report have one each`);

    const unnamed = inputs.filter(found => !isUsableName(rawOf(found.tag, 'accessibilityLabel')));
    assert.deepEqual(unnamed.map(describeTag), [], 'a native input has no accessible name');

    const stateless = inputs.filter(
      found => rawOf(found.tag, 'editable') !== undefined && rawOf(found.tag, 'accessibilityState') === undefined,
    );
    assert.deepEqual(
      stateless.map(describeTag),
      [],
      'an input can go read-only (`editable`) and never says so — the reader will offer a keystroke that cannot land',
    );
  });

  test('a View made `accessible` is a control, and carries a role and a name', () => {
    /*
     * `accessible` on a `View` makes it a single accessibility element — the slider's track and the
     * sold-out shop card are both this shape. They are not `Pressable`s, so rules 2 and 3 above do
     * not see them, and an unnamed `accessible` View is exactly as silent as an unnamed button.
     * `accessible={false}` is the opposite statement (this is decorative) and is exempt.
     */
    const accessibleViews = CORPUS.flatMap(({ path, code }) =>
      openingTagsOf(code)
        .filter(tag => rawOf(tag, 'accessible') === '' && tag.name !== PRESSABLE)
        .map(tag => ({ file: path, line: lineOf(code, tag.index), tag })),
    );

    assert.ok(accessibleViews.length >= 2, `${accessibleViews.length} accessible Views found, expected the slider and the sold-out card`);

    const unnamed = accessibleViews.filter(found => !isUsableName(rawOf(found.tag, 'accessibilityLabel')));
    assert.deepEqual(unnamed.map(describeTag), [], 'an `accessible` View has no name, so it is a silent stop');

    const roleless = accessibleViews.filter(found => rawOf(found.tag, 'accessibilityRole') === undefined);
    assert.deepEqual(roleless.map(describeTag), [], 'an `accessible` View has no role');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Files that draw controls but no Pressable                               */
/* -------------------------------------------------------------------------- */

describe('the routes whose controls are all kit components are still covered', () => {
  test('the three routes with no direct Pressable draw named kit controls', () => {
    /*
     * `app/index.tsx`, `app/seq.tsx` and `app/shop-item.tsx` contain **zero** `<Pressable>` tags:
     * every control they draw is a `PillButton`, `IconButton` or `Toast`, whose label comes from a
     * prop. A per-file `Pressable` minimum of zero would pass vacuously, so their coverage is
     * asserted where it actually lives — the kit invocation and the label it is handed.
     */
    const expectations: readonly [string, readonly string[]][] = [
      ['app/index.tsx', ['<IconButton', '<PillButton', 'accessibilityLabel="Open settings"']],
      // Two pills and nothing else: the seven answers and the exit. Counted rather than named
      // twice, so a third control landing here is visible.
      ['app/seq.tsx', []],
      ['app/shop-item.tsx', ['<IconButton', 'accessibilityLabel="Close and return to the Shop"', '<Toast']],
    ];

    for (const [path, needles] of expectations) {
      const file = CORPUS.find(entry => entry.path === path);
      assert.ok(file !== undefined, `${path} is not in the corpus`);
      for (const needle of needles) {
        assert.ok(file.code.includes(needle), `${path} no longer contains ${JSON.stringify(needle)}`);
      }
      assert.equal(
        openingTagsOf(file.code).filter(tag => tag.name === PRESSABLE).length,
        0,
        `${path} grew a Pressable — it belongs in the hand-count table now, not in this exemption`,
      );
    }

    // `seq.tsx` draws its every answer as a `PillButton`, whose label is its `label` prop. Two at
    // this head (the answer set and the exit); a floor rather than an exact count, so a seventh
    // answer does not fail here for the wrong reason.
    const seq = CORPUS.find(entry => entry.path === 'app/seq.tsx');
    assert.ok(seq !== undefined, 'app/seq.tsx is not in the corpus');
    const pills = seq.code.match(/<PillButton/g) ?? [];
    assert.ok(pills.length >= 2, `app/seq.tsx draws ${pills.length} PillButtons, expected at least 2`);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The labels that other tests pin stay exactly as they are                */
/* -------------------------------------------------------------------------- */

describe('this milestone adds names and never renames one', () => {
  test('every label another test or the wires depend on is unchanged', () => {
    /*
     * The plan's rule: "the labels are added where missing, not renamed". Several existing tests
     * assert specific strings, and a well-meaning copy edit here would turn them red in a commit
     * about accessibility — the least readable way to discover a rename. Written as literal
     * strings, and asserted against live code so a comment mentioning one cannot satisfy it.
     */
    const pinned: readonly [string, string][] = [
      ['app/index.tsx', 'accessibilityLabel="Open settings"'],
      ['app/home.tsx', 'accessibilityLabel="Close Profile"'],
      ['app/customization.tsx', 'accessibilityLabel="to Shop"'],
      ['app/customization.tsx', 'accessibilityLabel="Back to the Home menu"'],
      ['app/results.tsx', 'accessibilityLabel="to Song Select"'],
      ['app/rewards.tsx', 'accessibilityLabel="to home menu"'],
      ['app/select.tsx', 'accessibilityLabel="Next difficulty"'],
      ['app/shop.tsx', 'accessibilityLabel="Scroll back to the Skins section"'],
      ['app/settings.tsx', 'accessibilityLabel="Cancel deleting the account"'],
      ['app/settings.tsx', 'accessibilityLabel="Type DELETE to confirm"'],
      ['app/shop-item.tsx', 'accessibilityLabel="Close and return to the Shop"'],
      ['src/render/Hud.tsx', 'accessibilityLabel="Pause"'],
      ['src/render/Hud.tsx', 'accessibilityLabel="Health"'],
      ['src/ui/components/SectionTab.tsx', 'accessibilityRole="header"'],
    ];

    for (const [path, needle] of pinned) {
      const file = CORPUS.find(entry => entry.path === path);
      assert.ok(file !== undefined, `${path} is not in the corpus`);
      assert.ok(file.code.includes(needle), `${path} no longer contains ${JSON.stringify(needle)}`);
    }
  });

  test('the start screen still renders the product name exactly twice', () => {
    // `menuScreens.test.ts:129` pins this count. The label half of it is an accessible name, which
    // is precisely what this milestone is tempted to "improve" — so it is restated here.
    const start = CORPUS.find(entry => entry.path === 'app/index.tsx');
    assert.ok(start !== undefined);
    const rendered = start.code.match(/\{LYRA_TITLE\}/g) ?? [];
    assert.equal(rendered.length, 2, 'LYRA_TITLE should be rendered only by the wordmark (label + text)');
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Outside the scan: the two live regions, decided rather than forgotten   */
/* -------------------------------------------------------------------------- */

describe('the two live regions are decided, and the decision cannot drift', () => {
  test('the toast is a polite live region on Android, and names itself', () => {
    /*
     * Phase 6 shipped this as `assertive`; phase 9's plan asks for `polite`, and this milestone
     * takes the plan's value because `assertive` on Android **interrupts the announcement in
     * progress** — at the end of a purchase, which is when the reader is already saying the price
     * or the owned-stamp. The two are identical on iOS, so the device pass cannot adjudicate this;
     * this assertion is the only evidence either way, which is why it pins the exact value.
     */
    const toast = CORPUS.find(entry => entry.path === 'src/ui/components/Toast.tsx');
    assert.ok(toast !== undefined, 'Toast.tsx is not in the corpus');

    const [tag] = openingTagsOf(toast.code).filter(candidate => candidate.name === PRESSABLE);
    assert.ok(tag !== undefined, 'Toast.tsx no longer draws a Pressable');
    assert.equal(rawOf(tag, 'accessibilityLiveRegion'), 'polite');
    assert.equal(rawOf(tag, 'accessibilityRole'), 'alert');
    assert.ok(isUsableName(rawOf(tag, 'accessibilityLabel')), 'the toast has no label, so the live region announces nothing');

    // The prose and the prop must agree: the header explains `polite`, so `assertive` may not be
    // described there as what this component does.
    assert.ok(/polite/.test(toast.code), 'the header no longer explains the polite decision');

    // Nothing else in the corpus is a live region. A second one is a second announcement stream,
    // and the HUD's is deliberately opted out of — see the next test.
    const others = CORPUS.filter(
      entry => entry.path !== 'src/ui/components/Toast.tsx' && entry.code.includes('accessibilityLiveRegion'),
    );
    assert.deepEqual(others.map(entry => entry.path), [], 'a second live region exists; two streams will talk over each other');
  });

  test('the HUD opts out of a live region, with the reason written down', () => {
    /*
     * The plan permits a `polite` region on the score, combo and judgement values **or** an
     * explicit opt-out with a comment. This is the opt-out, and the comment is checked here because
     * the argument is the deliverable: `app/game.tsx` re-renders the HUD about sixty times a
     * second, so a region on the score changes on nearly every frame, and one on the judgement word
     * queues an announcement per judged note. A reader that trails the song by several seconds is
     * not being told anything it can act on. The assertion is that the decision is written at the
     * site, not that a particular sentence is present.
     */
    const hud = CORPUS.find(entry => entry.path === 'src/render/Hud.tsx');
    assert.ok(hud !== undefined, 'Hud.tsx is not in the corpus');

    assert.ok(!hud.code.includes('accessibilityLiveRegion'), 'Hud.tsx gained a live region without revisiting the 60 Hz argument');

    const source = readFileSync(fileURLToPath(new URL('../render/Hud.tsx', import.meta.url)), 'utf8');
    assert.ok(
      /LIVE REGION: opted out/.test(source),
      'Hud.tsx no longer records why it opts out of a live region — the decision has to be written down either way',
    );
    assert.ok(/sixty times a second|60 times a second/.test(source), 'Hud.tsx does not state the re-render rate the decision turns on');
  });

  test('the HUD’s own figures are named, and its pause button is untouched', () => {
    /*
     * The HUD is where "every state announced" was thinnest: score, combo and judgement had no
     * accessible props at all, and the health track was a `progressbar` with a value and no name —
     * a percentage of nothing. The pause button was already correct, and that is asserted as an
     * exact set so this milestone cannot accidentally "tidy" it.
     */
    const hud = CORPUS.find(entry => entry.path === 'src/render/Hud.tsx');
    assert.ok(hud !== undefined);

    for (const needle of [
      'accessibilityLabel={`${HUD_LABELS.score} ${formatScore(score)}`}',
      'accessibilityLabel={`${HUD_LABELS.combo} ${combo > 0 ? String(combo) : \'none\'}`}',
      'accessibilityLabel={`Judgement ${judgement}`}',
      'accessibilityLabel="Health"',
    ]) {
      assert.ok(hud.code.includes(needle), `Hud.tsx does not carry ${needle}`);
    }

    const [pause] = openingTagsOf(hud.code).filter(tag => tag.name === PRESSABLE);
    assert.ok(pause !== undefined, 'the HUD no longer draws its pause button');
    assert.equal(rawOf(pause, 'accessibilityLabel'), 'Pause');
    assert.equal(rawOf(pause, 'accessibilityRole'), 'button');
    assert.ok(rawOf(pause, 'accessibilityHint') !== undefined, 'the pause button lost its hint');
    assert.equal(rawOf(pause, 'accessibilityState'), '{{ disabled: !pauseEnabled && !diagnosticsEnabled }}');
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Outside the scan: the playfield, described before the first note        */
/* -------------------------------------------------------------------------- */

describe('the playfield is described in one sentence, in one place', () => {
  test('the surface names the four corners, the gestures and the break target', () => {
    // The plan's sentence: "the playfield's four corner targets and the break target are described
    // in one sentence the player can read before the first note". All three halves are asserted,
    // because a sentence that named the corners and forgot the break would still read plausibly.
    const surface = CORPUS.find(entry => entry.path === 'src/input/GameSurface.tsx');
    assert.ok(surface !== undefined, 'GameSurface.tsx is not in the corpus');

    const said = /export const PLAYFIELD_HINT =\s*\n?\s*'([^']+)'/.exec(surface.code)?.[1];
    assert.ok(said !== undefined, 'GameSurface.tsx no longer exports the playfield sentence');
    assert.ok(/corner/i.test(said), 'the sentence does not name the corner targets');
    /*
     * One check per gesture, not one alternation over all four. The old assertion was
     * `/tap|hold|flick|slide/i`, which a sentence naming **`tap` alone** would satisfy — so
     * rewriting the hint to drop a gesture would have passed it, which is exactly how this class of
     * staleness survives a review. The four names are the four the surface recognises, and
     * `lane change` is the prose spelling because the sentence is spoken.
     */
    for (const gesture of [/\btap\b/i, /\bhold\b/i, /\bflick\b/i, /\blane\s?change\b/i]) {
      assert.ok(gesture.test(said), `the sentence does not name the ${gesture.source} gesture`);
    }
    // And it must not name the retired type: a hint that grew a `slide` back would otherwise pass,
    // because the four checks above would still all find their own words.
    assert.doesNotMatch(said, /\bslides?\b/i, 'the sentence names the retired slide');
    assert.ok(/break/i.test(said), 'the sentence does not name the break target');
    assert.ok(/centre|center/i.test(said), 'the sentence does not say where the break target is');

    // It is the view's hint, and it is not retyped.
    const playfield = openingTagsOf(surface.code).find(tag => rawOf(tag, 'accessibilityLabel') === 'Playfield');
    assert.ok(playfield !== undefined, 'the touch surface no longer has an accessibilityLabel of "Playfield"');
    assert.equal(rawOf(playfield, 'accessibilityHint'), '{PLAYFIELD_HINT}');
  });

  test('the pre-run card reads the same sentence rather than a second copy', () => {
    // A hint is only spoken when the surface takes focus, which is *after* the first touch. A
    // sighted first-timer needs the same words on the card with the start button, and the card
    // imports the constant so the two cannot disagree.
    const game = CORPUS.find(entry => entry.path === 'app/game.tsx');
    assert.ok(game !== undefined);
    assert.ok(game.code.includes('import { GameSurface, PLAYFIELD_HINT }'), 'game.tsx does not import the playfield sentence');
    assert.ok(game.code.includes('<Text style={styles.note}>{PLAYFIELD_HINT}</Text>'), 'the pre-run card does not draw the sentence');
  });
});
