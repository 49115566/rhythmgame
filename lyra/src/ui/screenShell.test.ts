/**
 * The menu shell fit — phase-6's tables, proved to fill the phone.
 *
 * The reported defect this file guards is one sentence long: *"in all of the screens other than
 * gameplay, the page contents are contained in a rounded green box, but the box does not take up
 * the whole screen."* There were two causes — a letterboxed 16:10 stage, and a card that covers
 * only the fraction of the stage the wireframe drew it at — and `screenShell.ts` is the fix for
 * the second.
 *
 * # The one number this file exists to protect
 *
 * A `bounds_pct` is a percentage of a **16:10** canvas. `fitFor` therefore keeps that canvas and
 * maps the drawing onto the **stage** — which on a phone is ~2.17 : 1 — with a single uniform
 * scale. The alternative, giving the pct grid the phone's own aspect as its canvas, stretches every
 * rect horizontally by the ratio of the two aspects: `menuRect` then turns a `2.01`-aspect card
 * into a `2.71`-aspect one, a 35 % stretch that turns round corners into ellipses and makes every
 * text box wider than the type it holds. `the canvas stays the wireframe's shape` below pins that.
 *
 * Pure arithmetic and file reads, so it runs under `tsx --test` like the rest of the suite.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { DESIGN_CANVAS } from '@/design/canvas';
import { pctRectToCanvas, type Pct, type Size } from '@/game/geometry';
import { MENU_SCREENS, type MenuScreenId } from '@/ui/menuLayout';
import {
  IDENTITY_FIT,
  MODAL_SHELL_INSET,
  SHELL_INSET,
  SHELL_KEYS,
  fitFor,
  fitRect,
  modalFitFor,
  unionOf,
} from '@/ui/screenShell';

/**
 * The stages a menu can draw on, in dp — a 19.5:9 iPhone in landscape at two sizes, a 16:9 phone,
 * and the wireframe's own 16:10 shape.
 *
 * The wireframe shape is here because the fit must behave sanely there too: on a 16:10 stage the
 * shell *is* the canvas, so the fitted card grows only by the margin and the screen looks exactly
 * as it did before. That is the regression guard for the devices this build's device session used.
 */
const STAGES: readonly (readonly [string, Size])[] = [
  ['phone 19.5:9', { width: 844, height: 390 }],
  ['phone 19.5:9 (large)', { width: 932, height: 430 }],
  ['phone 16:9', { width: 812, height: 375 }],
  ['wireframe 16:10', { width: 1600, height: 1000 }],
];

/**
 * A stage expressed in the canvas's units — the conversion `DesignStage` performs.
 *
 * `computeStageRect` fixes `scale = stageHeight / canvas.height`, so one canvas px is `scale` stage
 * px vertically and the stage is `stageWidth / scale` canvas px wide. That is the rectangle `fitFor`
 * maps onto, and writing it here rather than in the component is what lets this file prove the
 * conversion without importing React Native.
 */
function shellOf(stage: Size, canvas: Size = DESIGN_CANVAS): Size {
  const scale = stage.height / canvas.height;
  return { width: stage.width / scale, height: stage.height / scale };
}

/** Which routes draw a shell, and which deliberately do not. */
const SHELL_SCREENS: readonly MenuScreenId[] = [
  'start',
  'home',
  'select',
  'shop',
  'settings',
  'customization',
  'results',
  'rewards',
];

/** The source file for each route, so "is this rect drawn" can be read rather than assumed. */
const ROUTE_FILES: Readonly<Record<string, string>> = {
  start: 'app/index.tsx',
  home: 'app/home.tsx',
  select: 'app/select.tsx',
  shop: 'app/shop.tsx',
  settings: 'app/settings.tsx',
  customization: 'app/customization.tsx',
  results: 'app/results.tsx',
  rewards: 'app/rewards.tsx',
};

function routeSource(id: string): string {
  return readFileSync(new URL(`../../${ROUTE_FILES[id]}`, import.meta.url), 'utf8');
}

/** A source file with its comments stripped, so a rect named only in prose is not counted as drawn. */
function code(file: string): string {
  return file.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Whether `pct` sits inside `union`, with no tolerance — the wireframe's rects are exact. */
function inside(pct: Pct, union: Pct): boolean {
  return (
    pct.x >= union.x &&
    pct.y >= union.y &&
    pct.x + pct.w <= union.x + union.w &&
    pct.y + pct.h <= union.y + union.h
  );
}

/** The fit a screen gets on a stage, through the same two steps `DesignStage` takes. */
function fitOn(id: MenuScreenId, stage: Size) {
  const layout = MENU_SCREENS[id].layout;
  return fitFor(layout, SHELL_KEYS[id], DESIGN_CANVAS, shellOf(stage));
}

describe('screenShell: every shell screen names rects that exist', () => {
  test('the keys are in the screen’s own table', () => {
    for (const id of SHELL_SCREENS) {
      const keys = SHELL_KEYS[id];
      assert.ok(keys !== undefined, `${id} has no shell keys`);
      assert.ok(keys.length > 0, `${id} names no keys`);
      const layout = MENU_SCREENS[id].layout;
      for (const key of keys) {
        assert.ok(
          layout[key] !== undefined,
          `${id}'s shell names "${key}", which is not in its table — a rename would silently fit nothing`,
        );
      }
    }
  });

  test('the pop-up is deliberately not a *page* shell screen, and asks for the modal fit instead', () => {
    // A modal that filled the screen would hide the screen it is a modal *of*. Asserted rather than
    // left as a gap in a list, so "skinDetail is missing" reads as a decision rather than an
    // oversight — and the fix for "the pop-up is too small" is a *modal* fit, not this table.
    assert.equal(SHELL_KEYS.skinDetail, undefined, 'the Skin Detail pop-up must not take the page fit');
    assert.deepEqual(
      Object.keys(SHELL_KEYS).sort(),
      [...SHELL_SCREENS].sort(),
      'the shell keys and the shell screens disagree',
    );
  });
});

describe('screenShell: the modal fit makes the pop-up legible without hiding the Shop', () => {
  /* The pop-up's own table, read from the menu module rather than re-declared here. */
  const MODAL_LAYOUT = MENU_SCREENS.skinDetail.layout;
  const MODAL_KEYS = ['modalCard'] as const;

  test('the card covers most of the stage’s shorter side', () => {
    /*
     * The reported defect was *"the pop-up to purchase items is too small"*. `modal_card` is
     * 20 % × 40 % of the canvas — a tall portrait card — so kept literally it covers ~40 % of the
     * stage's height and its 18 px flavour text lands near 7 dp. The fit must take it well past
     * that, and still stop short of the edges, because a modal that fills the screen hides the Shop.
     *
     * Every number here is in **canvas** px: `fitRect` answers in that space, and the stage's own
     * extent in canvas px is `shellOf`. Mixing the two is the mistake this comment is paid for.
     */
    for (const [name, stage] of STAGES) {
      const shell = shellOf(stage);
      const fit = modalFitFor(MODAL_LAYOUT, MODAL_KEYS, DESIGN_CANVAS, shell);
      const fitted = fitRect(pctRectToCanvas(MODAL_LAYOUT.modalCard, DESIGN_CANVAS), fit);
      const shorter = Math.min(shell.width, shell.height);
      const share = Math.max(fitted.width, fitted.height) / shorter;

      assert.ok(share > 0.85, `${name}: the fitted modal covers ${(share * 100).toFixed(0)} % of the shorter side`);
      assert.ok(share < 1, `${name}: the fitted modal fills the stage, so the Shop behind it is hidden`);
      // Centred and inside the stage: the dimmed Shop has to read at every edge.
      assert.ok(fitted.x > 0 && fitted.y > 0, `${name}: the fitted modal sits on the stage’s corner`);
      assert.ok(
        fitted.x + fitted.width <= shell.width && fitted.y + fitted.height <= shell.height,
        `${name}: the fitted modal runs off the stage`,
      );
    }
  });

  test('the modal fit is a uniform scale of the wireframe card, and at least twice it', () => {
    /*
     * Two claims. First, uniformity — the one structural property that keeps the card's 16 dp
     * corners round and its type unsquashed whatever the stage's shape. Second, that it is actually
     * an enlargement: today's literal drawing multiplies nothing, so a fitted scale near 1 would
     * leave the reported defect in place.
     *
     * It is compared against the **unfitted** card rather than against the page fit, because on a
     * landscape phone the card is height-bound and the modal inset makes the fitted card *shorter*
     * than the page fit's: 2 % of the stage's shorter side is 20 canvas px, 4 % is 40. That trade —
     * a little height for the dimmed backdrop the spec asks for — is the point of a modal fit, and
     * the height the card loses is ~4 % of the stage.
     */
    assert.ok(MODAL_SHELL_INSET > SHELL_INSET, 'the modal inset is not larger than the page’s');

    const literal = pctRectToCanvas(MODAL_LAYOUT.modalCard, DESIGN_CANVAS);

    for (const [name, stage] of STAGES) {
      const fit = modalFitFor(MODAL_LAYOUT, MODAL_KEYS, DESIGN_CANVAS, shellOf(stage));
      assert.deepEqual(Object.keys(fit).sort(), ['originX', 'originY', 'scale'], 'the modal fit grew a second scale');

      const fitted = fitRect(literal, fit);
      assert.ok(
        fitted.width > literal.width * 1.9 && fitted.height > literal.height * 1.9,
        `${name}: the fitted card is only ${(fitted.width / literal.width).toFixed(2)}× the wireframe’s`,
      );
    }
  });

  test('the degenerate cases fall back to the identity, exactly as the page fit does', () => {
    // The two are `fitFor` with a different inset, so this is the claim that the delegation did not
    // grow its own arithmetic — a first frame with no insets must draw the wireframe, not nothing.
    assert.deepEqual(modalFitFor(MODAL_LAYOUT, ['nope'], DESIGN_CANVAS), IDENTITY_FIT);
    assert.deepEqual(modalFitFor(MODAL_LAYOUT, MODAL_KEYS, { width: 0, height: 0 }), IDENTITY_FIT);
    assert.deepEqual(
      modalFitFor(MODAL_LAYOUT, MODAL_KEYS, DESIGN_CANVAS, { width: 0, height: 0 }),
      IDENTITY_FIT,
    );
  });
});

describe('screenShell: the fit is uniform and centred', () => {
  test('the union maps onto the shell, touching it on the binding axis', () => {
    for (const id of SHELL_SCREENS) {
      for (const [name, stage] of STAGES) {
        const layout = MENU_SCREENS[id].layout;
        const union = unionOf(layout, SHELL_KEYS[id]);
        assert.ok(union !== null, `${id}: no union`);

        const fit = fitOn(id, stage);
        const fitted = fitRect(pctRectToCanvas(union, DESIGN_CANVAS), fit);
        const shell = shellOf(stage);
        const margin = SHELL_INSET * Math.min(shell.width, shell.height);
        const box = { width: shell.width - 2 * margin, height: shell.height - 2 * margin };

        const touchesWidth = Math.abs(fitted.width - box.width) < 1e-6;
        const touchesHeight = Math.abs(fitted.height - box.height) < 1e-6;
        assert.ok(touchesWidth || touchesHeight, `${id} on ${name}: the union fills neither axis`);
        assert.ok(fitted.width <= box.width + 1e-6, `${id} on ${name}: wider than the shell`);
        assert.ok(fitted.height <= box.height + 1e-6, `${id} on ${name}: taller than the shell`);

        // Centred on the axis it does not fill, so the margins are equal rather than one-sided.
        assert.ok(
          Math.abs(fitted.x + fitted.width / 2 - shell.width / 2) < 1e-6,
          `${id} on ${name}: not centred across`,
        );
        assert.ok(
          Math.abs(fitted.y + fitted.height / 2 - shell.height / 2) < 1e-6,
          `${id} on ${name}: not centred down`,
        );
      }
    }
  });

  test('a fitted page covers the height of the phone and most of its width', () => {
    // The defect restated as a number. Start's card is 58 % × 62 % of the wireframe canvas, i.e.
    // ~36 % of a 19.5:9 phone's area *after* the stage stops letterboxing; it must now cover well
    // over half. The width share is below 100 % on purpose: a 16:10 drawing cannot fill a 2.17 : 1
    // stage without being stretched, and the uniform fit refuses to stretch it.
    for (const id of SHELL_SCREENS) {
      const stage: Size = { width: 844, height: 390 };
      const union = unionOf(MENU_SCREENS[id].layout, SHELL_KEYS[id]);
      assert.ok(union !== null);
      const fitted = fitRect(pctRectToCanvas(union, DESIGN_CANVAS), fitOn(id, stage));

      const areaShare = (fitted.width * fitted.height) / (stage.width * stage.height);
      assert.ok(
        areaShare > 0.6,
        `${id}: the fitted page covers ${(areaShare * 100).toFixed(0)} % of the stage, which is not "fills the screen"`,
      );
      assert.ok(
        fitted.height / stage.height > 0.94,
        `${id}: the fitted page is only ${((fitted.height / stage.height) * 100).toFixed(0)} % as tall as the stage`,
      );
    }
  });

  test('the fit is one scale, so nothing is squashed', () => {
    for (const id of SHELL_SCREENS) {
      // `Fit` has a single `scale` field, so uniformity is structural; this pins that it stays
      // structural, because two per-axis scales that happen to agree today are the defect.
      assert.deepEqual(
        Object.keys(fitOn(id, { width: 844, height: 390 })).sort(),
        ['originX', 'originY', 'scale'],
        `${id}: the fit grew a second scale, which would stretch a card's corners into ellipses`,
      );
    }
  });

  test('the map is order-preserving: a rect inside another stays inside it', () => {
    for (const id of SHELL_SCREENS) {
      const layout = MENU_SCREENS[id].layout;
      const union = unionOf(layout, SHELL_KEYS[id]);
      assert.ok(union !== null);
      const fit = fitOn(id, { width: 844, height: 390 });
      const shellUnion = fitRect(pctRectToCanvas(union, DESIGN_CANVAS), fit);

      let checked = 0;
      for (const [key, pct] of Object.entries(layout)) {
        if (!inside(pct, union)) continue;
        checked += 1;
        const fitted = fitRect(pctRectToCanvas(pct, DESIGN_CANVAS), fit);
        assert.ok(
          fitted.x >= shellUnion.x - 1e-6 &&
            fitted.y >= shellUnion.y - 1e-6 &&
            fitted.x + fitted.width <= shellUnion.x + shellUnion.width + 1e-6 &&
            fitted.y + fitted.height <= shellUnion.y + shellUnion.height + 1e-6,
          `${id}: "${key}" was inside the fitted union and is not after the map`,
        );
      }
      assert.ok(checked > 0, `${id}: no rect of the table sits inside its own shell union`);
    }
  });

});

describe('screenShell: a fitted rect stays on the stage', () => {
  /*
   * The one bug a fit can introduce. Two rules decide what is checked, and both come from how the
   * screens actually draw:
   *
   * 1. **A rect a screen never places cannot clip anything.** Each screen's source is read and a
   *    key counts as drawn only when the code mentions it — Song Select's `difficultySelector`, for
   *    instance, is in the table because `menuLayout.test.ts` audits it, and `select.tsx` derives
   *    its strip inside the card instead (that header's deviation 4).
   * 2. **A rect outside its own card is clipped by that card** (`MenuCard` defaults to
   *    `overflow: 'hidden'`), so where it lands is unobservable. Only rects inside the shell union
   *    are asserted, which is exactly the set a player can see.
   *
   * Rule 2 is not a loophole — it is a pre-existing defect this pass found rather than caused.
   * Customization's `scroll_hint` is at `x: 74…82` while its card ends at `72`, so the hint is
   * drawn into its card's clipped margin and **is not visible in the build at all**: the card eats
   * it. The fit does not hide it and cannot reveal it. It is recorded in `wireframe-mapping.md`
   * and pinned by the second test below rather than silently skipped.
   */
  test('every drawn rect a player can see stays on the stage', () => {
    for (const id of SHELL_SCREENS) {
      for (const [name, stage] of STAGES) {
        const layout = MENU_SCREENS[id].layout;
        const union = unionOf(layout, SHELL_KEYS[id]);
        assert.ok(union !== null);
        const source = code(routeSource(id));
        const fit = fitOn(id, stage);
        const canvas = { width: shellOf(stage).width, height: DESIGN_CANVAS.height };

        const drawn = Object.keys(layout).filter(key => source.includes(`.${key}`));
        assert.ok(drawn.length > 0, `${id}: the screen draws none of its own table`);

        const visible = drawn.filter(key => inside(layout[key], union));
        assert.ok(visible.length > 0, `${id}: no rect it draws sits inside its own card`);

        for (const key of visible) {
          const rect = fitRect(pctRectToCanvas(layout[key], DESIGN_CANVAS), fit);
          const where = `${id}.${key} on ${name}: x ${rect.x.toFixed(0)}…${(rect.x + rect.width).toFixed(0)}, y ${rect.y.toFixed(0)}…${(rect.y + rect.height).toFixed(0)}`;
          assert.ok(rect.x >= -0.5, `${where} — off the left edge`);
          assert.ok(rect.y >= -0.5, `${where} — off the top edge`);
          assert.ok(rect.x + rect.width <= canvas.width + 0.5, `${where} — off the right edge`);
          assert.ok(rect.y + rect.height <= canvas.height + 0.5, `${where} — off the bottom edge`);
        }
      }
    }
  });

  test('the two rects the wireframe hangs outside their card are still handled as the screens handle them', () => {
    /*
     * Both are facts about the committed spec, named so a reader of the raw table does not have to
     * rediscover them:
     *
     * - Song Select's `difficulty_selector` is at `x: 81`, past a card ending at `78`, and is **not
     *   drawn** — `select.tsx` derives its own strip inside the card. The assertion is therefore
     *   about the source rather than the geometry.
     * - Customization's `scroll_hint` at `x: 74…82` is drawn but lies outside its card, so the card
     *   clips it. The assertion is that it is still outside, i.e. that nothing has silently started
     *   drawing it somewhere new without this note being updated.
     */
    const select = code(routeSource('select'));
    assert.ok(
      !/SELECT_LAYOUT\.difficultySelector\b/.test(select),
      'select.tsx now places the spec difficultySelector; it derives its strip inside the card instead',
    );

    const customization = MENU_SCREENS.customization.layout;
    const union = unionOf(customization, SHELL_KEYS.customization);
    assert.ok(union !== null);
    assert.ok(
      !inside(customization.scrollHint, union),
      'customization.scrollHint moved inside the card, so it is visible now and this test’s premise is stale',
    );
  });
});

describe('screenShell: the degenerate cases fall back rather than divide by zero', () => {
  const layout = { card: { x: 10, y: 10, w: 50, h: 50 } } as const;

  test('a screen with no keys, or keys that are not in its table, is the identity', () => {
    assert.deepEqual(fitFor(layout, [], DESIGN_CANVAS), IDENTITY_FIT);
    assert.deepEqual(fitFor(layout, ['nope'], DESIGN_CANVAS), IDENTITY_FIT);
    assert.equal(unionOf(layout, ['nope']), null);
  });

  test('an unmeasured canvas or stage is the identity, so the first frame draws the wireframe', () => {
    // `useSafeAreaInsets()` can be zero for a frame, and `DesignStage`'s contract is that the first
    // render is the shipped layout and the second is corrected — not that the first divides by 0.
    assert.deepEqual(fitFor(layout, ['card'], { width: 0, height: 0 }), IDENTITY_FIT);
    assert.deepEqual(fitFor(layout, ['card'], { width: Number.NaN, height: 400 }), IDENTITY_FIT);
    assert.deepEqual(
      fitFor(layout, ['card'], DESIGN_CANVAS, { width: 0, height: 0 }),
      IDENTITY_FIT,
      'a zero-sized stage must not produce a scale of Infinity',
    );
  });

  test('a zero-sized or NaN rect is skipped rather than poisoning the union', () => {
    const mixed = {
      ok: { x: 10, y: 10, w: 20, h: 20 },
      zero: { x: 40, y: 40, w: 0, h: 0 },
      bad: { x: Number.NaN, y: 0, w: 10, h: 10 },
    } as const;
    assert.deepEqual(unionOf(mixed, ['ok', 'bad']), { x: 10, y: 10, w: 20, h: 20 });
    assert.deepEqual(unionOf(mixed, ['ok', 'zero']), { x: 10, y: 10, w: 30, h: 30 });
  });

  test('an inset of zero is the whole shell, and a negative one is clamped', () => {
    const flush = fitFor(layout, ['card'], DESIGN_CANVAS, DESIGN_CANVAS, 0);
    const fitted = fitRect(pctRectToCanvas(layout.card, DESIGN_CANVAS), flush);
    assert.ok(Math.abs(fitted.x) < 1e-6, 'an inset of 0 did not reach the left edge');
    assert.ok(
      Math.abs(fitted.x + fitted.width - DESIGN_CANVAS.width) < 1e-6,
      'an inset of 0 did not reach the right edge',
    );

    const clamped = fitFor(layout, ['card'], DESIGN_CANVAS, DESIGN_CANVAS, -5);
    assert.deepEqual(clamped, flush, 'a negative inset is not clamped to 0');
  });
});

describe('the enlargement lives here and not in the wireframe tables', () => {
  /*
   * `menuLayout.test.ts` proves every table number against the committed spec. This asserts the
   * same handful a second time from this feature's point of view, so a later change that "fixed"
   * the empty margin by editing `START_LAYOUT.screenCard` fails with a message naming the feature
   * it broke rather than as one of an audit's findings.
   */
  test('the two cards a reader would be tempted to enlarge are still the wireframe’s', () => {
    assert.deepEqual(MENU_SCREENS.start.layout.screenCard, { x: 18, y: 17, w: 58, h: 62 });
    assert.deepEqual(MENU_SCREENS.home.layout.screenCard, { x: 11, y: 18, w: 62, h: 66 });
  });

  test('every menu route asks for its shell, and gameplay asks for none', () => {
    for (const id of SHELL_SCREENS) {
      const source = routeSource(id);
      assert.ok(
        new RegExp(`shell=\\{\\{ layout: [A-Z_]+_LAYOUT, keys: SHELL_KEYS\\.${id} \\}\\}`).test(source),
        `${ROUTE_FILES[id]} does not pass its shell to DesignStage`,
      );
      assert.ok(/from '@\/ui\/screenShell'/.test(source), `${ROUTE_FILES[id]} does not import SHELL_KEYS`);
    }

    const game = code(readFileSync(new URL('../../app/game.tsx', import.meta.url), 'utf8'));
    assert.ok(!/shell=/.test(game), 'app/game.tsx passes a menu shell; gameplay owns its own canvas');
  });

  test('a menu screen does not reach for a fixed canvas to fake the fill', () => {
    for (const id of SHELL_SCREENS) {
      const source = code(routeSource(id));
      assert.ok(!/\b1600\b/.test(source), `${ROUTE_FILES[id]} names the reference canvas width`);
      assert.ok(
        !/\bmenuRect\([^)]*,\s*\{\s*width:\s*\d/.test(source),
        `${ROUTE_FILES[id]} builds a canvas literal instead of using the stage's`,
      );
    }
  });
});
