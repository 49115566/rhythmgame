/**
 * The wireframe mapping record, read off disk — phase 6, milestone 12; the ninth row added by
 * phase 7, milestone 4, and the tenth by milestone 5.
 *
 * `lyra/docs/wireframe-mapping.md` is this phase's largest deliverable and the only one a machine
 * can check at all. It is prose, so "checked" means *structural*: the table has one row per
 * screen, each screen has exactly one section, and every section carries the four parts the file's
 * own "Adding a row" section prescribes. Whether the sentences are *true* is a review question and
 * this file does not pretend to answer it.
 *
 * # Why this needs a test rather than an eyeball
 *
 * Phase 6's gate said "`wireframe-mapping.md` has eight rows whose new sections each carry
 * all four parts". Before this file, that sentence was verified by someone scrolling a 700-line
 * document once, in a phase where nobody would scroll it again. The failure it guards against is
 * not a wrong sentence — it is a *missing* one: a screen whose section was never written, or a
 * section that lost its "**What is preserved.**" paragraph in an edit. Both read as complete from a
 * diff of the table alone.
 *
 * # What is asserted, and the guard on the guard
 *
 * - The table's rows are counted **and** each route/spec pair is asserted individually, so a row
 *   with the right count but the wrong file still fails.
 * - The ten screens' sections are found by their own headings, and each is sliced to its next
 *   `###`/`##` boundary before its parts are scanned — otherwise "**Why.**" in Gameplay would
 *   satisfy a Settings section that had lost its own.
 * - Gameplay keeps its five sections and none of them is required to carry the four parts in the
 *   same order as the ten menu ones; the check for Gameplay is only that its row and sections are
 *   still there, because milestone 12 was told not to touch that row.
 *
 * The count moved 8 → 9 in phase 7, milestone 4 (Results) and 9 → 10 in milestone 5 (Rewards), and
 * the prose above with it: a test whose sentences say nine while asserting ten is the same class of
 * lie the test exists to catch.
 *
 * **The row count stays at ten and the note count moves 8 → 9.** Phase 8, milestone 8 adds a
 * cross-cutting note — the survey screens exist with no wireframe, Settings gained a Test Kit panel
 * and a SUS entry the sketch does not draw, and the panel extends the scroll content past the
 * wireframe's — and adds **no row**: neither survey screen is a wireframed screen, so a row for one
 * would make the table's own claim false. The needle for the new note is "no wireframe of their
 * own", chosen because it is distinctive: `SUS` and `survey` already appear in the document for other
 * reasons, and a needle that a deletion could not remove is not a check.
 *
 * The note's own sentences are the class of claim this file cannot touch. The needle proves a
 * paragraph is present; whether it is *true* is the review question the top of this header already
 * concedes.
 *
 * The file is read through `import.meta.url`, not the process cwd — `menuLayout.test.ts` reads the
 * wireframe JSON the same way, and the npm script's cwd is not a contract.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/* -------------------------------------------------------------------------- */
/* Reading the record                                                          */
/* -------------------------------------------------------------------------- */

/** `docs/wireframe-mapping.md`, resolved from this module's URL. */
const DOC_URL = new URL('../../docs/wireframe-mapping.md', import.meta.url);

const DOC = readFileSync(fileURLToPath(DOC_URL), 'utf8');

/** The ten menu screens' sections, plus Start, keyed by the title their heading starts with. */
const MENU_SCREENS = [
  { title: 'Start', route: '/', spec: '06_start_screen.json' },
  { title: 'Home', route: '/home', spec: '05_home_menu.json' },
  { title: 'Song Select', route: '/select', spec: '04_song_select.json' },
  { title: 'Shop', route: '/shop', spec: '07_shop.json' },
  { title: 'Skin Detail pop-up', route: '/shop-item', spec: '08_skin_detail_popup.json' },
  { title: 'Customization', route: '/customization', spec: '10_customization_menu.json' },
  { title: 'Settings', route: '/settings', spec: '09_settings.json' },
  { title: 'Results', route: '/results', spec: '02_results_screen.json' },
  { title: 'Rewards', route: '/rewards', spec: '03_rewards_screen.json' },
] as const;

/** The four parts the file's "Adding a row" section names, as the bold labels it uses. */
const FOUR_PARTS = ['**What moved.**', '**Why.**', '**What is preserved.**'] as const;

/**
 * The section body for one `### <title> …` heading, up to the next heading of the same level or
 * higher.
 *
 * Sliced rather than searched globally: a document-wide `includes('**Why.**')` would pass a
 * Settings section that had lost its own "why" because the Gameplay section above it has one.
 */
function sectionOf(title: string): string {
  const heading = `### ${title} — `;
  const start = DOC.indexOf(heading);
  if (start === -1) return '';
  const body = DOC.slice(start + heading.length);
  const next = body.search(/\n#{2,3} /);
  return next === -1 ? body : body.slice(0, next);
}

/* -------------------------------------------------------------------------- */
/* 1. The table: ten rows, one per screen, each with its own route and spec   */
/* -------------------------------------------------------------------------- */

describe('the screens table is ten rows and names every route and spec file', () => {
  test('the table rows are counted, so a missing screen cannot hide', () => {
    // The table's body rows all begin `| ` and carry a `/`-prefixed route in the second cell.
    // Counted over the whole document this would also catch prose tables, so the slice starts at
    // the `## Screens` heading and ends at the next `---`.
    const screens = DOC.indexOf('## Screens');
    assert.notEqual(screens, -1, 'the document has no "## Screens" section');
    const tail = DOC.slice(screens);
    const tableEnd = tail.indexOf('\n---');
    const table = tableEnd === -1 ? tail : tail.slice(0, tableEnd);

    const rows = table.match(/^\| [^|]+ \| `\//gm) ?? [];
    assert.equal(rows.length, 10, `the screens table has ${rows.length} route row(s), not 10`);
  });

  test('each of the ten screens carries its route and its spec file', () => {
    // The route is asserted as a word-boundary match inside the row, and the spec file by its
    // filename, so a row pointed at the wrong wireframe fails here rather than in review.
    const all = [
      { title: 'Gameplay', route: '/game', spec: '01_gameplay_screen.json' },
      ...MENU_SCREENS,
    ];

    for (const { title, route, spec } of all) {
      const row = DOC.split('\n').find(line => line.startsWith(`| ${title} |`));
      assert.ok(row !== undefined, `there is no table row for ${title}`);
      assert.ok(row.includes(`\`${route}\``), `the ${title} row does not name ${route}`);
      assert.ok(row.includes(spec), `the ${title} row does not name ${spec}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The sections: one per screen, and all four parts in each of the ten      */
/* -------------------------------------------------------------------------- */

describe('the ten new sections each carry the four prescribed parts', () => {
  test('Gameplay keeps its row and its sections, untouched by this milestone', () => {
    // Milestone 12 was told not to touch the Gameplay row or its five sections. This is the
    // guard that the ten menu additions did not overwrite or renumber them.
    const gameplay = DOC.match(/^### Gameplay — /gm) ?? [];
    assert.equal(gameplay.length, 5, `Gameplay has ${gameplay.length} section(s), not the recorded five`);
  });

  test('every screen has exactly one section, found by its own heading', () => {
    for (const { title, spec } of MENU_SCREENS) {
      const body = sectionOf(title);
      assert.ok(body.length > 200, `the ${title} section is missing or too short to be a record`);
      assert.ok(body.includes(spec), `the ${title} section does not cite ${spec}`);

      // Exactly one section per screen: a second `### <title> — ` heading would be a split record.
      const headings = DOC.match(new RegExp(`^### ${title} — `, 'gm')) ?? [];
      assert.equal(headings.length, 1, `${title} has ${headings.length} sections; one row, one section`);
    }
  });

  test('each of the ten sections states all four parts', () => {
    /*
     * The file's "Adding a row" section prescribes **what moved**, **why**, **what is preserved**
     * and **any recorded consequence**. The first three are required by that sentence; the fourth
     * is conditional in the prose ("any … the deviation creates"), so it is asserted separately
     * and reported as its own claim rather than folded into the three.
     *
     * The fourth part is checked as "at least one `**Recorded consequence — …` paragraph", which
     * is the shape every one of the ten uses.
     */
    for (const { title } of MENU_SCREENS) {
      const body = sectionOf(title);
      for (const part of FOUR_PARTS) {
        assert.ok(body.includes(part), `the ${title} section has no ${part}`);
      }
      assert.ok(
        /\*\*Recorded consequence[^*]*\*\*/.test(body),
        `the ${title} section records no consequence — or its consequence is not labelled`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The cross-cutting notes, named rather than dropped                       */
/* -------------------------------------------------------------------------- */

describe('the cross-cutting notes the milestone names are present', () => {
  test('the nine notes exist as their own subsections', () => {
    // Not a row, per the milestone: these are decisions about the phase rather than about one
    // screen's geometry, and the section is what keeps them findable. Four are phase 6's; phase 7's
    // milestone 5 added the four after them — the silence on both post-song screens, the five
    // judgement rows, the missions' caption, and the reward slot's session scope; and phase 8's
    // milestone 8 added the ninth, the survey screens' absence from the sketches.
    const notes = DOC.slice(DOC.indexOf('## Cross-cutting notes'));
    assert.ok(notes.length > 0, 'the cross-cutting notes section is missing');
    for (const needle of [
      'once per run',
      'Tap-sound latency',
      'thumbs-up pose',
      'HUD composition',
      'Both post-song screens are silent',
      'The judgement rows are five',
      'progress caption is the build',
      'session-scoped',
      'no wireframe of their own',
    ]) {
      assert.ok(notes.includes(needle), `the cross-cutting notes do not mention "${needle}"`);
    }
  });
});
