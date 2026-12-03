/**
 * `/shop` — the Shop menu. Phase 6, milestone 8: `wireframes/07_shop.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One *scrollable* screen holding two stacked cards — `shop_card_skins` `{10, 10, 47, 40}` and
 * `shop_card_partner` `{10, 52, 47, 40}`, each with a notched flag tab over its top-left corner,
 * a coin balance in its top-right, and a grid of item cards. A `scroll_down_hint` down arrow
 * ("Swipe down") sits beside the Skins grid and a `scroll_icon` (up/down arrows) in the bottom-right
 * of the Partner card. Every rect below is `SHOP_LAYOUT`'s, converted through `menuRect` — the one
 * conversion `menuLayout.ts` owns — and **no number in this file re-states a wireframe percentage**.
 *
 * The item cards inside each grid are the one thing the spec does not place: `07_shop.json`'s
 * `items[]` carry a name, a price and a state but **no `bounds_pct`**, and `item_style` gives only
 * card appearance and two font sizes. So each card's box is derived from its own grid box and the
 * item count, and the 2.5 % gap between them is **borrowed** from
 * `10_customization_menu.json#skins_grid` (whose four cards are 9.5 % wide on a 2.5 % pitch). The
 * derivation lives here rather than in `menuLayout.ts` because decision 1's rule is that the table
 * holds wireframe-derived rects only; this is a drawing choice and is owed to
 * `docs/wireframe-mapping.md` as a deviation when milestone 12 writes the layout record.
 *
 * # Both cards, one ScrollView, and the travel that makes the gesture honest
 *
 * The two cards together already fit inside the wireframe's 1000-px canvas (`y: 10…50` and
 * `52…92`), so a `ScrollView` whose content is exactly one canvas tall would rubber-band and the
 * "Swipe down" arrow and the tabs would point at a gesture that moves nothing. The screen is drawn
 * **as the wireframe composes it** and the content is made taller by exactly the Partner card's own
 * top edge, so the maximum scroll position puts that card's top at the top of the viewport. That is
 * a small, deliberate departure from "content = 100 % of the canvas" and it is what makes the two
 * tabs ("Scroll/jump to Skins section") and the `scroll_icon` do something visible. Recorded as a
 * deviation above; every card stays on its wireframe rect within the content.
 *
 * The tabs jump: Skins to the top, Partner to its own card's top, which is the furthest the view
 * can scroll. The active tab follows the scroll position, and the write into React state happens
 * **only when the derived section changes** — `app/home.tsx` states the rule this screen obeys:
 * no per-frame value in React state.
 *
 * # Both balances are one number
 *
 * `currency_skins` and `currency_partner` are separate rects in the spec (two cards, both drawing
 * `10,123`), and both pills take `app.profile.coins` from the **single**
 * `useSyncExternalStore(subscribe, snapshot, snapshot)` read at the top of this file. When
 * milestone 9's purchase deducts coins, both pills update together because they are the same
 * value, which is what "a currency balance is always visible in each section" means.
 *
 * # Sold out is drawn, and inert
 *
 * `skins_grid`'s third card is Primary and it is `SOLD` in the catalogue — and *owned*, which
 * `state/cosmetics.ts` explains are two different facts. It renders hatched and slashed across the
 * preview, its price line reads `SOLD`, and it is a plain `View` — **not** a `Pressable` with a
 * disabled flag — so there is no press handler to reach, which is `PillButton`'s
 * "absent-not-greyed" doctrine applied to a card. §3.5 requires sold-out items to be
 * non-interactive and still *visible*, and the sketch's `A_TAP_POPUP` arrow pointing at the third
 * skin card is the wireframe saying the same thing.
 *
 * **Vesper (Partner Two) is no longer one of them.** `07_shop.json` draws that card SOLD, but the
 * build sells it at 10,000 coins: kept SOLD *and* unowned it was unreachable from both the Shop and
 * Customization, which is the reported defect. `state/cosmetics.ts`'s header records the
 * deviation, and `docs/wireframe-mapping.md` carries it too, so the next reader comparing a
 * screenshot to the sketch finds the reason rather than the bug.
 *
 * The SOLD treatment itself still has one card to run on, and the mechanism is unchanged: a
 * hatched, unpressable card is drawn `muted` on a **frozen clock** (`useSharedValue(0)`), because
 * something that breathes pulls the eye toward something that cannot be pressed. A card you can buy
 * gets the live clock and idles, because it is a preview and not a tombstone.
 *
 * # Card previews, and the mapping that is stale
 *
 * A skin card draws the skin's real `tap` frame out of the committed atlas (`frameFor(id, 'tap')`
 * plus one `useNoteSkinImage()` call for the screen), clipped and offset the way
 * `NoteSprite.tsx`'s private `FrameImage` does it — reimplemented here because that helper is
 * private and `NoteSprite.tsx` is milestone 10's file.
 *
 * The frame is read **by the cosmetic id directly**, and deliberately **not** through
 * `atlasSkinFor`: `state/cosmetics.ts#ATLAS_SKIN_BY_COSMETIC` still maps `pastel` and `tropical`
 * to `null` (milestone 3 widened `SKIN_IDS` and the atlas to four rows but did not flip that
 * mapping, and no milestone's file list names the module). Reading through it would give two of
 * the three skin cards no preview at all — a purchase with no payoff, which is the lie the phase
 * plan's risk 1 forbids. The two id tuples are the same four ids today (`SKIN_IDS` and
 * `COSMETIC_SKIN_IDS`), so the direct read is also type-safe; when milestone 10 or 11 flips the
 * mapping, this call is already the right one.
 *
 * Partner cards draw `CHARACTERS[id]` from `src/render/characters/registry.ts`, which is total over
 * the catalogue's partner ids by construction — the previews are the registry's second real
 * consumer after Home. The preview also degrades honestly: `useImage` returns `null` for the first
 * frames, and the cards draw without art rather than throwing.
 *
 * # The tap, and the route that does not exist yet
 *
 * An available card pushes `/shop-item?item=<id>`. That route is **milestone 9's** and does not
 * exist at this head, so until it lands a press reaches expo-router's unmatched-route screen — the
 * same stated cost `app/home.tsx` recorded for `/shop`, `/customization` and `/settings` before
 * this milestone. Nothing here is stubbed, and nothing here needs editing when milestone 9 lands.
 *
 * Menu BGM needs no work: `src/audio/menuBgm.ts` already allowlists `/shop` and `/shop-item`, and
 * `MenuBgmHost` is mounted outside the stack, so the loop survives Home → Shop → back.
 *
 * # What this file does not do
 *
 * No purchase, no price button and no toast — milestone 9 owns the pop-up and the economy's write
 * path; this screen only reads. No route transition of its own: the push to `/shop-item` slides and
 * the pop-up fades, and both are declared in `app/_layout.tsx` (milestone 12). The one motion this
 * file owns is the **hero hand-off** — an available card passes its preview's on-screen rect as
 * route params, so the pop-up's preview can grow out of the card the player touched. That is why
 * `handleScroll` writes `scrollY` into a ref: the rect is only right if the scroll offset is
 * current, and a state write per frame would re-render every card. No SFX shop: `A_SFX`
 * ("[can also buy special SFX for rhythm gameplay]") is a bracketed annotation with no element and
 * no rect, and this phase's description does not name SFX sales, so it is recorded rather than
 * invented. `A_SHOP_LABEL` (the vertical "Shop" word beside the cards) is likewise an annotation,
 * not an element. The hatch/slash treatment is local to this file for now; milestone 10's locked
 * Customization cards need the same drawing, and moving it into `src/ui/components` then is that
 * milestone's call — duplicating it here was the smaller cost than editing the kit for a screen
 * that is not milestone 10's.
 */

import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Image as SkiaImage, Path, useClock } from '@shopify/react-native-skia';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

import { ATLAS_MAP, frameFor } from '@/assets/atlas';
import { WASHES } from '@/assets/registry';
import type { AtlasFrame } from '@/assets/types';
import { owns, shopCardLabel } from '@/state/economy';
import {
  CATALOGUE,
  SHOP_PARTNER_ORDER,
  SHOP_SKIN_ORDER,
  titleFor,
  type CosmeticPartnerId,
  type CosmeticSkinId,
  type ItemId,
} from '@/state/cosmetics';
import type { ProfileState } from '@/state/profile';
import { snapshot, subscribe } from '@/state/store';
import { CHARACTERS } from '@/render/characters/registry';
import { useNoteSkinImage } from '@/render/NoteSprite';
import { CurrencyPill, IconButton, MenuCard, SectionTab } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { SHOP_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { colors, fonts, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function ShopRoute() {
  return (
    <DesignStage shell={{ layout: SHOP_LAYOUT, keys: SHELL_KEYS.shop }}>
      {metrics => <ShopScreen metrics={metrics} />}
    </DesignStage>
  );
}

/** Which of the two stacked sections the screen is showing. Drives the two tabs' active state. */
type ShopSection = 'skins' | 'partner';

/**
 * The gap between two item cards in a grid, as a percentage of the canvas width.
 *
 * **Borrowed** from `10_customization_menu.json#skins_grid`, whose cards are 9.5 % wide on a
 * 2.5 % pitch — `07_shop.json` gives no gap at all. See the header for why it is here and not in
 * `menuLayout.ts`.
 */
const GRID_GAP_PCT = 2.5;

/** `item_style.name_font_px` and `item_style.price_font_px`, both 22, in design px. */
const ITEM_FONT_PX = 22;

/**
 * The invented way back to Home, one per card — `07_shop.json` draws none.
 *
 * `flows` in `07_shop.json` offer `shop → skin_detail_popup` and `shop → customization_menu` and
 * nothing else, so the screen shipped with **no exit** and trapped the player: the only way out was
 * the Android back button or a kill. The spec's omission is real (a shop with no way home is a
 * wireframe gap, not a design), so the control is invented and recorded in
 * `docs/wireframe-mapping.md`.
 *
 * Two of them, one per card, on `settings.tsx`'s precedent for its two close buttons: the screen
 * scrolls, so a single control would be off-screen half the time and the exit would look absent
 * again. Each sits in the card's own top-right corner, clear of the tab (which ends at `x: 25` /
 * `x: 26`), clear of the currency pill (which starts at `x: 44`), and above the grid (which starts
 * at `y: 19` / `y: 61`). They are re-origined with `local()` against their own card, so the shell
 * fit maps them with everything else and they cannot drift off the stage.
 *
 * **Not** in `menuLayout.ts`: decision 1 keeps that table wireframe-derived, and
 * `menuLayout.test.ts` audits every key in it against the committed JSON. An invented rect belongs
 * with the screen that draws it, which is the same call `customization.tsx#BACK_AFFORDANCE` makes.
 */
const HOME_AFFORDANCE_SKINS = { x: 37, y: 11, w: 4, h: 5 } as const;
const HOME_AFFORDANCE_PARTNER = { x: 37, y: 53, w: 4, h: 5 } as const;

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function ShopScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;

  /*
   * The profile store, read once. This screen needs only this store — `store.ts` documents the
   * `snapshot` name collision with `sessionStore`, and no route needs both until milestone 9's
   * pop-up reads a finished run.
   */
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);

  const [section, setSection] = useState<ShopSection>('skins');
  /*
   * The scroll view's imperative handle. `scrollTo` is the only reason it is here: the two tabs and
   * the `scroll_icon` jump the view, which is what makes them controls rather than labels. The
   * instance type is named rather than inferred because this React Native version types the
   * `ScrollView` value as a component, so `useRef<ScrollView>` would be a ref to the component
   * instead of to the mounted view.
   */
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  /*
   * The live scroll offset, **in a ref and not in state**. The hero transition below needs the
   * current offset at the instant a card is pressed; a state write on every scroll would re-render
   * both cards and every preview at 60 Hz while a thumb is down, which is the cost `handleScroll`'s
   * gated section write exists to avoid. A ref is read at press time and never during render.
   */
  const scrollY = useRef(0);

  /** The atlas sheet, decoded once for the three skin previews. `null` for the first frames. */
  const atlasImage = useNoteSkinImage();

  /** Skia's frame clock. Only Partner One's preview reads it; Vesper gets a frozen clock. */
  const clock = useClock();
  /** A clock that never advances — `Pet.tsx`'s documented mechanism for a still drawing. */
  const frozenClock = useSharedValue(0);

  /** Every wireframe rect, converted once per stage size — `menuRect` is the one conversion. */
  const boxes = useMemo(() => {
    const skinsCard = menuRect(SHOP_LAYOUT.shopCardSkins, canvas, scale);
    const partnerCard = menuRect(SHOP_LAYOUT.shopCardPartner, canvas, scale);
    const skinsGrid = menuRect(SHOP_LAYOUT.skinsGrid, canvas, scale);
    const partnersGrid = menuRect(SHOP_LAYOUT.partnersGrid, canvas, scale);

    return {
      skinsCard,
      partnerCard,
      skinsTab: local(menuRect(SHOP_LAYOUT.skinsTab, canvas, scale), skinsCard),
      partnerTab: local(menuRect(SHOP_LAYOUT.partnerTab, canvas, scale), partnerCard),
      currencySkins: local(menuRect(SHOP_LAYOUT.currencySkins, canvas, scale), skinsCard),
      currencyPartner: local(menuRect(SHOP_LAYOUT.currencyPartner, canvas, scale), partnerCard),
      scrollDownHint: local(menuRect(SHOP_LAYOUT.scrollDownHint, canvas, scale), skinsCard),
      scrollIcon: local(menuRect(SHOP_LAYOUT.scrollIcon, canvas, scale), partnerCard),
      // The two invented Home controls — see `HOME_AFFORDANCE_SKINS`. Re-origined into their own
      // card like every other child, so the shell fit carries them with the card they sit on.
      homeSkins: local(menuRect(HOME_AFFORDANCE_SKINS, canvas, scale), skinsCard),
      homePartner: local(menuRect(HOME_AFFORDANCE_PARTNER, canvas, scale), partnerCard),
      // The item cards, derived from their own grid and the catalogue's shelf order. See the
      // header: this is the one invented rect family on the screen.
      skinsCards: gridCards(SHOP_SKIN_ORDER.length, skinsGrid, canvas.width, scale).map(box =>
        local(box, skinsCard),
      ),
      partnerCards: gridCards(SHOP_PARTNER_ORDER.length, partnersGrid, canvas.width, scale).map(
        box => local(box, partnerCard),
      ),
      /** The Partner card's stage top: the tabs' jump target and the extra scroll travel. */
      partnerTop: partnerCard.top,
    } as const;
  }, [canvas, scale]);

  /*
   * The content is the wireframe's composition plus exactly enough below it for the Partner card's
   * top edge to reach the viewport's top — see the header. This is the screen's one deliberate
   * departure from "content height = one canvas", and it is what makes the drawn swipe hints and
   * the two tab jumps do something.
   */
  const contentHeight = metrics.stageHeight + boxes.partnerTop;

  /**
   * Follow the scroll position into the active tab, and only when the section actually changed.
   *
   * A scroll listener that called `setSection` every frame would re-render the two pills, the tabs
   * and every card at 60 Hz while a thumb is down — the stutter `home.tsx` names. The functional
   * update returns the previous value when the derived section is the same, so React bails out.
   */
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    // The offset is kept for the hero transition and never read during render — see `scrollY`.
    scrollY.current = event.nativeEvent.contentOffset.y;
    const next: ShopSection =
      event.nativeEvent.contentOffset.y > boxes.partnerTop / 2 ? 'partner' : 'skins';
    setSection(previous => (previous === next ? previous : next));
  }

  /**
   * Open an item's pop-up, handing it the preview's **on-screen** rect so the pop-up's preview can
   * grow out of the card the player actually touched.
   *
   * Three coordinate spaces meet here, and the rect is only right when all three are added:
   * `previewBox` is local to the item card, the item card is local to its `MenuCard` (`local`, above
   * — the same re-origining every child of a card gets), and both cards live inside the scrolled
   * content. So the stage rect is `parent + card + preview`, and the screen rect subtracts the
   * scroll offset. Skip the parent and the preview launches from the card's top-left corner; skip
   * the offset and pressing a card after a swipe launches it from above the screen — both read as
   * bugs rather than as transitions.
   *
   * Values are rounded integers: a route param is a string, and a sub-pixel float in a URL is
   * precision nobody can use. `shop-item.tsx` treats an absent or non-finite pair as "no hero",
   * which is the deep-link path — `economy.ts` allows `/shop-item?item=…` on its own.
   */
  function openItem(id: ItemId, parent: StageBox, card: StageBox): void {
    const preview = previewBox(card);
    const x = Math.round(parent.left + card.left + preview.left);
    const y = Math.round(parent.top + card.top + preview.top - scrollY.current);
    const w = Math.round(preview.width);
    const h = Math.round(preview.height);

    router.push(`/shop-item?item=${id}&fromX=${x}&fromY=${y}&fromW=${w}&fromH=${h}`);
  }

  function jumpTo(target: ShopSection) {
    scrollRef.current?.scrollTo({
      y: target === 'partner' ? boxes.partnerTop : 0,
      animated: true,
    });
  }

  return (
    <View style={styles.root}>
      {/* The cards wash, as on Home: the menu-card art family, dimmed and never eating a press. */}
      <Image source={WASHES.cards} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <ScrollView
        ref={scrollRef}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ height: contentHeight, width: metrics.stageWidth }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="shop-scroll">
        {/* ---------------------------------------------------------------- */}
        {/* The Skins section                                                 */}
        {/* ---------------------------------------------------------------- */}
        <MenuCard
          rect={boxes.skinsCard}
          cornerRadius={radii.card * scale}
          texture="grain"
          testID="shop-card-skins">
          <SectionTab
            rect={boxes.skinsTab}
            label="Skins"
            active={section === 'skins'}
            onPress={() => jumpTo('skins')}
            testID="shop-tab-skins"
          />

          <CurrencyPill
            amount={app.profile.coins}
            rect={boxes.currencySkins}
            scale={scale}
            testID="shop-currency-skins"
          />

          <ScrollDownHint box={boxes.scrollDownHint} />

          {/*
            * The way out, which `07_shop.json` does not draw — see `HOME_AFFORDANCE_SKINS`.
            *
            * `replace('/home')`, always, and **not** `canGoBack() ? back() : …`: the glyph is a
            * house, so it goes to the house. `select.tsx` and `customization.tsx` both record the
            * bug that a branching version caused — the one home symbol on a screen behaving like a
            * browser back button, landing on whatever route happened to be under it.
            */}
          <IconButton
            glyph="house"
            rect={boxes.homeSkins}
            hitSlop={16}
            onPress={() => router.replace('/home')}
            accessibilityLabel="Back to the Home menu"
            testID="shop-home-skins"
          />

          {SHOP_SKIN_ORDER.map((id, index) => (
            <SkinCard
              key={id}
              balance={boxes.skinsCards[index]}
              parent={boxes.skinsCard}
              id={id}
              profile={app.profile}
              image={atlasImage}
              scale={scale}
              onOpen={openItem}
            />
          ))}
        </MenuCard>

        {/* ---------------------------------------------------------------- */}
        {/* The Partner section                                               */}
        {/* ---------------------------------------------------------------- */}
        <MenuCard
          rect={boxes.partnerCard}
          cornerRadius={radii.card * scale}
          texture="grain"
          testID="shop-card-partner">
          <SectionTab
            rect={boxes.partnerTab}
            label="Partner"
            active={section === 'partner'}
            onPress={() => jumpTo('partner')}
            testID="shop-tab-partner"
          />

          <CurrencyPill
            amount={app.profile.coins}
            rect={boxes.currencyPartner}
            scale={scale}
            testID="shop-currency-partner"
          />

          {/* The Partner card's own way out — the same control, the same always-`replace`. */}
          <IconButton
            glyph="house"
            rect={boxes.homePartner}
            hitSlop={16}
            onPress={() => router.replace('/home')}
            accessibilityLabel="Back to the Home menu"
            testID="shop-home-partner"
          />

          {SHOP_PARTNER_ORDER.map((id, index) => (
            <PartnerCard
              key={id}
              balance={boxes.partnerCards[index]}
              parent={boxes.partnerCard}
              id={id}
              profile={app.profile}
              clock={clock}
              frozenClock={frozenClock}
              scale={scale}
              onOpen={openItem}
            />
          ))}

          {/*
           * The reverse affordance: the wireframe's circular up/down arrow in the Partner card's
           * corner. It is a control — markup that says "the screen is scrollable" and does nothing
           * would be a dead button — and it returns to the Skins section, which is what
           * `scroll_icon`'s annotation describes.
           */}
          <IconButton
            glyph="updown"
            rect={boxes.scrollIcon}
            onPress={() => jumpTo('skins')}
            accessibilityLabel="Scroll back to the Skins section"
            testID="shop-scrollIcon"
          />
        </MenuCard>
      </ScrollView>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard`, `SectionTab` and `CurrencyPill` are all `position: 'absolute'`, and React Native
 * measures an absolute child from its parent's own box — so a tab placed with its *stage*
 * `left`/`top` inside a card lands double-offset. `IconButton.tsx` records exactly this trap for
 * its circle. The size is unchanged; only the origin moves.
 */
function local(box: StageBox, parent: StageBox): StageBox {
  return {
    left: box.left - parent.left,
    top: box.top - parent.top,
    width: box.width,
    height: box.height,
  };
}

/**
 * `count` item cards across one grid box, in stage coordinates.
 *
 * `07_shop.json` gives no per-item rects and no gap, so this is the drawing choice the header
 * describes: equal widths on the borrowed `GRID_GAP_PCT` pitch, each card as tall as its grid.
 * Derived per grid rather than from a shared constant, because the two grids are different widths
 * (`41` and `33`) for different item counts — three cards where two sit, so the partner cards are
 * genuinely wider and a shared card width would be wrong on one of them.
 */
function gridCards(
  count: number,
  grid: StageBox,
  canvasWidth: number,
  scale: number,
): StageBox[] {
  const gap = ((canvasWidth * GRID_GAP_PCT) / 100) * scale;
  const width = (grid.width - gap * (count - 1)) / count;

  return Array.from({ length: count }, (_, index) => ({
    left: grid.left + index * (width + gap),
    top: grid.top,
    width,
    height: grid.height,
  }));
}

/**
 * The square preview inside an item card, in card-local coordinates.
 *
 * A tenth of the card's width as an inset, and the square fills what is left of the width unless
 * the card is short enough that 62 % of its height is the smaller measurement — which is the case
 * on a letterboxed stage. The card's own name and price lines sit under this box.
 */
function previewBox(card: StageBox): StageBox {
  const inset = card.width * 0.1;
  const room = card.width - inset * 2;
  const side = Math.min(room, card.height * 0.62);

  return {
    left: inset + (room - side) / 2,
    top: inset,
    width: side,
    height: side,
  };
}

/* -------------------------------------------------------------------------- */
/* One skin card                                                              */
/* -------------------------------------------------------------------------- */

/**
 * A skin's card: preview, name, price — and, for a SOLD item, the hatch and slash and no handler.
 *
 * The layout is identical for both kinds of card; the branch is only in the outer element and the
 * price line. `purchaseActionLabel` is the **same** function milestone 9's pop-up button calls, so
 * the card and the button cannot word a price differently (`formatScore` inside it is the app's
 * one thousands separator).
 */
function SkinCard({
  balance,
  parent,
  id,
  profile,
  image,
  scale,
  onOpen,
}: {
  balance: StageBox;
  parent: StageBox;
  id: CosmeticSkinId;
  profile: ProfileState;
  image: ReturnType<typeof useNoteSkinImage>;
  scale: number;
  onOpen: (id: ItemId, parent: StageBox, card: StageBox) => void;
}) {
  const item = CATALOGUE[id];
  const preview = previewBox(balance);

  /*
   * Read the atlas row by the cosmetic id directly, not through `atlasSkinFor` — see the header.
   * `SKIN_IDS` and `COSMETIC_SKIN_IDS` are the same four ids, so this needs no cast; the day one of
   * them gains an id the other lacks, `typecheck` is what says so.
   */
  const frame = frameFor(id, 'tap');

  return (
    <ItemCardFrame
      box={balance}
      parent={parent}
      id={id}
      profile={profile}
      scale={scale}
      soldOut={item.soldOut}
      onOpen={onOpen}
      preview={
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <SkinPreview image={image} frame={frame} box={preview} />
          {item.soldOut ? <SoldOutOverlay box={preview} /> : null}
        </Canvas>
      }
    />
  );
}

/**
 * One frame out of the atlas sheet, scaled uniformly into `box` and centred.
 *
 * This is `NoteSprite.tsx`'s clip-plus-fill technique, re-derived here in the card's own pixel
 * space: the installed Skia has no crop on the drawing path, so the frame is drawn by clipping to
 * its box and filling that box with the whole sheet offset so the frame's source offset lands on
 * the clip. `NoteSprite.tsx`'s `FrameImage` is private and belongs to milestone 10's file, which
 * is why the arithmetic is repeated rather than borrowed.
 */
function SkinPreview({
  image,
  frame,
  box,
}: {
  image: ReturnType<typeof useNoteSkinImage>;
  frame: AtlasFrame;
  box: StageBox;
}) {
  // The first frames after mount have no decoded sheet. A card without art is the honest state;
  // a throw here would take the whole screen down for a picture.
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
 * Drawn in the card's own canvas, clipped to the preview square, at the dim edge colour — the
 * wireframe's "sold-out items are hatched/crossed out" (its own `render_style`), and the same
 * drawing `10_customization_menu.json` asks of a locked card. Nothing here needs a press.
 */
function SoldOutOverlay({ box }: { box: StageBox }) {
  const step = box.width / 5;
  const hatch: string[] = [];

  // Lines at 45°, from each start on the bottom edge up to the top edge. Walk from
  // `-box.height` so the first line enters the square at its left edge rather than at the corner.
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
      {/* The one heavier stroke, in the opposite direction, so "crossed out" reads at a glance. */}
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

/* -------------------------------------------------------------------------- */
/* One partner card                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A partner's card: the creature, its name, its price.
 *
 * The SOLD branch is generic and now runs on no partner card — Vesper is a shelf item — but it is
 * kept because it is the treatment the sketch draws and a future SOLD partner should not have to
 * reinvent it: a SOLD card takes the `muted` palette and the frozen clock, and a card you can buy
 * idles on the screen's live clock.
 */
function PartnerCard({
  balance,
  parent,
  id,
  profile,
  clock,
  frozenClock,
  scale,
  onOpen,
}: {
  balance: StageBox;
  parent: StageBox;
  id: CosmeticPartnerId;
  profile: ProfileState;
  clock: SharedValue<number>;
  frozenClock: SharedValue<number>;
  scale: number;
  onOpen: (id: ItemId, parent: StageBox, card: StageBox) => void;
}) {
  const item = CATALOGUE[id];
  const Character = CHARACTERS[id];
  const preview = previewBox(balance);

  return (
    <ItemCardFrame
      box={balance}
      parent={parent}
      id={id}
      profile={profile}
      scale={scale}
      soldOut={item.soldOut}
      onOpen={onOpen}
      preview={
        <Canvas
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <Group transform={[{ translateX: preview.left }, { translateY: preview.top }]}>
            <Character
              width={preview.width}
              height={preview.height}
              clock={item.soldOut ? frozenClock : clock}
              muted={item.soldOut}
            />
          </Group>
          {item.soldOut ? <SoldOutOverlay box={preview} /> : null}
        </Canvas>
      }
    />
  );
}

/* -------------------------------------------------------------------------- */
/* The card frame both kinds share                                            */
/* -------------------------------------------------------------------------- */

/**
 * The card's box, its preview slot, its name and its price — and the press, or the absence of one.
 *
 * # Two ways a card is unavailable, and one branch
 *
 * A card you **cannot buy** is drawn as a plain `View` with no press handler and nothing for a
 * screen reader to call a button. `soldOut` is one way to be unavailable; **owning the item** is
 * the other, and it is the reported *"buying something doesn't mark it as sold in the shop menu"*.
 * The price line already changed on purchase (the store notifies and this screen is mounted under
 * the pop-up), but it changed to `Equip`, and the card stayed a live `Pressable` — so a bought card
 * still read as something to buy. `shopCardLabel` is the shelf's word: `SOLD` once you own it.
 *
 * The two unavailability causes are **not** drawn identically, and that split is deliberate:
 *
 * - a `soldOut` card gets the hatch and the slash, which mean "never available";
 * - an owned card keeps its art untouched, because the art is what the player just paid for. A
 *   bought card reads `SOLD` and does not open, and that is the whole statement.
 *
 * `soldOut` (not `unavailable`) drives the `muted` palette and the frozen clock, so a bought
 * partner keeps idling: it is alive and yours, not a tombstone.
 */
function ItemCardFrame({
  box,
  parent,
  id,
  profile,
  scale,
  soldOut,
  onOpen,
  preview,
}: {
  box: StageBox;
  parent: StageBox;
  id: ItemId;
  profile: ProfileState;
  scale: number;
  soldOut: boolean;
  onOpen: (id: ItemId, parent: StageBox, card: StageBox) => void;
  preview: React.ReactNode;
}) {
  const item = CATALOGUE[id];
  const name = titleFor(id);
  /*
   * The price line, from the **shelf's** function rather than the pop-up button's. The button has
   * to offer `Equip` for an owned item; a shelf card has to stop offering anything, so the two
   * cannot share one string — see `economy.ts#shopCardLabel`. Both still format a price the one
   * way, so `5,000` on a card and `5,000` on the button are the same string.
   */
  const price = shopCardLabel(profile, item.kind, id);
  /** Owned *or* never for sale. Either way there is nothing on this card to buy. */
  const unavailable = soldOut || owns(profile, item.kind, id);
  const previewRect = previewBox(box);
  const nameTop = previewRect.top + previewRect.height + box.height * 0.05;
  /*
   * `item_style` fixes the name and price at 22 design px. A card is roughly 12 × 24 % of the
   * canvas, so on a phone that is a ~76 × 96 dp box — the kit's clamping convention
   * (`Math.max(8, …)`) is what keeps two lines of type inside it on a letterboxed stage.
   */
  const font = Math.max(8, ITEM_FONT_PX * scale);

  const body = (
    <>
      {preview}
      <Text
        numberOfLines={1}
        style={[styles.itemName, { top: nameTop, fontSize: font, left: box.width * 0.1, right: box.width * 0.1 }]}>
        {name}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          styles.itemPrice,
          {
            top: nameTop + font * 1.35,
            fontSize: font,
            color: unavailable ? colors.textSecondary : neon.edge,
            left: box.width * 0.1,
            right: box.width * 0.1,
          },
        ]}>
        {price}
      </Text>
    </>
  );

  const frameStyle = {
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
  };

  if (unavailable) {
    return (
      <View
        accessible
        accessibilityRole="text"
        // The accessible name says which of the two states it is, since a reader cannot see whether
        // the card is hatched. "Sold out" is the shelf's word and "sold" is the player's receipt.
        accessibilityLabel={soldOut ? `${name}, sold out` : `${name}, sold`}
        testID={`shop-item-${id}`}
        style={[styles.itemCard, soldOut ? styles.itemCardSoldOut : null, frameStyle]}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${price}`}
      onPress={() => onOpen(id, parent, box)}
      testID={`shop-item-${id}`}
      style={({ pressed }) => [styles.itemCard, frameStyle, pressed ? styles.pressed : null]}>
      {body}
    </Pressable>
  );
}

/**
 * `scroll_down_hint`: a down arrow with the label "Swipe down".
 *
 * The spec draws it as a `gesture_hint` and gives it **no `interaction`**, so it is a hint and not
 * a control: it has no press handler and `pointerEvents="none"` so it cannot eat a tap on the card
 * beneath it. The arrow is drawn locally as a Skia path because `GLYPH_NAMES` has no
 * down-chevron, and adding one would mean editing milestone 1's `IconButton.tsx` for this file.
 */
function ScrollDownHint({ box }: { box: StageBox }) {
  const arrow = Math.min(box.width * 0.6, box.height * 0.45);
  const arrowScale = arrow / 24;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      testID="shop-scrollDownHint"
      style={[styles.hint, { left: box.left, top: box.top, width: box.width, height: box.height }]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group transform={[{ translateX: (box.width - arrow) / 2 }, { translateY: box.height * 0.05 }, { scale: arrowScale }]}>
          <Path
            path="M12 4v15M5 13l7 6 7-6"
            style="stroke"
            strokeWidth={2}
            strokeCap="round"
            strokeJoin="round"
            color={neon.edgeDim}
          />
        </Group>
      </Canvas>
      <Text
        numberOfLines={1}
        style={[styles.hintLabel, { top: box.height * 0.58, fontSize: Math.max(8, box.height * 0.13) }]}>
        Swipe down
      </Text>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  wash: {
    ...StyleSheet.absoluteFill,
    opacity: 0.42,
  },
  itemCard: {
    position: 'absolute',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(94, 224, 192, 0.18)',
    backgroundColor: 'rgba(21, 21, 31, 0.55)',
    overflow: 'hidden',
  },
  itemCardSoldOut: {
    borderColor: 'rgba(242, 242, 247, 0.10)',
    backgroundColor: 'rgba(21, 21, 31, 0.38)',
  },
  itemName: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  itemPrice: {
    position: 'absolute',
    fontFamily: fonts.mono,
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  hint: {
    position: 'absolute',
    alignItems: 'center',
  },
  hintLabel: {
    position: 'absolute',
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  pressed: {
    opacity: 0.72,
  },
});
