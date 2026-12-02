/**
 * `/customization` — the Customization menu. Phase 6, milestone 10:
 * `wireframes/10_customization_menu.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One rounded card (`screen_card` `{14, 10, 58, 74}`, `corner_radius_px: 24`) holding two
 * sections. The Skins section is a `skins_tab`, a row of four skin cards, and a down-arrow
 * `scroll_hint` labelled "Scroll"; the Partner section is a `partner_tab` and a row of partner
 * cards. Every rect here is `CUSTOMIZATION_LAYOUT`'s, converted through `menuRect` — the one
 * conversion `menuLayout.ts` owns — and **no number in this file re-states a wireframe
 * percentage**. That table is milestone 1's and `menuLayout.test.ts` already audits it against
 * the spec, which is why this milestone adds **no rect** to it, and must not (see the invented
 * rects below).
 *
 * # The rects that are the table's, and the two that are invented
 *
 * The table's thirteen: `screenCard`, `skinsTab`, `toShopButton`, `skinsGrid`, the four skin
 * cards (`skinDefault`, `skinPrimary`, `skinPastelLocked`, `skinTropicalLocked`), `scrollHint`,
 * `partnerTab`, `partnerGrid` and the two partner cards (`partnerOne`, `partnerTwoLocked`).
 *
 * Two things this screen draws have **no** rect in the spec, and both live with this file rather
 * than in `menuLayout.ts`, because decision 1's rule is that the table holds wireframe-derived
 * rects only:
 *
 * 1. **The third partner card.** `partner_grid` is `w: 25` holding two `w: 10.5` cards, but the
 *    catalogue has three partners and the equipped default (the mascot) must be re-selectable —
 *    otherwise buying Pip and equipping it makes the mascot unreachable from the only screen that
 *    equips. So the row carries mascot + Pip + Vesper at the spec's own card size and 12.5 %
 *    pitch, and the third card's box is derived in `partnerCards` below. The catalogue's order is
 *    `[mascot, partner-one, partner-two]`, so the third slot is Vesper — the bug-shaped partner —
 *    and that is stated rather than shuffled: reordering the catalogue to put it second would edit
 *    `state/cosmetics.ts` and its test for a drawing choice.
 * 2. **The back affordance.** The `flows` list requires `customization_menu → home_menu` on
 *    "back/close" and the wireframe draws no such control, so one is added: a `house` glyph at
 *    `BACK_AFFORDANCE` below — bottom-left inside the card, mirroring Home's `return_to_start`
 *    size and placement style. The card's top-left is already the `skins_tab`.
 *
 * Both are owed to `docs/wireframe-mapping.md`, which milestone 12 writes.
 *
 * # `(Not Owned)` and the locked rect names
 *
 * `skinPastelLocked` / `skinTropicalLocked` / `partnerTwoLocked` are the table's names for the
 * wireframe's *first-launch* picture: the spec draws Pastel and Tropical hatched and captioned
 * "(Not Owned)", and Vesper "hatched, crossed out, and locked". **The screen does not trust those
 * names for the live state.** Whether a card is hatched is decided from `profile.ownedSkins` /
 * `profile.ownedPartners` at render time, so buying Pastel and returning here draws it owned,
 * pressable and selectable on the same rect the spec calls locked. The rect is a position; the
 * ownership is a fact about the store, and only one of the two may be baked in.
 *
 * That is also why Vesper reads **Not Owned** here rather than SOLD: it is a shelf item now
 * (`state/cosmetics.ts` records the deviation), so the honest caption is the one every other
 * unowned card uses, and pressing it points at the Shop.
 *
 * # One store read, one writer, and the words come from the economy
 *
 * A single `useSyncExternalStore(subscribe, snapshot, snapshot)` at the top — `store.ts`'s
 * documented shape, and the same one `shop.tsx` and `shop-item.tsx` use. This screen never writes
 * `profile.equipped` itself: every press goes through `equipItem(kind, id)`, which is `store.ts`'s
 * one write path and notifies only when something actually changed.
 *
 * **Every card is pressable, including the unowned and SOLD ones**, and every press answers with
 * `equipMessage(result)` when there is something to say. That is `economy.ts`'s own instruction —
 * a refusal is decided there "rather than by a disabled card, because a fast double tap on a
 * greyed card is a real path" — and it is what keeps the `not-owned` refusal reachable from a
 * screen. It also keeps the copy in one place: the toast that points a player at `to Shop` is
 * that message's existing text, not a second sentence written here. A successful equip has no
 * words at all (`equipMessage` returns `null` deliberately): the ring moves and, for a partner,
 * Home's mascot changes.
 *
 * # Haptics, and no audio of this screen's own
 *
 * A successful equip ticks through `src/feedback/haptics.ts#fireHaptic('flickTick')` — the same
 * module gameplay fires all five cues through, and the same `selectionAsync()` call this screen used
 * to make directly. The rewrite is phase 9's milestone 6: there is **one** importer of
 * `expo-haptics` in the app, so "no route imports it" is a property rather than a habit per screen.
 *
 * Gated on `settings.haptics` (§3.6's master toggle, milestone 11's row) and read at press time
 * rather than captured at mount, so flipping the setting and coming back is honoured without a
 * restart — the same live read `app/game.tsx`'s `fireCue` makes. The `.catch` that used to be here
 * is now `haptics.ts`'s: it swallows a rejection *and* a synchronous throw with one warn, which is
 * strictly more than this screen did, and a rejected haptic still cannot cost the press that caused
 * it. No `setAudioModeAsync` and no player: `src/audio/menuBgm.ts` already allowlists
 * `/customization` and `MenuBgmHost` is mounted outside the stack, so the menu loop is already
 * playing here and a second audio owner would fight it.
 *
 * # Scroll, and why it exists at all
 *
 * Both sections fit inside the wireframe's canvas, so a `ScrollView` whose content is exactly one
 * canvas tall would rubber-band and the `scroll_hint` and both tabs would point at a gesture that
 * moves nothing. This screen takes the Shop's documented compromise: the content is drawn as the
 * wireframe composes it and made taller by the Partner grid's own top edge, so the maximum scroll
 * puts that grid at the top of the viewport. That makes the hint and the two tab jumps do
 * something visible. `A_SIMILAR` ("looks very similar to Shop screen") is the spec's own reason to
 * follow `shop.tsx`'s shape here rather than invent one.
 *
 * The tabs jump; the active tab follows the scroll **only when the derived section changes**, so
 * a drag does not re-render the cards at 60 Hz.
 *
 * # No coin pill, and no price
 *
 * `10_customization_menu.json` draws no currency balance and no item price — this is the equip
 * screen, and the Shop is where prices live. There is no rect for a pill in the table and none is
 * invented. The `to Shop` button is the route to a price.
 *
 * # What this file does not do
 *
 * No purchase (`shop-item.tsx` owns it), no settings rows (milestone 11), no transitions or
 * press-depth animation (milestone 12). The hatch-and-slash treatment is the **third** local copy
 * of that drawing — `shop.tsx#SoldOutOverlay`, `shop-item.tsx` and this file's `LockedOverlay` —
 * and moving it into `src/ui/components` would mean editing two screens this milestone does not
 * own, so the duplication is recorded rather than taken, exactly as `shop.tsx` recorded it for
 * this milestone.
 */

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
import { fireHaptic } from '@/feedback/haptics';
import {
  CATALOGUE,
  CUSTOMIZATION_PARTNER_ORDER,
  CUSTOMIZATION_SKIN_ORDER,
  titleFor,
  type CosmeticKind,
  type CosmeticPartnerId,
  type CosmeticSkinId,
  type ItemId,
} from '@/state/cosmetics';
import { equipMessage, owns } from '@/state/economy';
import type { ProfileState } from '@/state/profile';
import { equipItem, snapshot, subscribe } from '@/state/store';
import { KIT_CONTROLS } from '@/telemetry/testKit';
import { noteControl, type RefusalKind } from '@/telemetry/store';
import { CHARACTERS } from '@/render/characters/registry';
import { useNoteSkinImage } from '@/render/NoteSprite';
import { IconButton, MenuCard, SectionTab, Toast } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { CUSTOMIZATION_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { colors, fonts, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The screen's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/** `skins_tab.style.font_size_px` — the spec's tab and heading size, in design px. */
const ITEM_FONT_PX = 18;

/** `skins_grid.item_style.caption_font_px` — the `(Not Owned)` suffix's size. */
const CAPTION_FONT_PX = 15;

/**
 * The third partner card's rect, in **percent of the canvas**, derived from the spec's own two.
 *
 * `partner_grid` is `{17, 55, 25, 18}` with `partner_one` at `{17.5, 55.5, 10.5, 17}` and
 * `partner_two_locked` at `{30, 55.5, 10.5, 17}` — a 12.5 % pitch. The third card continues that
 * pitch: `30 + 12.5 = 42.5`. It extends past `partnerGrid`'s declared `w: 25`, which is the
 * recorded deviation (the row reaches ≈ 53 % of the canvas, well inside `screenCard`'s 72 %), and
 * shrinking all three to ≈ 6.7 % wide to fit the grid's box would draw three cards narrower than
 * the spec's and miss the point of matching the Shop.
 *
 * A `Pct`, converted through `menuRect` like every other box: deriving it here rather than adding
 * a key to `menuLayout.ts` is decision 1's rule for an invented rect, and this constant is the one
 * place the derivation's numbers appear.
 */
const PARTNER_THIRD_CARD = { x: 42.5, y: 55.5, w: 10.5, h: 17 } as const;

/**
 * The back affordance's rect, in percent of the canvas — **invented**; the wireframe draws none.
 *
 * `10_customization_menu.json`'s `flows` require `customization_menu → home_menu` on "back/close",
 * so the screen needs one. Bottom-left inside the card, at Home's `return_to_start` size
 * (`{12, 76, 4, 5}`), which is the app's existing house-glyph affordance and is clear of both
 * grids and of `scroll_hint`.
 */
const BACK_AFFORDANCE = { x: 16, y: 76.5, w: 4, h: 5 } as const;

/** Which of the card's two rows is in view. Drives the two tabs' active state. */
type Section = 'skins' | 'partner';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function CustomizationRoute() {
  return (
    <DesignStage shell={{ layout: CUSTOMIZATION_LAYOUT, keys: SHELL_KEYS.customization }}>
      {metrics => <CustomizationScreen metrics={metrics} />}
    </DesignStage>
  );
}

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function CustomizationScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;

  /*
   * The profile store, read once. `store.ts` documents the `snapshot` name collision with
   * `sessionStore`; this screen needs only the profile, and the `(subscribe, snapshot, snapshot)`
   * triple is the documented shape.
   */
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);

  const [section, setSection] = useState<Section>('skins');
  /** The toast's line, or `null` for none. `Toast` unmounts on `null`. */
  const [toast, setToast] = useState<string | null>(null);

  /*
   * The scroll view's handle. `scrollTo` is the only reason for it: the two tabs and the
   * `scroll_hint` are controls, not labels. The instance type is named rather than inferred
   * because this React Native version types the `ScrollView` value as a component, so
   * `useRef<ScrollView>` would be a ref to the component rather than to the mounted view.
   */
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  /** The atlas sheet, decoded once for the four skin previews. `null` for the first frames. */
  const atlasImage = useNoteSkinImage();

  /** Skia's frame clock, for the partners that can be equipped. */
  const clock = useClock();
  /** A clock that never advances — the still drawing a SOLD card gets (`Pet.tsx`'s mechanism). */
  const frozenClock = useSharedValue(0);

  /** Every wireframe rect, converted once per stage size. Card children are re-origined. */
  const boxes = useMemo(() => {
    const card = menuRect(CUSTOMIZATION_LAYOUT.screenCard, canvas, scale);
    const skinsGrid = menuRect(CUSTOMIZATION_LAYOUT.skinsGrid, canvas, scale);
    const partnerGrid = menuRect(CUSTOMIZATION_LAYOUT.partnerGrid, canvas, scale);

    return {
      card,
      skinsTab: local(menuRect(CUSTOMIZATION_LAYOUT.skinsTab, canvas, scale), card),
      partnerTab: local(menuRect(CUSTOMIZATION_LAYOUT.partnerTab, canvas, scale), card),
      toShop: local(menuRect(CUSTOMIZATION_LAYOUT.toShopButton, canvas, scale), card),
      scrollHint: local(menuRect(CUSTOMIZATION_LAYOUT.scrollHint, canvas, scale), card),
      back: local(menuRect(BACK_AFFORDANCE, canvas, scale), card),
      /*
       * The Skins row's own box, inside the card. The spec's `skins_grid` is the row's container,
       * so the four cards are positioned **inside it** rather than all four being re-origined
       * against the card: the row is one thing that sits on the card, which is what the spec
       * draws and what keeps a future row-level change (a scroll, a clip) one edit.
       */
      skinsRow: local(skinsGrid, card),
      // The four skin cards, index-wise onto the catalogue's shelf order and inside their row.
      // The spec's own rects, in its own left-to-right order — see the header on why the `Locked`
      // names are positions and not states.
      skinsCards: [
        CUSTOMIZATION_LAYOUT.skinDefault,
        CUSTOMIZATION_LAYOUT.skinPrimary,
        CUSTOMIZATION_LAYOUT.skinPastelLocked,
        CUSTOMIZATION_LAYOUT.skinTropicalLocked,
      ].map(pct => local(menuRect(pct, canvas, scale), skinsGrid)),
      // The three partner cards: the spec's two, plus the invented third on the same 12.5 %
      // pitch — see `PARTNER_THIRD_CARD`. Re-origined against the card, not `partnerGrid`: the
      // third card deliberately extends past that grid's declared box, so making it the parent
      // would put the row's own bounds in the way of a placement the header calls a deviation.
      partnerCards: [
        CUSTOMIZATION_LAYOUT.partnerOne,
        CUSTOMIZATION_LAYOUT.partnerTwoLocked,
        PARTNER_THIRD_CARD,
      ].map(pct => local(menuRect(pct, canvas, scale), card)),
      /** The Partner row's stage top: the tabs' jump target and the extra scroll travel. */
      partnerTop: partnerGrid.top,
    } as const;
  }, [canvas, scale]);

  /*
   * The content is the wireframe's composition plus enough below it for the Partner row's top edge
   * to reach the viewport's top — see the header. This is the screen's one departure from "content
   * height = one canvas", and it is what makes the hint and the two tab jumps do something.
   */
  const contentHeight = metrics.stageHeight + boxes.partnerTop;

  /**
   * Follow the scroll into the active tab, and only when the section actually changed.
   *
   * A listener that called `setSection` every frame would re-render both tabs and every card at
   * 60 Hz while a thumb is down — the stutter `home.tsx` names. The functional update returns the
   * previous value when the derived section is unchanged, so React bails out.
   */
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next: Section = event.nativeEvent.contentOffset.y > boxes.partnerTop / 2 ? 'partner' : 'skins';
    setSection(previous => (previous === next ? previous : next));
  }

  function jumpTo(target: Section) {
    scrollRef.current?.scrollTo({ y: target === 'partner' ? boxes.partnerTop : 0, animated: true });
  }

  const dismissToast = useCallback(() => setToast(null), []);

  /**
   * Equip one item, and say what happened if there is anything to say.
   *
   * `equipItem` is the store's one write path and the economy's one decision: an unowned card is
   * refused there with `not-owned`, whose line (`equipMessage`) points the player at the Shop.
   * The haptic is for the success only — a refusal has words instead — and is gated on the
   * snapshot's own `settings.haptics`, read at press time rather than captured at mount, so
   * flipping the setting and coming back is honoured without a re-read elsewhere.
   *
   * The tap is logged with the **economy's own refusal**, not this screen's words: an accepted
   * equip carries no `refusal` field and `not-owned`/`unknown-item` are `EquipRefusal`'s two
   * members, so `KIT_TASKS`' third task (buy, then equip) can read "an accepted equip" as
   * `event.refusal === undefined`. `satisfies RefusalKind` fails `typecheck` if the economy
   * renames a refusal.
   */
  const equip = useCallback((kind: CosmeticKind, id: ItemId) => {
    const result = equipItem(kind, id);
    noteControl(
      KIT_CONTROLS.equip,
      titleFor(id),
      result.ok ? undefined : (result.reason satisfies RefusalKind),
    );
    setToast(equipMessage(result));
    if (!result.ok) return;

    if (snapshot().settings.haptics) {
      // Through the one module, the same one gameplay uses — phase 9, milestone 6. `flickTick` is
      // `selectionAsync()` by construction, so the feeling is unchanged; the failure handling
      // (rejection *and* a synchronous throw, one warn) moved into `haptics.ts` with it.
      fireHaptic('flickTick');
    }
  }, []);

  return (
    <View style={styles.root}>
      {/* The cards wash, as on Home and the Shop: the menu-card art family, never eating a press. */}
      <Image source={WASHES.cards} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <ScrollView
        ref={scrollRef}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ height: contentHeight, width: metrics.stageWidth }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="customization-scroll">
        <MenuCard
          rect={boxes.card}
          cornerRadius={radii.card * scale}
          texture="grain"
          testID="customization-card">
          <SectionTab
            rect={boxes.skinsTab}
            label="Skins"
            active={section === 'skins'}
            onPress={() => jumpTo('skins')}
            testID="customization-tab-skins"
          />

          {/*
            * `to Shop`: the wireframe's `to_shop_button`, pushed rather than replaced so the back
            * gesture — and the Shop's own close — return here. Milestone 8's route; this file only
            * navigates to it.
            */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="to Shop"
            onPress={() => router.push('/shop')}
            testID="customization-toShop"
            style={({ pressed }) => [
              styles.toShop,
              {
                left: boxes.toShop.left,
                top: boxes.toShop.top,
                width: boxes.toShop.width,
                height: boxes.toShop.height,
                borderRadius: boxes.toShop.height / 2,
              },
              pressed ? styles.pressed : null,
            ]}>
            <Text
              numberOfLines={1}
              style={[styles.toShopLabel, { fontSize: Math.max(8, boxes.toShop.height * 0.46) }]}>
              to Shop
            </Text>
          </Pressable>

          {/*
            * The Skins row: the spec's `skins_grid` container, holding the four cards at their own
            * rects. The row is placed on the card and the cards inside it, so a card's `left`/`top`
            * come from `local(..., skinsGrid)` — the double-offset trap applies one level down
            * here, not at the card.
            */}
          <View
            pointerEvents="box-none"
            testID="customization-skins-row"
            style={{
              position: 'absolute',
              left: boxes.skinsRow.left,
              top: boxes.skinsRow.top,
              width: boxes.skinsRow.width,
              height: boxes.skinsRow.height,
            }}>
            {CUSTOMIZATION_SKIN_ORDER.map((id, index) => (
              <SkinCard
                key={id}
                box={boxes.skinsCards[index]}
                id={id}
                profile={app.profile}
                image={atlasImage}
                scale={scale}
                onEquip={equip}
              />
            ))}
          </View>

          <ScrollHint box={boxes.scrollHint} onPress={() => jumpTo('partner')} />

          <SectionTab
            rect={boxes.partnerTab}
            label="Partner"
            active={section === 'partner'}
            onPress={() => jumpTo('partner')}
            testID="customization-tab-partner"
          />

          {CUSTOMIZATION_PARTNER_ORDER.map((id, index) => (
            <PartnerCard
              key={id}
              box={boxes.partnerCards[index]}
              id={id}
              profile={app.profile}
              clock={clock}
              frozenClock={frozenClock}
              scale={scale}
              onEquip={equip}
            />
          ))}

          {/*
            * The way back to Home, which the spec's `flows` require and its sketch does not draw.
            *
            * The glyph is a **house**, and it now goes to the house: `replace('/home')`, always.
            * It used to try `back()` first, which made the one control on the screen that draws a
            * home symbol behave like a browser back button — from `/shop` it went to `/shop`, from
            * a deep-linked `/customization` it went to Home only by fallback. The report was
            * exactly that mismatch, and a house that means "wherever you came from" is a lie the
            * icon cannot tell. `replace` rather than `push` for `app/select.tsx`'s recorded reason:
            * Home is a destination, not a step, and pushing it would stack a second `/home` under
            * a later back gesture.
            */}
          <IconButton
            glyph="house"
            rect={boxes.back}
            onPress={() => router.replace('/home')}
            accessibilityLabel="Back to the Home menu"
            testID="customization-back"
          />
        </MenuCard>
      </ScrollView>

      {/* Bottom-centre inside the stage, so it sits above the letterbox rather than over it. */}
      <Toast message={toast} onDismiss={dismissToast} scale={scale} testID="customization-toast" />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard`, `SectionTab` and `IconButton` are all `position: 'absolute'`, and React Native
 * measures an absolute child from its parent's own box — so a tab placed with its *stage*
 * `left`/`top` inside the card lands double-offset. `IconButton.tsx` records the trap for its
 * circle and `shop.tsx` for its tabs. The size is unchanged; only the origin moves.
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
 * The square preview inside an item card, in card-local coordinates.
 *
 * The card's sheets are `9.5 × 22` and `10.5 × 17` percent, so the preview is a square inset by a
 * tenth of the width, with the caption lines under it. The same drawing choice `shop.tsx` made for
 * the same reason: the spec gives the card a box and a preview doodle, and no preview rect.
 */
function previewBox(card: StageBox): StageBox {
  const inset = card.width * 0.1;
  const room = card.width - inset * 2;
  const side = Math.min(room, card.height * 0.55);

  return { left: inset + (room - side) / 2, top: inset, width: side, height: side };
}

/* -------------------------------------------------------------------------- */
/* One skin card                                                              */
/* -------------------------------------------------------------------------- */

/**
 * One of the four skin cards: the real atlas preview, the name, and — for an unowned skin — the
 * `(Not Owned)` caption, the hatch and the slash.
 *
 * **Owned or not, it is a `Pressable` that calls the same `onEquip`.** An unowned card is refused
 * by `economy.ts` with `not-owned`, whose line points the player at the Shop; that refusal is the
 * annotation's "greyed out" answered with words instead of with silence. The wireframe's
 * `A_TAP_SELECT` ("Tap to show selection") is the owned card's behaviour: the equipped skin carries
 * a lit edge and `accessibilityState.selected`.
 */
function SkinCard({
  box,
  id,
  profile,
  image,
  scale,
  onEquip,
}: {
  box: StageBox;
  id: CosmeticSkinId;
  profile: ProfileState;
  image: ReturnType<typeof useNoteSkinImage>;
  scale: number;
  onEquip: (kind: CosmeticKind, id: ItemId) => void;
}) {
  const item = CATALOGUE[id];
  // Whether this skin is owned is a fact about the store, not about the table's key name — see
  // the header on `skinPastelLocked` being a position rather than a first-launch state.
  const owned = owns(profile, 'skin', id);
  const selected = profile.equipped.skin === id;
  const preview = previewBox(box);

  /*
   * The atlas frame, read **by the cosmetic id directly** and deliberately not through
   * `atlasSkinFor`: `state/cosmetics.ts#ATLAS_SKIN_BY_COSMETIC` still maps `pastel` and `tropical`
   * to `null` (milestone 3 widened the atlas but did not flip that mapping), so reading through it
   * would give two of these four cards no preview at all — a purchase with no payoff, which the
   * phase plan's risk 1 forbids. `shop.tsx:65-76` states the precedent and both id tuples are the
   * same four ids today, so this needs no cast.
   */
  const frame = frameFor(id, 'tap');

  const nameFont = Math.max(8, ITEM_FONT_PX * scale);
  const captionFont = Math.max(7, CAPTION_FONT_PX * scale);
  const nameTop = preview.top + preview.height + box.height * 0.04;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={owned ? `${titleFor(id)}${selected ? ', equipped' : ''}` : `${titleFor(id)}, not owned`}
      onPress={() => onEquip('skin', id)}
      testID={`customization-skin-${id}`}
      style={({ pressed }) => [
        styles.itemCard,
        {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          borderColor: selected ? neon.edge : neon.edgeDim,
          borderWidth: selected ? 2.5 : 1,
        },
        owned ? null : styles.itemCardLocked,
        pressed ? styles.pressed : null,
      ]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <SkinPreview image={image} frame={frame} box={preview} />
        {owned ? null : <LockedOverlay box={preview} />}
        {selected ? <SelectionRing box={box} /> : null}
      </Canvas>

      <Text
        numberOfLines={1}
        style={[styles.itemName, { top: nameTop, fontSize: nameFont, left: box.width * 0.08, right: box.width * 0.08 }]}>
        {titleFor(id)}
      </Text>
      {owned ? null : (
        <Text
          numberOfLines={1}
          style={[
            styles.itemCaption,
            { top: nameTop + nameFont * 1.3, fontSize: captionFont, left: box.width * 0.08, right: box.width * 0.08 },
          ]}>
          (Not Owned)
        </Text>
      )}
    </Pressable>
  );
}

/**
 * One frame out of the atlas sheet, scaled uniformly into `box` and centred.
 *
 * The installed Skia has no crop on the drawing path, so the frame is drawn by clipping to its box
 * and filling that box with the whole sheet offset so the frame's source offset lands on the clip.
 * This is `NoteSprite.tsx`'s private `FrameImage` re-derived in card pixel space. It is the third
 * local copy of the technique (`NoteSprite.FrameImage`, `shop.tsx#SkinPreview` and this one;
 * `shop-item.tsx` is a fourth), which the header records rather than fixes.
 */
function SkinPreview({ image, frame, box }: { image: ReturnType<typeof useNoteSkinImage>; frame: AtlasFrame; box: StageBox }) {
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
 * The unowned treatment: a diagonal hatch and one slash across the preview.
 *
 * `10_customization_menu.json`'s `render_style` is "locked/unowned items are hatched and crossed
 * out", and `A_GREYED` points at exactly these two cards. The drawing is `shop.tsx#SoldOutOverlay`'s
 * — the same angles, the same dim edge, the same one heavier stroke in the opposite direction — a
 * local copy for the reason the header gives.
 */
function LockedOverlay({ box }: { box: StageBox }) {
  const step = box.width / 5;
  const hatch: string[] = [];

  for (let offset = -box.height; offset < box.width; offset += step) {
    hatch.push(`M ${box.left + offset} ${box.top + box.height} L ${box.left + offset + box.height} ${box.top}`);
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
 * The selection ring, drawn inside the card's own box.
 *
 * The wireframe's `selection_visual` is "not explicitly drawn beyond the Default card; per
 * annotation, tapping an item should show which item is selected" — so this is the annotation's
 * requirement, drawn as a neon rule just inside the card's edge plus the card's lit border (set in
 * `SkinCard`'s style). Both are drawn rather than one: a border alone is easy to miss against the
 * card's own edge on a dim screen.
 */
function SelectionRing({ box }: { box: StageBox }) {
  const inset = Math.max(2, box.width * 0.05);
  return (
    <Path
      path={roundedRingPath(box.width - inset * 2, box.height - inset * 2, Math.min(box.width, box.height) * 0.08)}
      transform={[{ translateX: inset }, { translateY: inset }]}
      style="stroke"
      strokeWidth={2}
      strokeJoin="round"
      color={neon.edge}
    />
  );
}

/** A rounded rectangle outline, for the selection ring. */
function roundedRingPath(width: number, height: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return [
    `M ${r} 0`,
    `L ${width - r} 0`,
    `Q ${width} 0 ${width} ${r}`,
    `L ${width} ${height - r}`,
    `Q ${width} ${height} ${width - r} ${height}`,
    `L ${r} ${height}`,
    `Q 0 ${height} 0 ${height - r}`,
    `L 0 ${r}`,
    `Q 0 0 ${r} 0`,
    'Z',
  ].join(' ');
}

/* -------------------------------------------------------------------------- */
/* One partner card                                                           */
/* -------------------------------------------------------------------------- */

/**
 * One of the three partner cards: the creature, its name, and the `(Not Owned)` caption.
 *
 * The wireframe draws no partner labels (`label: null` twice, "No partner names are written in
 * this sketch"), but the catalogue has titles and a screen whose three cards are three wordless
 * creatures cannot say which is equipped. So the title is drawn from `titleFor(id)` — the
 * catalogue's own copy, not a literal here — and the deviation is recorded with the third card's.
 *
 * A **SOLD** card is drawn `muted` on a **frozen clock**, exactly as `shop.tsx` draws its own: a
 * hatched card that also breathes pulls the eye toward something that cannot be pressed.
 * `PartnerTwo.tsx` hands that choice to the screen. No partner is SOLD any more (Vesper is a shelf
 * item — see `state/cosmetics.ts`), so every partner card currently idles in colour; the branch is
 * kept because it is generic, and because it is the treatment the sketch draws. Every card stays
 * pressable either way, so a refusal reaches a player as words rather than as a dead card.
 */
function PartnerCard({
  box,
  id,
  profile,
  clock,
  frozenClock,
  scale,
  onEquip,
}: {
  box: StageBox;
  id: CosmeticPartnerId;
  profile: ProfileState;
  clock: SharedValue<number>;
  frozenClock: SharedValue<number>;
  scale: number;
  onEquip: (kind: CosmeticKind, id: ItemId) => void;
}) {
  const item = CATALOGUE[id];
  const Character = CHARACTERS[id];
  const owned = owns(profile, 'partner', id);
  const selected = profile.equipped.partner === id;
  const preview = previewBox(box);
  const nameFont = Math.max(8, ITEM_FONT_PX * scale);
  const captionFont = Math.max(7, CAPTION_FONT_PX * scale);
  const nameTop = preview.top + preview.height + box.height * 0.04;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={owned ? `${titleFor(id)}${selected ? ', equipped' : ''}` : `${titleFor(id)}, not owned`}
      onPress={() => onEquip('partner', id)}
      testID={`customization-partner-${id}`}
      style={({ pressed }) => [
        styles.itemCard,
        {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          borderColor: selected ? neon.edge : neon.edgeDim,
          borderWidth: selected ? 2.5 : 1,
        },
        owned ? null : styles.itemCardLocked,
        pressed ? styles.pressed : null,
      ]}>
      {/*
        * A Skia canvas has no accessibility surface, so the creature itself is hidden and the
        * pressable above carries the name. Both platform flags are set: either alone leaves one
        * platform announcing a decorative creature — `Mascot.tsx`'s header hands this obligation
        * to the screen.
        */}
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
        {owned ? null : <LockedOverlay box={preview} />}
        {selected ? <SelectionRing box={box} /> : null}
      </Canvas>

      <Text
        numberOfLines={1}
        style={[styles.itemName, { top: nameTop, fontSize: nameFont, left: box.width * 0.08, right: box.width * 0.08 }]}>
        {titleFor(id)}
      </Text>
      {owned ? null : (
        <Text
          numberOfLines={1}
          style={[
            styles.itemCaption,
            { top: nameTop + nameFont * 1.3, fontSize: captionFont, left: box.width * 0.08, right: box.width * 0.08 },
          ]}>
          (Not Owned)
        </Text>
      )}
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* The scroll hint                                                            */
/* -------------------------------------------------------------------------- */

/**
 * `scroll_hint`: a down arrow with the spec's own label, "Scroll".
 *
 * The spec types it `gesture_hint`, and it is drawn beside the Skins grid pointing at the Partner
 * section below. Unlike the Shop's hint — which has no `interaction` and is therefore inert — this
 * one is **pressable**, because a ScrollView that has real travel (see the header) can be jumped,
 * and a hint the player will tap that does nothing is the dead affordance `§3.1` forbids. The
 * arrow is drawn locally as a Skia path because `GLYPH_NAMES` has no down-chevron, and adding one
 * would mean editing milestone 1's kit for this screen.
 */
function ScrollHint({ box, onPress }: { box: StageBox; onPress: () => void }) {
  const arrow = Math.min(box.width * 0.62, box.height * 0.42);
  const arrowScale = arrow / 24;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Scroll to the Partner section"
      onPress={onPress}
      testID="customization-scrollHint"
      style={({ pressed }) => [
        styles.hint,
        { left: box.left, top: box.top, width: box.width, height: box.height },
        pressed ? styles.pressed : null,
      ]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group
          transform={[
            { translateX: (box.width - arrow) / 2 },
            { translateY: box.height * 0.04 },
            { scale: arrowScale },
          ]}>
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
        style={[styles.hintLabel, { top: box.height * 0.56, fontSize: Math.max(8, box.height * 0.14) }]}>
        Scroll
      </Text>
    </Pressable>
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
  toShop: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: neon.edge,
    backgroundColor: neon.glow,
    paddingHorizontal: 6,
  },
  toShopLabel: {
    color: colors.textPrimary,
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  itemCard: {
    position: 'absolute',
    borderRadius: 10,
    backgroundColor: 'rgba(21, 21, 31, 0.55)',
    overflow: 'hidden',
  },
  itemCardLocked: {
    borderColor: 'rgba(242, 242, 247, 0.10)',
    backgroundColor: 'rgba(21, 21, 31, 0.38)',
  },
  itemName: {
    position: 'absolute',
    color: colors.textPrimary,
    fontFamily: fonts.mono,
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  itemCaption: {
    position: 'absolute',
    color: colors.textSecondary,
    letterSpacing: 0.2,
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
