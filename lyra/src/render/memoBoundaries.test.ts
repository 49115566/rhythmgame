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
   * The lane data props — phase 4, milestone 4's half of the same argument.
   *
   * `Playfield` used to take `rowCount`, a number, which could not help but be stable. It now takes
   * the session's lane picture: two lane arrays and a six-key target record. `session.ts` derives
   * all three from the run, and the route memoises that derivation on `laneSignatureOf(state)` —
   * because `state` itself moves on every one of the ~60 rendered frames a second, so
   * `lanePictureOf(state)` would otherwise be called per frame and handed to `Playfield` as three
   * fresh values. The `memo` would then never bail out, and the failure is invisible: the component
   * is wrapped, the code reads right, and the only symptom is six rails × three strokes, the
   * diamond and the six targets rebuilt sixty times a second — the exact cost phase 9 removed.
   *
   * So the assertions are about the **call site**, scanned with comments stripped for the reason
   * this file's header gives: `app/game.tsx` explains the hazard in prose beside the props.
   */
  test('the playfield’s lane data props are passed by identity, never built inline', () => {
    const live = liveCodeOf(GAME_ROUTE);

    const element = /<Playfield\b[\s\S]*?\/>/.exec(live);
    assert.ok(element !== null, 'the <Playfield … /> element was not found in app/game.tsx');
    const body = element[0];

    for (const prop of ['liveLanes', 'fluxLanes', 'targets']) {
      // Presence is part of the claim and typecheck cannot enforce it: all three are optional, so a
      // forgotten wiring compiles and draws the default picture — six solid targets on whichever
      // rails the default live set happens to be, with no target ever a ghost.
      assert.ok(
        new RegExp(`\\b${prop}=\\{`).test(body),
        `${prop} must be passed to <Playfield />. It is optional, so omitting it typechecks and ` +
          'silently draws the default picture — every lane solid, nothing in flux.',
      );
      assert.ok(
        !new RegExp(`\\b${prop}=\\{\\[`).test(body) && !new RegExp(`\\b${prop}=\\{\\{`).test(body),
        `${prop} is passed to <Playfield /> as an inline array or object literal. That is a new ` +
          'identity on every render, so the memo never bails out — pass a `useMemo`ed value.',
      );
      // And the value is a reference — an identifier or a member expression (`picture.live`), not a
      // call. A `lanePictureOf(state)` here would be the same defect with a different shape.
      assert.match(
        body,
        new RegExp(`\\b${prop}=\\{[\\w$.]+\\}`),
        `${prop} must be an identifier or a member expression, not an expression the route ` +
          're-evaluates every frame',
      );
    }

    assert.ok(
      !/\browCount=/.test(body),
      '`rowCount` is gone: the playfield draws a lane **set**, and a count can only be sliced into a ' +
        'prefix — see playfield.test.ts’s "Playfield’s live code assumes no lane prefix"',
    );

    // The memoised derivation itself, mirroring the `layout` and `pauseFromHud` assertions above: the
    // picture must be `useMemo`ed **on the signature**, or it is a fresh value every frame and the
    // three prop assertions above are being handed the result of a per-frame rebuild.
    assert.match(
      live,
      /const picture = useMemo\(\(\) => lanePictureOf\(state\), \[laneSignatureOf\(state\)/,
      '`picture` must be `useMemo(() => lanePictureOf(state), [laneSignatureOf(state), …])`. Without ' +
        'the memo keyed on the signature, three fresh lane values reach <Playfield /> every frame and ' +
        'its memo never bails out.',
    );
  });

  /*
   * The arc layer's props — phase 4, milestone 5, and the same argument one sibling over.
   *
   * `LaneChanges` is `memo`-wrapped like `Playfield`, and its props are the picture's own `arcs`
   * array, the route's single decoded sheet, one atlas frame and the memoised layout's centre. All of
   * those keep their identity across the ~60 renders a second, so the memo holds and the layer mounts
   * once per run — the fill and the window then animate entirely on the UI runtime from `songTime`.
   *
   * The failure this catches is the quiet one: `arcs={lanePictureOf(state).arcs}` or
   * `centre={{ x: …, y: … }}` in the element is a fresh value every frame, so `memo` never bails out
   * and every arc's `useDerivedValue` is rebuilt sixty times a second — JS-thread work for a picture
   * already being animated elsewhere. Invisible to `typecheck`, and the only symptom is jank.
   */
  test('the arc layer’s props are passed by identity, never rebuilt at the call site', () => {
    const live = liveCodeOf(GAME_ROUTE);

    const element = /<LaneChanges\b[\s\S]*?\/>/.exec(live);
    assert.ok(element !== null, 'the <LaneChanges … /> element was not found in app/game.tsx');
    const body = element[0];

    for (const prop of ['arcs', 'image', 'frame', 'centre', 'songTime']) {
      assert.ok(
        new RegExp(`\\b${prop}=\\{`).test(body),
        `${prop} must be passed to <LaneChanges />; the layer draws nothing without it`,
      );
      // An identifier or a member expression — `picture.arcs`, `layout.centre` — never a literal, a
      // call, or an inline object. `lanePictureOf(state)` here would be the same defect as `.map`.
      assert.match(
        body,
        new RegExp(`\\b${prop}=\\{[\\w$.]+\\}`),
        `${prop} must be an identifier or a member expression, not an expression the route ` +
          're-evaluates every frame — a fresh value defeats the layer’s memo.',
      );
    }

    // The layer is memoised at all, and the route did not resolve a second skin for it: one place
    // decides a run's skin (`noteSkin.test.ts` asserts that count), so the marker's frame is passed.
    assert.match(liveCodeOf('./LaneChanges.tsx'), /export const LaneChanges = memo\(/, 'LaneChanges must be memo-wrapped');
    assert.ok(!/\bskin=\{/.test(body), 'the arc layer takes the marker’s frame, not a second `skin=`');
    assert.match(
      live,
      /const laneChangeFrame = useMemo\(\(\) => frameFor\(runSkin, 'laneChange'\), \[runSkin\]\)/,
      'the marker’s frame must be resolved once from the run’s skin (`frameFor` is a frozen table ' +
        'read), not per render',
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

    // Both culls are present: the travel bound for a tapping note, and the duration bound for a
    // hold (`layout.ts#isHoldVisible`). The second one exists because the first culled a hold about
    // 204 ms after its head landed — see `playfield.test.ts`'s hold-visibility case.
    assert.match(
      live,
      /isNoteVisible\(travelProgress\)/,
      'NoteSprite must call `isNoteVisible`. Without it every note in the chart is drawn at opacity ' +
        '0 — a full scene-graph entry and a fresh transform array per frame per note — which is the ' +
        'per-frame cost that scales with chart length rather than with what is on screen.',
    );
    assert.match(
      live,
      /isHoldVisible\(noteTimeMs, holdEndMs, songTime\.value, travelMs\)/,
      'a hold must be culled by its own span, not by the travel bound: its tail is due up to twice ' +
        '`travelMs` after its head, so the travel bound hides it while the player is still holding it.',
    );

    // The cull has to be *in front of* the allocation, not merely present: an early return after
    // the transform is built would allocate exactly as before and save nothing. The search starts
    // *after* the cull, because `HIDDEN_NOTE`'s own (shared, allocation-free) transform is declared
    // above the component and would otherwise be the first match.
    const cull = live.indexOf('if (!visible) return HIDDEN_NOTE;');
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
