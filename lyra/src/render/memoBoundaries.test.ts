/**
 * The render memo boundaries, made checkable — the overload fix's guard.
 *
 * `app/game.tsx` re-renders about sixty times a second while a song plays, because the session's
 * `songTimeMs` lives in the state object the route renders. `NoteLayer` was `memo`ed for that
 * reason from the start; the playfield's static art and the HUD beside it were not, so the
 * background `Image`, six lanes of stacked strokes, the diamond, the five targets and seven
 * `stageStyle` results were rebuilt on every one of those frames.
 *
 * # Why a source scan rather than a render test
 *
 * Both components import `@shopify/react-native-skia` / `react-native`, so `node --test` cannot
 * load them — the same constraint that put `layout.ts` and `countdown.ts` where they are. What
 * *can* be checked is the two properties that make a `memo` worth having:
 *
 * 1. the component is actually wrapped, and
 * 2. **the call site does not hand it a fresh function every render**, which is the way a `memo`
 *    silently stops working while looking correct.
 *
 * Property 2 is the one that bites. An inline `onPause={() => …}` defeats `memo` on every frame,
 * and the failure is invisible: the component is wrapped, the code reads right, and the only
 * symptom is the jank this work exists to remove. So a comment-stripped scan asserts the HUD's
 * callbacks are identifiers.
 *
 * Comments are stripped first, for the reason `playfield.test.ts` gives: these files *explain* the
 * inline-arrow hazard in prose, so a naive text scan fails on the explanation of its own fix.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/** The file's live code: block and line comments removed. */
function liveCodeOf(relative: string): string {
  const source = readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '\n')
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

/** The game route is two directories up from `src/render`. */
const GAME_ROUTE = '../../app/game.tsx';

describe('the render memo boundaries hold', () => {
  test('the comment stripper still leaves live code, so the scans below are not vacuous', () => {
    for (const relative of ['./Playfield.tsx', './Hud.tsx', GAME_ROUTE]) {
      const live = liveCodeOf(relative).split('\n').filter(line => line.trim().length > 0).length;
      assert.ok(live > 20, `${relative}: only ${live} live lines survived the stripper — the pattern is wrong`);
    }
  });

  test('Playfield is exported through memo, not as a plain function component', () => {
    const live = liveCodeOf('./Playfield.tsx');
    assert.match(
      live,
      /export const Playfield = memo\(/,
      'Playfield.tsx must export `const Playfield = memo(function Playfield(…) …)` — rebuilds the ' +
        'background, rails, diamond and targets on every one of ~60 renders a second otherwise',
    );
    assert.ok(!/export function Playfield\(/.test(live), 'a plain `export function Playfield` is the regression');
  });

  test('Hud is exported through memo', () => {
    const live = liveCodeOf('./Hud.tsx');
    assert.match(live, /export const Hud = memo\(/, 'Hud.tsx must export `const Hud = memo(…)`');
    assert.ok(!/export function Hud\(/.test(live), 'a plain `export function Hud` is the regression');
  });

  test('the HUD call site passes callbacks by identity, not as inline arrows', () => {
    const live = liveCodeOf(GAME_ROUTE);

    // The element itself, from `<Hud` to its closing `/>`.
    const element = /<Hud\b[\s\S]*?\/>/.exec(live);
    assert.ok(element !== null, 'the <Hud … /> element was not found in app/game.tsx');
    const body = element[0];

    for (const prop of ['onPause', 'onToggleDiagnostics']) {
      assert.ok(
        new RegExp(`\\b${prop}=\\{`).test(body),
        `${prop} must be passed to <Hud />; without it the HUD cannot be memoised against it`,
      );
      assert.ok(
        !new RegExp(`\\b${prop}=\\{\\(`).test(body) && !new RegExp(`\\b${prop}=\\{function`).test(body),
        `${prop} is passed to <Hud /> as an inline function. That hands the memoised component a new ` +
          'identity on every frame, so the memo never bails out. Hoist it into a `useCallback`.',
      );
    }

    // And the hoisted callback the HUD receives is one.
    assert.match(
      live,
      /const pauseFromHud = useCallback\(/,
      'pauseFromHud must be a `useCallback` — see the comment beside its declaration',
    );
  });

  test('the playfield’s props are stable for a run', () => {
    /*
     * `Playfield`'s memo only holds if its props keep their identity. Three of the four are
     * checked here because they are the ones a call site can break by computing inline: the
     * layout must be memoised on the canvas width, and the two table lookups must be module
     * handles rather than fresh object literals.
     */
    const live = liveCodeOf(GAME_ROUTE);

    assert.match(
      live,
      /const layout = useMemo<GameplayLayout>\(/,
      '`layout` must stay `useMemo`ed: a fresh layout object every render would defeat the memo ' +
        'even though its contents never change',
    );

    const element = /<Playfield\b[\s\S]*?\/>/.exec(live);
    assert.ok(element !== null, 'the <Playfield … /> element was not found in app/game.tsx');
    const body = element[0];

    assert.match(body, /background=\{BACKGROUNDS\[/, 'the background must be a registry handle, not a literal');
    assert.match(body, /palette=\{SONG_PALETTE\[/, 'the palette must be the shared table row, not a literal');
    assert.ok(
      !/background=\{\{/.test(body) && !/palette=\{\{/.test(body),
      'an object literal prop would be a new identity on every render and defeat the memo',
    );
  });

  /*
   * The note cull, which existed for four milestones without being called.
   *
   * `layout.ts#isNoteVisible` was written and tested in milestone 5 and then never used: every note
   * in the chart — 199 on Neon Skyline Expert — was drawn at opacity 0 rather than skipped, and each
   * one rebuilt a `transform` array and four transform objects on every frame. That is the one
   * render cost in this file that scales with *chart length* rather than with what is on screen, and
   * it is invisible to every other check: the function is correct, the sprite is correct, and the
   * only symptom is a UI thread doing sixty frames a second of work for a picture nobody can see.
   *
   * A unit test cannot catch it, because the defect is "nothing calls this" — so the assertion is
   * on the call, and it is made against live code with comments stripped.
   */
  test('NoteSprite actually consults the cull, and returns nothing when it fires', () => {
    const live = liveCodeOf('./NoteSprite.tsx');

    assert.match(
      live,
      /isNoteVisible\(progress\)/,
      'NoteSprite must call `isNoteVisible`. Without it every note in the chart is drawn at opacity ' +
        '0 — a full scene-graph entry and a fresh transform array per frame per note — which is the ' +
        'per-frame cost that scales with chart length rather than with what is on screen.',
    );

    // The cull has to be *in front of* the allocation, not merely present: an early return after
    // the transform is built would allocate exactly as before and save nothing. The search starts
    // *after* the cull, because `HIDDEN_NOTE`'s own (shared, allocation-free) transform is declared
    // above the component and would otherwise be the first match.
    const cull = live.indexOf('isNoteVisible(progress)');
    assert.ok(cull !== -1, 'the cull call was not found');
    const allocation = live.indexOf('transform: [', cull);
    assert.ok(allocation !== -1, 'the visible branch’s transform array was not found after the cull');
    assert.ok(
      cull < allocation,
      'the cull must be checked before the transform array is built — a check after it saves no work',
    );

    // And it must return the shared value rather than a fresh literal, or the cull still allocates.
    assert.match(
      live,
      /return HIDDEN_NOTE;/,
      'an off-screen note must return the shared `HIDDEN_NOTE`, not a fresh object per frame',
    );
  });
});
