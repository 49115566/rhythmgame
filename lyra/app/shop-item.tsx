/**
 * `/shop-item` — the Skin Detail pop-up. Phase 6, milestone 9:
 * `wireframes/08_skin_detail_popup.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * A small modal card over the Shop — `modal_card` `{31, 17, 20, 40}`, `corner_radius_px: 16` —
 * holding six things at their own rects: `close_button` `{48, 18, 2, 3}`, `preview_image`
 * `{37, 20, 8, 11}`, `skin_name` `{34, 32, 14, 4}` (26 px), `flavor_text` `{34, 36, 14, 3}`
 * (18 px), `price_button` `{37, 41, 8, 5}` and `preview_button` `{47, 43, 3, 4}`. Every rect is
 * `SKIN_DETAIL_LAYOUT`'s, converted through `menuRect` — the one conversion `menuLayout.ts` owns —
 * and **no number in this file re-states a wireframe percentage**. That table is milestone 1's and
 * was already audited against the spec by `menuLayout.test.ts`, which is why this milestone adds no
 * rect to it.
 *
 * # Why the root is not a `DesignStage`
 *
 * `DesignStage`'s root is an **opaque** `colors.letterbox` (`DesignStage.tsx:105`), so a
 * stage-sized pop-up would hide the Shop the spec calls "dimmed/unchanged Shop screen behind a
 * small centered modal" — the exact reason `app/pause.tsx` gives at its head. This route is a
 * `transparentModal` (registered in `app/_layout.tsx`) and the Shop underneath stays **mounted**,
 * which is the feature rather than a side effect: a purchase notifies the profile store and both
 * of the Shop's coin pills re-render from their one read, with the scroll position untouched
 * (phase-6 plan decision 4, risk 8).
 *
 * The pop-up still needs the stage arithmetic to call `menuRect`, so it computes its own metrics
 * with `computeStageRect(useWindowDimensions(), useSafeAreaInsets())` — the pure function
 * `DesignStage` itself calls (`@/ui/stageMetrics`, no React Native import) — and centres a
 * **stage-sized** `View` inside a full-window scrim. The flexbox does the centring; a second copy
 * of the letterbox offset arithmetic does not.
 *
 * # The card is fitted, and the whole drawing with it
 *
 * `modal_card` is 20 % × 40 % of the 1600 × 1000 canvas, so kept literally it covers about a third
 * of a phone's stage and its 18 px flavour text lands at roughly 7 dp — *"the pop-up to purchase
 * items is too small"*, which is what this screen was reported for. `menuLayout.ts`'s tables stay
 * wireframe-true (decision 1), so the enlargement is a derivation on top of them, exactly the one
 * `DesignStage` performs for every page: `modalFitFor` unions `modalCard` and maps it onto ~92 % of
 * the stage's shorter side with **one uniform scale**, and every one of the seven rects is converted
 * against the fitted canvas so the card and its contents keep their exact relative geometry.
 *
 * Two halves of that matter and are easy to get wrong separately:
 *
 * - the rects are `menuRect(key, fittedCanvas, scale)`, drawn inside a wrapper offset by the fit's
 *   origin — the same two-step `DesignStage` uses, so a `menuRect` call here still means
 *   `pct → canvas → stage px`;
 * - the **type** is `FLAVOR_FONT_PX * drawScale`, because a font size is a design px too. Growing
 *   the card and leaving the fonts on the unfitted `scale` gives a large modal with tiny text.
 *
 * `SHELL_KEYS.skinDetail` stays `undefined`: the pop-up is a modal, not a page, and a *page* fit
 * would fill the screen and hide the Shop it is a modal of. `screenShell.test.ts` pins both.
 *
 * Centring the card on the stage rather than at its wireframe x is a second, recorded deviation: the
 * spec draws it at `x: 31`, off to the left, because it also draws the Shop behind it at wireframe
 * positions. The real Shop behind it is fitted too, so the modal has to sit over *that*.
 *
 * # The one layout deviation, and it is recorded rather than silent
 *
 * `flavor_text`'s own rect is 14 % × 3 % = **224 × 30 design px**, and the spec asks for 18 px
 * type inside it. At 18 px that is one line of roughly 24 characters against catalogue lines of
 * 55–65 (`state/cosmetics.ts` writes them to fit *this* box — its header says so and is one
 * milestone out of date on the point). So the flavour box keeps the wireframe's **top and width
 * exactly** and grows its **height** down to `price_button`'s top edge (`y: 36 → 41`), which is
 * modal space the spec draws nothing in. Every other rect stays exactly on its wireframe value.
 * This is a deviation, not a transcription, and it is owed to `docs/wireframe-mapping.md` when
 * milestone 12 writes the layout record; shrinking the font to fit would have been the silent
 * resize decision 1 forbids.
 *
 * # Name and flavour come from the catalogue's live data, and the price never does
 *
 * The title is `titleFor(item.id)` and the flavour is the item's own `flavour` — two lines of
 * catalogue, not of this file. The button's **label** is `purchaseActionLabel(profile, kind, id)`,
 * the same function the Shop's cards use, so the card and the button cannot word `5000`, `SOLD`
 * or `Equip` differently.
 *
 * # Data comes from the store, not from the params
 *
 * The parameter is only the id (`useLocalSearchParams`), and it is a `string` at that boundary.
 * `cosmeticFor(id)` is the one lookup. `null` renders a **refusal card** — the same shape as
 * `pause.tsx`'s `pause-refusal` — with the `unknown-item` line from `purchaseMessage` and a
 * working close, rather than crashing or drawing an empty modal. `economy.ts`'s header
 * contemplates `/shop-item?item=banana` for exactly this reason: it is a state a tester reaches by
 * deep link, not a defensive branch.
 *
 * **Default and Mascot equip rather than reading `SOLD`.** They are owned at first launch and on
 * no shelf, so the pop-up used to label them `SOLD` and answer "sold out" — the same
 * label-lies-about-the-action defect as the `Equip` button, one row over. `economy.ts#
 * purchaseActionLabel` now tests ownership before the missing price, so a deep link to either says
 * `Equip` and pressing it equips. The one item that still reads `SOLD` while owned is `primary`,
 * and that is correct: it is a SOLD card on the shelf, which is what the word describes.
 *
 * # The preview draws the real art
 *
 * `preview_image` draws the item's committed art, and `preview_button` (`A_PREVIEW`: "Button shows
 * a preview of the skin") toggles it to **the skin as it will look in play**: a five-note strip,
 * one `frameFor(id, noteType)` per `NOTE_TYPES` entry, with one short Reanimated emphasis on the
 * swap. A toggle rather than a one-shot, with the eye lit while the strip is showing, so the
 * control is reversible and its state is visible.
 *
 * The frame is read **by the cosmetic id directly**, and deliberately **not** through
 * `atlasSkinFor`: `state/cosmetics.ts#ATLAS_SKIN_BY_COSMETIC` still maps `pastel` and `tropical`
 * to `null`, so reading through it would give two of the four skins no preview at all — a purchase
 * with no payoff, which is the lie the phase plan's risk 1 forbids. `shop.tsx:65-76` set exactly
 * this precedent on the Shop's cards, and the two id tuples are the same four ids today.
 *
 * The clip-plus-fill technique below is `NoteSprite.tsx`'s private `FrameImage` re-derived (the
 * installed Skia has no crop on the drawing path), and it is the **third** local copy —
 * `NoteSprite.FrameImage` and `shop.tsx#SkinPreview` are the other two. Unifying them means
 * editing `NoteSprite.tsx`, which is milestone 10's file, so the duplication is recorded here
 * rather than taken.
 *
 * For a **partner** the art is `CHARACTERS[id]` from `@/render/characters/registry` — total over
 * the catalogue by construction. A partner has no "in play" frame to show, so its second state is
 * its own idle motion: the still drawing runs on a frozen clock (`useSharedValue(0)`, the
 * mechanism `Pet.tsx` documents) and the eye swaps it onto the screen's live `useClock()`. That is
 * the honest reading of "shows a preview of the skin" for a creature, and it is the one place this
 * screen departs from the plan's prose.
 *
 * `useNoteSkinImage()` returns `null` for the first frames after mount; the preview draws without
 * art rather than throwing (`shop.tsx:499` is the precedent), because a throw here would take the
 * whole modal down for a picture.
 *
 * # The confirm button buys a shelf item, and equips one you own
 *
 * The label is always `purchaseActionLabel(profile, kind, id)`, which reads a price for an unowned
 * shelf item and `Equip` for an owned one. The **action** now matches the word:
 *
 * - an owned, for-sale item calls `store.equipItem(item.kind, item.id)` and toasts
 *   `equipConfirmationMessage`, because this pop-up has no ring to move and the button would
 *   otherwise keep saying `Equip` with no evidence anything happened;
 * - everything else calls `store.purchaseItem(id)`, exactly as before, and answers with
 *   `purchaseMessage(outcome)`.
 *
 * Before this, the button called `purchaseItem` in **both** cases, so pressing `Equip` answered
 * `already-owned` and changed nothing — the reported "the equip button doesn't actually work".
 *
 * `sold-out` stays reachable from the screen, and that is why the branch is "owned **and** for
 * sale" rather than merely "owned": `primary` is SOLD *and* owned (see `state/cosmetics.ts`), so
 * routing owned items to equip unconditionally would retire the one outcome this milestone's gate
 * says must stay reachable. A SOLD card keeps refusing, which is what the shelf says it does.
 *
 * Every one of `PURCHASE_OUTCOME_KINDS` therefore still has a route from this screen:
 *
 * - `purchased` → any unowned shelf item; the chime plays, the toast confirms, and the button
 *   re-renders into its owned state from the store notification (no second navigation).
 * - `insufficient` → the toast names both numbers ("need 10,000 · you have 123"); nothing is
 *   deducted and the button stays pressable.
 * - `already-owned` → unreachable through the button now (an owned, for-sale item equips instead),
 *   and still reachable through `equip`, which is the outcome that *is* this screen's equip path.
 * - `sold-out` → a toast. Unreachable from a card that does not open, reachable by deep link
 *   (`primary`, and `default`/`mascot` which are on no shelf), and answered rather than crashed.
 * - `unknown-item` → the refusal card above; the toast is never reached.
 *
 * # The chime is the one audio thing here, and it owns as little as possible
 *
 * `SFX['purchase-chime']` exists and had no consumer before this screen. The player is created
 * **once per mount** and `remove()`d on unmount, because `createAudioPlayer` never releases itself
 * (`useSongClock.ts:62`). It is started with `seekTo(0)` inside the press, because iOS will not
 * begin an audio session before a gesture, and its gain is `settings.sfxVolume / 100`. It
 * deliberately does **not** call `setAudioModeAsync`: that is global and `MenuBgmHost`'s loop is
 * playing on this route (`menuBgm.ts` allowlists `/shop-item`), so changing the session here would
 * disturb the music rather than duck it. If a device pass finds the two competing, the fix is
 * milestone 11's, where the SFX players get their one owner.
 *
 * # Close, and what does not dismiss
 *
 * `close_button` and the hardware back both leave the pop-up; the navigator pops a modal on the
 * Android back button, so this file adds no `BackHandler`. The close press is
 * `router.canGoBack() ? router.back() : router.replace('/shop')` — the plan's prose says
 * `router.back()`, but `economy.ts` explicitly allows a deep link straight to `/shop-item?item=…`,
 * where there is no history to pop and a bare `back()` would strand the player. The scrim does
 * **not** dismiss: the wireframe's only flow out is "X / close" (`08_skin_detail_popup.json`'s
 * `flows`), and a dimmed backdrop that eats a tap is what `/pause` does too.
 *
 * # What this file does not do
 *
 * No `skinSkin` helper and no `NoteSprite` prop (milestone 10's). No press-depth or sweep
 * animation of its own — those live in `PillButton` and `IconButton` now (milestone 12), so every
 * button here inherits them without a line in this file. The one motion this file owns beyond the
 * preview-swap emphasis is the **hero hand-off**: when the Shop's card passed its preview rect, a
 * copy of the preview flies from that
 * rect to this pop-up's `preview_image` and hands off; a deep link has no rect and gets no flight,
 * which is the `parseHeroRect` fallback. No persistence
 * (phase 7). The hatch-and-slash treatment is a **third** local copy of a drawing `shop.tsx` and
 * Customization also need; moving it into `src/ui/components` is milestone 10's call, and
 * duplicating it was the smaller cost than editing a shared component for a modal.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, Group, Image as SkiaImage, Path, useClock } from '@shopify/react-native-skia';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { ATLAS_MAP, frameFor } from '@/assets/atlas';
import { SFX } from '@/assets/registry';
import { NOTE_TYPES, type AtlasFrame } from '@/assets/types';
import { CHARACTERS } from '@/render/characters/registry';
import { useNoteSkinImage } from '@/render/NoteSprite';
import { cosmeticFor, titleFor, type CosmeticItem } from '@/state/cosmetics';
import { equipConfirmationMessage, owns, purchaseActionLabel, purchaseMessage } from '@/state/economy';
// A second statement rather than one more name in the brace above: `skinDetailScreen.test.ts`
// (milestone 9's file, not this milestone's) pins that import line verbatim, and the type is only
// needed for the refusal table below.
import type { PurchaseOutcomeKind } from '@/state/economy';
import type { ProfileState } from '@/state/profile';
import { equipItem, purchaseItem, snapshot, subscribe } from '@/state/store';
import { KIT_CONTROLS } from '@/telemetry/testKit';
import { noteControl, type RefusalKind } from '@/telemetry/store';
import { IconButton, MenuCard, PillButton, Toast } from '@/ui/components';
import { SKIN_DETAIL_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { DESIGN_CANVAS } from '@/design/canvas';
import { MODAL_SHELL_INSET, modalFitFor } from '@/ui/screenShell';
import { computeStageRect } from '@/ui/stageMetrics';
import { colors, fonts, motion, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The spec's typography, and the one touch target it does not give           */
/* -------------------------------------------------------------------------- */

/** `skin_name.style.font_size_px` — the spec's title size, in design px. */
const SKIN_NAME_FONT_PX = 26;

/** `flavor_text.style.font_size_px`. */
const FLAVOR_FONT_PX = 18;

/**
 * Extra touch area around the close and preview buttons, in dp on every side.
 *
 * `close_button` is 2 % × 3 % of the canvas — about 13 × 12 dp at `scale ≈ 0.39` (an iPhone 15
 * landscape stage) — which is far under the 44 dp guideline, and a tester will feel it. The drawn
 * circle stays exactly on the wireframe rect; only the pressable's hit area grows. `IconButton`
 * takes this as an optional prop (purely additive to milestone 1's kit, 0 for every existing
 * caller) for the same reason `PillButton` has `hitSlopVertical`.
 */
const ICON_HIT_SLOP_DP = 16;

/**
 * Which refusal a purchase outcome is, if any — **totality by type**, not a branch.
 *
 * This screen has one rule about outcome kinds and it is pinned: the kind is never tested to
 * choose words (`purchaseMessage` owns those), and only `'purchased'` earns a `===` — for the
 * chime. Phase 8's instrumentation must *not* be the second thing that branches on a kind, so the
 * refusal mapping is a table instead: `Record<PurchaseOutcomeKind, …>` makes a sixth outcome in
 * `economy.ts` a `typecheck` failure here, and `satisfies Record<…, RefusalKind | undefined>`
 * makes a renamed refusal one too. `purchased: undefined` is "no refusal", which `noteControl`
 * omits entirely rather than writing as a key.
 */
const PURCHASE_REFUSAL = {
  purchased: undefined,
  insufficient: 'insufficient',
  'already-owned': 'already-owned',
  'sold-out': 'sold-out',
  'unknown-item': 'unknown-item',
} as const satisfies Record<PurchaseOutcomeKind, RefusalKind | undefined>;

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function ShopItemRoute() {
  /*
   * The stage metrics, computed the way `DesignStage` computes them but without its opaque root —
   * see the header. `computeStageRect` is pure, so this is the same arithmetic, not a second
   * opinion about it.
   */
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const metrics = computeStageRect(window, insets);
  const { scale } = metrics;

  /*
   * The item id, and nothing else, from the route. Everything the screen draws comes from the
   * store and the catalogue; a param would be a snapshot frozen at navigation time, and the button
   * has to change state *after* a purchase without a second navigation.
   */
  const params = useLocalSearchParams<{ item?: string; fromX?: string; fromY?: string; fromW?: string; fromH?: string }>();
  const itemId = typeof params.item === 'string' ? params.item : '';

  /*
   * One store read. `store.ts` documents the `snapshot` name collision with `sessionStore`; this
   * route needs only the profile store, and this is the documented `(subscribe, snapshot, snapshot)`
   * shape `shop.tsx` also uses.
   */
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);

  /** The toast's line, or `null` for no toast. `Toast` unmounts on `null`. */
  const [toast, setToast] = useState<string | null>(null);
  /** Whether the preview is showing the item in use rather than its detail art. */
  const [showingInPlay, setShowingInPlay] = useState(false);

  /** The atlas sheet, decoded once for the preview. `null` for the first frames. */
  const atlasImage = useNoteSkinImage();
  /** The screen's clock, for a partner's idle motion when the preview is toggled on. */
  const clock = useClock();
  /** A clock that never advances — the still drawing a partner gets by default. */
  const stillClock = useSharedValue(0);
  /** The preview swap's one emphasis: 0 at rest, 1 at the peak of the pulse. */
  const emphasis = useSharedValue(0);

  /**
   * Every wireframe rect, converted once per stage size. Children of the card are re-origined.
   *
   * # The modal fit, and why it is derived here rather than in `DesignStage`
   *
   * This route is not a `DesignStage` (see the header), so it performs the same derivation
   * `DesignStage`'s shelled branch performs — `canvas → fitted canvas → menuRect` — with
   * `modalFitFor` instead of `fitFor`. The card is the union's only key, because every other rect
   * is inside it, so `modalCard` is what grows and the six children stay in registration with it
   * through the one `local()` re-origin.
   *
   * `drawScale` is the number `PillButton`'s `scale` prop and the font sizes need: design px →
   * screen px **in the fitted space**. Passing the unfitted `scale` alongside fitted rects is the
   * specific bug this constant exists to prevent — a card twice as big holding type at the old
   * size, which is a modal that looks zoomed out at its own contents.
   */
  const { drawScale, fittedCanvas, fit } = useMemo(() => {
    const shell = { width: metrics.stageWidth / scale, height: metrics.stageHeight / scale };
    const modalFit = modalFitFor(SKIN_DETAIL_LAYOUT, ['modalCard'], DESIGN_CANVAS, shell, MODAL_SHELL_INSET);
    return {
      fit: modalFit,
      fittedCanvas: {
        width: DESIGN_CANVAS.width * modalFit.scale,
        height: DESIGN_CANVAS.height * modalFit.scale,
      },
      drawScale: scale * modalFit.scale,
    };
  }, [metrics.stageWidth, metrics.stageHeight, scale]);

  const boxes = useMemo(() => {
    const card = menuRect(SKIN_DETAIL_LAYOUT.modalCard, fittedCanvas, scale);
    const flavor = local(menuRect(SKIN_DETAIL_LAYOUT.flavorText, fittedCanvas, scale), card);
    const price = local(menuRect(SKIN_DETAIL_LAYOUT.priceButton, fittedCanvas, scale), card);

    return {
      card,
      close: local(menuRect(SKIN_DETAIL_LAYOUT.closeButton, fittedCanvas, scale), card),
      preview: local(menuRect(SKIN_DETAIL_LAYOUT.previewImage, fittedCanvas, scale), card),
      name: local(menuRect(SKIN_DETAIL_LAYOUT.skinName, fittedCanvas, scale), card),
      /*
       * The one departure — see the header. Top and width are the wireframe's; the height runs to
       * `price_button`'s own top edge, which is 5 % of the canvas rather than 3 %, and is what lets
       * the catalogue's real copy read at the spec's 18 px over two lines.
       */
      flavor: { left: flavor.left, top: flavor.top, width: flavor.width, height: price.top - flavor.top },
      price,
      previewButton: local(menuRect(SKIN_DETAIL_LAYOUT.previewButton, fittedCanvas, scale), card),
    } as const;
  }, [fittedCanvas, scale]);

  /* ------------------------------------------------------------------------ */
  /* The hero: the Shop's card preview growing into this pop-up's              */
  /* ------------------------------------------------------------------------ */

  /*
   * The card's preview rect, in **stage** coordinates. It is `card + preview`, because the preview
   * is placed card-local (`local` above) and the hero layer draws at stage coordinates, like the
   * card itself. The Shop sent the *screen* rect, which is the same space, so the two are directly
   * comparable.
   */
  const heroTarget = useMemo(
    () => ({
      left: boxes.card.left + boxes.preview.left,
      top: boxes.card.top + boxes.preview.top,
      width: boxes.preview.width,
      height: boxes.preview.height,
    }),
    [boxes],
  );

  /*
   * The start rect, or `null` for "no hero". The params are strings at this boundary, so each is
   * parsed and all four must be finite: a deep link (`/shop-item?item=…`, which `economy.ts`
   * explicitly allows) has none of them, and a malformed one must fall back to no hero rather than
   * animate from `NaN`. `useMemo` keyed on the strings keeps the identity stable across re-renders,
   * so the effect below starts exactly one flight and a store notification cannot restart it.
   *
   * # The Shop sends **window** px; the hero layer draws in the fitted wrapper's px
   *
   * Two translations, both required, and each is a visible bug when it is missing:
   *
   * - the stage is centred in the window by `styles.scrim`'s flexbox, so its own top-left is at
   *   `(window − stage) / 2`. Without this the flight starts off by the letterbox margin;
   * - the drawing lives inside the fitted wrapper, which is itself offset by `fit.originX * scale`
   *   (`fit.originY * scale`) inside the stage. Without this the flight starts `fit.scale` times too
   *   far from the card it is meant to come from — a new error, and one this fit would otherwise
   *   introduce.
   *
   * What is **not** corrected is the Shop's own origin on the other side of the hand-off: that
   * screen's `DesignStage` fits its two cards onto the *device-aspect* stage, while this route
   * computes a 16:10 one, so the two stages are different rectangles. The residual is a small,
   * static offset at the start of the flight and it is recorded in `docs/wireframe-mapping.md`;
   * correcting it means carrying the Shop's fit through the route params, which is a larger change
   * than this fix.
   */
  const stageOrigin = useMemo(
    () => ({
      left: (metrics.windowWidth - metrics.stageWidth) / 2,
      top: (metrics.windowHeight - metrics.stageHeight) / 2,
    }),
    [metrics.windowWidth, metrics.windowHeight, metrics.stageWidth, metrics.stageHeight],
  );

  const heroSource = useMemo(() => {
    const rect = parseHeroRect(params.fromX, params.fromY, params.fromW, params.fromH);
    if (rect === null) return null;
    return {
      left: rect.left - stageOrigin.left - fit.originX * scale,
      top: rect.top - stageOrigin.top - fit.originY * scale,
      width: rect.width,
      height: rect.height,
    };
  }, [params.fromX, params.fromY, params.fromW, params.fromH, stageOrigin, fit, scale]);

  /** `0` at the card's rect, `1` at this pop-up's preview. Starts at 1 when there is no hero. */
  const hero = useSharedValue(heroSource === null ? 1 : 0);
  /** Whether the hero has landed, and the real preview should stand alone. */
  const [heroLanded, setHeroLanded] = useState(heroSource === null);

  const landHero = useCallback(() => setHeroLanded(true), []);

  useEffect(() => {
    if (heroSource === null) {
      setHeroLanded(true);
      return;
    }
    // A degenerate target would make the ratio below a division by zero. It cannot happen from a
    // real card, but a zero-width preview from a malformed param should degrade to "no flight"
    // rather than to an infinite scale.
    if (heroTarget.width <= 0 || heroTarget.height <= 0) {
      setHeroLanded(true);
      return;
    }

    hero.value = 0;
    hero.value = withTiming(
      1,
      { duration: motion.heroMs, easing: Easing.out(Easing.cubic) },
      finished => {
        // Only a completed flight hides the hero; an interrupted one leaves it covering the
        // preview, which is the harmless failure — a frozen frame rather than a flash of empty.
        if (finished) runOnJS(landHero)();
      },
    );
  }, [heroSource, hero, heroTarget, landHero]);

  /*
   * The flight, as a transform only — no per-frame `left`/`top`/`width`/`height`, so the Skia
   * canvas inside the hero is laid out once at the destination size and never resizes while it
   * travels. Both ends are centre-anchored: RN scales about a view's centre, so scaling to
   * `source / target` and translating by the two centres' difference maps the view onto the card's
   * rect at `hero = 0` exactly. `translate` is listed before `scale` so it is applied in stage px
   * after the scale, which is what makes the centre arithmetic hold.
   */
  const heroStyle = useAnimatedStyle(() => {
    const t = hero.value;
    const sx = heroSource === null ? 1 : heroSource.width / heroTarget.width;
    const sy = heroSource === null ? 1 : heroSource.height / heroTarget.height;
    const dx =
      heroSource === null
        ? 0
        : heroSource.left + heroSource.width / 2 - (heroTarget.left + heroTarget.width / 2);
    const dy =
      heroSource === null
        ? 0
        : heroSource.top + heroSource.height / 2 - (heroTarget.top + heroTarget.height / 2);

    return {
      transform: [
        { translateX: (1 - t) * dx },
        { translateY: (1 - t) * dy },
        { scaleX: 1 + (1 - t) * (sx - 1) },
        { scaleY: 1 + (1 - t) * (sy - 1) },
      ],
    };
  });

  /* ------------------------------------------------------------------------ */
  /* The purchase chime                                                        */
  /* ------------------------------------------------------------------------ */

  const chime = useRef<AudioPlayer | null>(null);

  /*
   * `settings.sfxVolume` is 0–100 and `AudioPlayer.volume` is 0–1, so the map is one division. A
   * non-finite value reads as silence rather than as a blast — `menuBgmGain`'s reasoning, applied
   * to the other slider; the shared home for this one is milestone 11's SFX owner.
   */
  const sfxGain = Number.isFinite(app.settings.sfxVolume)
    ? Math.min(1, Math.max(0, app.settings.sfxVolume / 100))
    : 0;

  /*
   * One player per mount, released on unmount. `createAudioPlayer` never releases itself
   * (`useSongClock.ts`), so the cleanup is the load-bearing half. Nothing is created before the
   * gesture rule allows it to be heard: creating the player is silent, and `play()` happens inside
   * the press.
   */
  useEffect(() => {
    let created: AudioPlayer | null = null;
    try {
      created = createAudioPlayer(SFX['purchase-chime']);
      chime.current = created;
    } catch (error: unknown) {
      // A missing audio session must not cost the player the press they just made.
      console.warn('[lyra] purchase chime could not be created', error);
    }

    return () => {
      chime.current = null;
      if (created === null) return;
      try {
        created.remove();
      } catch {
        // Already released — a native media-services reset can have taken it.
      }
    };
  }, []);

  // The SFX Volume row (milestone 11) changes the chime's gain live, like the BGM host's loop.
  useEffect(() => {
    if (chime.current === null) return;
    try {
      chime.current.volume = sfxGain;
    } catch (error: unknown) {
      console.warn('[lyra] purchase chime volume could not be applied', error);
    }
  }, [sfxGain]);

  const playChime = useCallback(async () => {
    const player = chime.current;
    if (player === null) return;
    try {
      // `seekTo(0)` first: iOS needs the gesture that is still in progress, and a second purchase
      // must restart the sound rather than finding it already at its end.
      await player.seekTo(0);
      player.play();
    } catch (error: unknown) {
      console.warn('[lyra] purchase chime did not play', error);
    }
  }, []);

  /* ------------------------------------------------------------------------ */
  /* The controls                                                              */
  /* ------------------------------------------------------------------------ */

  /**
   * Buy or equip, and say what happened.
   *
   * The label already reads `Equip` for an owned shelf item (`purchaseActionLabel`), so the action
   * has to be an equip or the button is a lie — the reported "the equip button doesn't actually
   * work". The branch is **owned and for sale**, not merely owned, so a SOLD-but-owned item
   * (`primary`) keeps refusing with the shelf's own outcome; see the header.
   *
   * Both halves log through `KIT_CONTROLS`, and the two families are distinct on purpose: a
   * purchase is `purchase` with the economy's refusal, an equip is `equip` with `EquipRefusal`'s
   * two members. Test Kit task 3 ("buy, then equip") reads exactly that pair, so an equip that
   * logged `purchase` would make the task unreachable while looking implemented.
   *
   * The chime is the only outcome-dependent branch, and it stays on `purchased`: an equip makes no
   * sound on Customization either, and a second sound for the same action on a different screen is
   * the kind of detail that reads as a bug.
   */
  const buy = useCallback(() => {
    const resolved = cosmeticFor(itemId);
    if (resolved === null) {
      // Unreachable: `item` is already null-checked before the card renders. Handled through the
      // same words a race would get rather than by a cast.
      noteControl(KIT_CONTROLS.purchase, itemId, PURCHASE_REFUSAL['unknown-item']);
      setToast(purchaseMessage({ kind: 'unknown-item', itemId }));
      return;
    }

    if (!resolved.soldOut && owns(app.profile, resolved.kind, resolved.id)) {
      const result = equipItem(resolved.kind, resolved.id);
      noteControl(
        KIT_CONTROLS.equip,
        resolved.title,
        result.ok ? undefined : (result.reason satisfies RefusalKind),
      );
      setToast(equipConfirmationMessage(result, resolved.title));
      return;
    }

    const outcome = purchaseItem(itemId);
    noteControl(KIT_CONTROLS.purchase, resolved.title, PURCHASE_REFUSAL[outcome.kind]);
    setToast(purchaseMessage(outcome));
    if (outcome.kind === 'purchased') void playChime();
  }, [app.profile, itemId, playChime]);

  /** Toggle the preview and pulse it once. A toggle, not a one-way button: the state is visible. */
  const togglePreview = useCallback(() => {
    setShowingInPlay(previous => !previous);
    emphasis.value = withSequence(withTiming(1, { duration: 130 }), withTiming(0, { duration: 260 }));
  }, [emphasis]);

  const dismissToast = useCallback(() => setToast(null), []);

  /**
   * Leave the pop-up.
   *
   * `back()` when there is history (the Shop is under this modal, still mounted and still
   * scrolled), and `replace('/shop')` when there is none — a deep link straight to `/shop-item`
   * has nothing to pop, and a bare `back()` there leaves the player on a dead screen.
   */
  const close = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/shop');
  }, []);

  const item = cosmeticFor(itemId);

  /*
   * The stage-sized centring child, and inside it the **fitted** box the card is drawn in.
   *
   * Two nested rectangles, the same pair `DesignStage`'s shelled branch builds: the outer one is
   * the stage (`menuRect`'s px are measured in it), and the inner one is offset by the fit's own
   * origin and sized to the fitted canvas. The hero layer is inside the inner box so the flight and
   * the card it lands on share one coordinate space — a hero left in the outer box would start
   * `fit.scale` times too far from the card it is supposed to come from.
   */
  return (
    <View style={styles.scrim}>
      <View style={{ width: metrics.stageWidth, height: metrics.stageHeight }}>
        <View
          style={{
            position: 'absolute',
            left: fit.originX * scale,
            top: fit.originY * scale,
            width: fittedCanvas.width * scale,
            height: fittedCanvas.height * scale,
          }}>
          {item === null ? (
            <RefusalCard
              message={purchaseMessage({ kind: 'unknown-item', itemId })}
              boxes={boxes}
              drawScale={drawScale}
              onClose={close}
            />
          ) : (
            <>
              <SkinDetailCard
                item={item}
                profile={app.profile}
                boxes={boxes}
                drawScale={drawScale}
                image={atlasImage}
                clock={clock}
                stillClock={stillClock}
                emphasis={emphasis}
                showingInPlay={showingInPlay}
                heroLanded={heroLanded}
                onClose={close}
                onBuy={buy}
                onTogglePreview={togglePreview}
              />

              {/*
               * The hero layer: the same preview, drawn again at the pop-up's own preview rect while
               * the flight runs. It is mounted *after* the card so it paints above the card's own
               * preview, which is what makes the hand-off invisible — the two are the same drawing at
               * the same rect by the time its opacity reaches zero.
               *
               * It is a `View` over the fitted box with the preview's own size and position, scaled
               * and translated by the worklet, and it clips its own contents so the art never spills
               * outside the travelling rectangle.
               */}
              {heroLanded ? null : (
                <Animated.View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[styles.hero, heroTarget, heroStyle]}>
                  <HeroPreview
                    item={item}
                    image={atlasImage}
                    clock={clock}
                    stillClock={stillClock}
                    box={{ left: 0, top: 0, width: heroTarget.width, height: heroTarget.height }}
                  />
                </Animated.View>
              )}
            </>
          )}
        </View>

        {/*
         * Bottom-centre inside the stage, so it sits above the letterbox rather than over it — and
         * outside the fitted box, because the toast is not part of the drawing the fit measures. Its
         * type still takes `drawScale`, the scale the card it announces is drawn at.
         */}
        <Toast message={toast} onDismiss={dismissToast} scale={drawScale} testID="shop-item-toast" />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard`, `IconButton` and `PillButton` are all `position: 'absolute'`, and React Native
 * measures an absolute child from its parent's own box — so a child placed with its *stage*
 * `left`/`top` inside the card lands double-offset (`IconButton.tsx` records the trap for its
 * circle, `shop.tsx:372` for its tabs). The size is unchanged; only the origin moves.
 */
function local(box: StageBox, parent: StageBox): StageBox {
  return {
    left: box.left - parent.left,
    top: box.top - parent.top,
    width: box.width,
    height: box.height,
  };
}

/** The card-local rects the two cards below share. */
type CardBoxes = {
  readonly card: StageBox;
  readonly close: StageBox;
  readonly preview: StageBox;
  readonly name: StageBox;
  readonly flavor: StageBox;
  readonly price: StageBox;
  readonly previewButton: StageBox;
};

/**
 * The Shop's preview rect, parsed off the route, or `null` for "no hero".
 *
 * Every param is a `string` at this boundary, so "present" is not "usable": `parseFloat('')` and
 * `parseFloat('abc')` are both `NaN`, and a `NaN` in the transform would send the hero's layer to
 * an undefined place rather than simply not animate. So all four must parse to finite numbers, and
 * the two dimensions must be positive — a zero-width start would be a division by zero in the
 * scale. Anything else is the deep-link case (`economy.ts` allows `/shop-item?item=…` with no
 * rect), and the honest answer there is the plain pop-up with no hero, not an animation from
 * nowhere.
 */
function parseHeroRect(
  fromX: string | undefined,
  fromY: string | undefined,
  fromW: string | undefined,
  fromH: string | undefined,
): StageBox | null {
  const values = [fromX, fromY, fromW, fromH].map(value =>
    typeof value === 'string' ? Number.parseFloat(value) : Number.NaN,
  );
  if (!values.every(value => Number.isFinite(value))) return null;

  const [left, top, width, height] = values;
  if (width <= 0 || height <= 0) return null;

  return { left, top, width, height };
}

/* -------------------------------------------------------------------------- */
/* The card                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The pop-up for a real catalogue item: preview, name, flavour, price, and the two round buttons.
 *
 * It holds no state and reads no store — the route owns both — so this is a drawing plus three
 * callbacks. The branch it does contain is the preview's kind: a skin is drawn out of the atlas,
 * a partner out of the character registry.
 */
function SkinDetailCard({
  item,
  profile,
  boxes,
  drawScale,
  image,
  clock,
  stillClock,
  emphasis,
  showingInPlay,
  heroLanded,
  onClose,
  onBuy,
  onTogglePreview,
}: {
  item: CosmeticItem;
  profile: ProfileState;
  boxes: CardBoxes;
  /**
   * Design px → screen px **in the fitted space** (`StageMetrics.scale × fit.scale`), not the bare
   * stage scale. Named for what it is so the two cannot be confused at a call site: the rects in
   * `boxes` are already fitted, and every design-px number in this component multiplies this.
   */
  drawScale: number;
  image: ReturnType<typeof useNoteSkinImage>;
  clock: SharedValue<number>;
  stillClock: SharedValue<number>;
  emphasis: SharedValue<number>;
  showingInPlay: boolean;
  /** Whether the hero layer has landed. Before then the preview is hidden under it. */
  heroLanded: boolean;
  onClose: () => void;
  onBuy: () => void;
  onTogglePreview: () => void;
}) {
  const name = titleFor(item.id);
  /*
   * The **same** function the Shop's cards label their price line with, so `5000`, `SOLD` and
   * `Equip` cannot be worded two ways in one app. The *variant* is chosen from the item's own shelf
   * state rather than by comparing the label to a string: the wording stays entirely the economy's,
   * and this screen only decides whether the button is the one lit action or a quiet, still
   * pressable ghost that answers with a toast.
   */
  const label = purchaseActionLabel(profile, item.kind, item.id);
  const forSale = !item.soldOut && item.price !== null;

  /*
   * The spec's two sizes are design px, so they scale with the stage — but a clamped minimum alone
   * would overflow the box it was given on a small stage, which is the trap `PillButton` names.
   * Each therefore also tracks its own rect, and the smaller of the two wins.
   */
  const nameFont = Math.max(9, Math.min(SKIN_NAME_FONT_PX * drawScale, boxes.name.height * 0.62));
  const flavorFont = Math.max(7, Math.min(FLAVOR_FONT_PX * drawScale, boxes.flavor.height / 2.8));

  /** The one short emphasis: the preview dims a touch and swells as the strip arrives. */
  const emphasisStyle = useAnimatedStyle(() => ({
    opacity: 1 - emphasis.value * 0.35,
    transform: [{ scale: 1 + emphasis.value * 0.05 }],
  }));

  return (
    <MenuCard
      rect={boxes.card}
      cornerRadius={radii.modal * drawScale}
      texture="grain"
      testID="shop-item-card">
      {/* ------------------------------------------------------------------ */}
      {/* The preview                                                         */}
      {/* ------------------------------------------------------------------ */}
      <Animated.View
        style={[styles.preview, boxes.preview, emphasisStyle, heroLanded ? null : styles.previewHidden]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="shop-item-preview">
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <PreviewArt
            item={item}
            image={image}
            box={{ left: 0, top: 0, width: boxes.preview.width, height: boxes.preview.height }}
            showingInPlay={showingInPlay}
            clock={clock}
            stillClock={stillClock}
          />
          {/* A SOLD item is drawn crossed out here too — the Shop's card treatment, and the only
              honest way to show a shelf state on a screen reached by deep link. */}
          {item.soldOut ? (
            <SoldOutOverlay
              box={{ left: 0, top: 0, width: boxes.preview.width, height: boxes.preview.height }}
            />
          ) : null}
        </Canvas>
      </Animated.View>

      <Text
        numberOfLines={1}
        style={[styles.name, boxes.name, { fontSize: nameFont }]}>
        {name}
      </Text>

      <Text
        numberOfLines={2}
        ellipsizeMode="tail"
        accessibilityLabel={item.flavour}
        style={[styles.flavor, boxes.flavor, { fontSize: flavorFont, lineHeight: flavorFont * 1.25 }]}>
        {item.flavour}
      </Text>

      <PillButton
        label={label}
        variant={forSale ? 'primary' : 'ghost'}
        glyph="coin"
        rect={boxes.price}
        scale={drawScale}
        hitSlopVertical={8}
        onPress={onBuy}
        testID="shop-item-price"
      />

      <IconButton
        glyph="eye"
        rect={boxes.previewButton}
        hitSlop={ICON_HIT_SLOP_DP}
        highlighted={showingInPlay}
        onPress={onTogglePreview}
        accessibilityLabel={showingInPlay ? 'Show the detail art' : 'Show how it looks in use'}
        testID="shop-item-previewButton"
      />

      <IconButton
        glyph="x"
        rect={boxes.close}
        hitSlop={ICON_HIT_SLOP_DP}
        onPress={onClose}
        accessibilityLabel="Close and return to the Shop"
        testID="shop-item-close"
      />
    </MenuCard>
  );
}

/**
 * The refusal: an id that is not in the catalogue.
 *
 * The same card, the same close button and no price button at all — a screen that says what
 * happened and lets the player leave. `purchaseMessage`'s `unknown-item` line is the copy, so the
 * words come from the economy like every other outcome's.
 */
function RefusalCard({
  message,
  boxes,
  drawScale,
  onClose,
}: {
  message: string;
  boxes: CardBoxes;
  /** Fitted design px → screen px, for the card's radius — see `SkinDetailCard`'s prop. */
  drawScale: number;
  onClose: () => void;
}) {
  return (
    <MenuCard
      rect={boxes.card}
      cornerRadius={radii.modal * drawScale}
      texture="grain"
      testID="shop-item-refusal">
      <Text style={[styles.refusalTitle, boxes.name, { fontSize: Math.max(9, boxes.name.height * 0.42) }]}>
        Not in the shop
      </Text>
      <Text style={[styles.refusalBody, boxes.flavor, { fontSize: Math.max(7, boxes.flavor.height / 6) }]}>
        {message}
      </Text>

      <IconButton
        glyph="x"
        rect={boxes.close}
        hitSlop={ICON_HIT_SLOP_DP}
        onPress={onClose}
        accessibilityLabel="Close and return to the Shop"
        testID="shop-item-close"
      />
    </MenuCard>
  );
}

/* -------------------------------------------------------------------------- */
/* The preview's art                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The preview area's contents, in **preview-local** coordinates (a `<Canvas>` positioned over the
 * preview box starts its own drawing at 0,0).
 *
 * A skin draws its `tap` frame, or — when the eye is lit — the five `NOTE_TYPES` frames as a strip,
 * which is the "as it will look in play" the plan asks for and the one claim a screenshot can
 * falsify. A partner draws the character registry's component, still by default and idling when
 * toggled on. Both come from real art: nothing here paints a stand-in shape.
 */
function PreviewArt({
  item,
  image,
  box,
  showingInPlay,
  clock,
  stillClock,
}: {
  item: CosmeticItem;
  image: ReturnType<typeof useNoteSkinImage>;
  box: StageBox;
  showingInPlay: boolean;
  clock: SharedValue<number>;
  stillClock: SharedValue<number>;
}) {
  if (item.kind === 'partner') {
    const Character = CHARACTERS[item.id];
    return (
      <Group transform={[{ translateX: box.left }, { translateY: box.top }]}>
        <Character width={box.width} height={box.height} clock={showingInPlay ? clock : stillClock} />
      </Group>
    );
  }

  // `frameFor` is total over (SkinId, NoteType) by construction (`atlas.ts` validated every pair),
  // and the id is read directly rather than through `atlasSkinFor` — see the header.
  const frames = showingInPlay
    ? NOTE_TYPES.map(noteType => frameFor(item.id, noteType))
    : [frameFor(item.id, 'tap')];
  const slot = box.width / frames.length;

  return (
    <Group>
      {frames.map((frame, index) => (
        <FrameTile
          key={`${frame.x}:${frame.y}`}
          image={image}
          frame={frame}
          box={{
            left: box.left + index * slot,
            top: box.top,
            width: slot,
            height: box.height,
          }}
        />
      ))}
    </Group>
  );
}

/**
 * One frame out of the atlas sheet, scaled uniformly into `box` and centred.
 *
 * `NoteSprite.tsx`'s clip-plus-fill, re-derived in this screen's pixel space: the installed Skia
 * has no crop on the drawing path, so the frame is drawn by clipping to its box and filling that
 * box with the whole sheet offset so the frame's source offset lands on the clip. `FrameImage`
 * there is private and belongs to milestone 10's file, which is why the arithmetic is repeated
 * rather than borrowed (the third copy — see the header).
 */
function FrameTile({
  image,
  frame,
  box,
}: {
  image: ReturnType<typeof useNoteSkinImage>;
  frame: AtlasFrame;
  box: StageBox;
}) {
  // The first frames after mount have no decoded sheet. Art-less is the honest state; a throw here
  // would take the whole modal down for a picture.
  if (image === null) return null;

  const fit = Math.min(box.width / frame.w, box.height / frame.h);
  const width = frame.w * fit;
  const height = frame.h * fit;
  const left = box.left + (box.width - width) / 2;
  const top = box.top + (box.height - height) / 2;

  return (
    <Group clip={{ x: left, y: top, width, height }}>
      <SkiaImage
        image={image}
        x={left - frame.x * fit}
        y={top - frame.y * fit}
        width={ATLAS_MAP.width * fit}
        height={ATLAS_MAP.height * fit}
        fit="fill"
      />
    </Group>
  );
}

/**
 * The sold-out treatment: a diagonal hatch and one slash across the preview.
 *
 * `07_shop.json`'s `render_style` and `10_customization_menu.json`'s `A_GREYED` both ask for
 * "hatched/crossed out", and this screen reaches the same two items by deep link, so it draws the
 * same picture. Nothing here needs a press: the price button still answers with a toast.
 */
function SoldOutOverlay({ box }: { box: StageBox }) {
  const step = box.width / 5;
  const hatch: string[] = [];

  for (let offset = -box.height; offset < box.width; offset += step) {
    hatch.push(
      `M ${box.left + offset} ${box.top + box.height} L ${box.left + offset + box.height} ${box.top}`,
    );
  }

  return (
    <Group>
      <Group clip={{ x: box.left, y: box.top, width: box.width, height: box.height }}>
        {hatch.map(path => (
          <Path key={path} path={path} style="stroke" strokeWidth={1.5} color={neon.edgeDim} />
        ))}
      </Group>
      <Path
        path={`M ${box.left} ${box.top} L ${box.left + box.width} ${box.top + box.height}`}
        style="stroke"
        strokeWidth={2.5}
        strokeCap="round"
        color={neon.edgeDim}
      />
    </Group>
  );
}

/**
 * The hero layer's contents: the item's detail art, drawn at the flight's **destination** size.
 *
 * It reuses `PreviewArt` rather than re-deriving the drawing, so the layer that travels and the
 * preview it lands on cannot disagree about what the item looks like. The box is origin-zero
 * because the layer's own `View` is already positioned at the preview rect; `showingInPlay` is
 * always `false` here, because a flight starts from the Shop's card, which draws the detail frame —
 * a flight began on a toggle would have to remember that, and no route reaches here with one.
 */
function HeroPreview({
  item,
  image,
  clock,
  stillClock,
  box,
}: {
  item: CosmeticItem;
  image: ReturnType<typeof useNoteSkinImage>;
  clock: SharedValue<number>;
  stillClock: SharedValue<number>;
  box: StageBox;
}) {
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <PreviewArt
        item={item}
        image={image}
        box={box}
        showingInPlay={false}
        clock={clock}
        stillClock={stillClock}
      />
      {item.soldOut ? <SoldOutOverlay box={box} /> : null}
    </Canvas>
  );
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  /**
   * The dimmed Shop behind the card, full-window rather than stage-sized: the letterbox margins
   * must dim with the stage, or the modal reads as a bright rectangle inside a bright frame.
   * `neon.scrim` is the token minted for `08_skin_detail_popup.json`'s "dimmed" background.
   */
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: neon.scrim,
  },
  preview: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: neon.edgeDim,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(11, 11, 18, 0.55)',
  },
  /**
   * The card's own preview while the hero is flying. Hidden rather than unmounted: the hero is the
   * same drawing at the same rect, and dropping the real preview's `View` would re-lay-out the card
   * at the exact moment the layer lands on it.
   */
  previewHidden: {
    opacity: 0,
  },
  /**
   * The travelling preview. `overflow: 'hidden'` so the art is clipped to the shrinking rectangle
   * rather than spilling past it, and `borderRadius` matching the card's preview so the corners do
   * not snap at the hand-off.
   */
  hero: {
    position: 'absolute',
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(11, 11, 18, 0.55)',
    zIndex: 10,
  },
  name: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.8,
    textAlign: 'center',
    includeFontPadding: false,
  },
  flavor: {
    position: 'absolute',
    color: colors.textSecondary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  refusalTitle: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.8,
    textAlign: 'center',
    includeFontPadding: false,
  },
  refusalBody: {
    position: 'absolute',
    color: colors.textSecondary,
    textAlign: 'center',
    includeFontPadding: false,
    fontFamily: fonts.mono,
  },
});
