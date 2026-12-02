/**
 * `/rewards` — the rewards card. Phase 7, milestone 5: `wireframes/03_rewards_screen.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One rounded card (`rewards_card` `{12, 14, 76, 70}`, `corner_radius_px: 26`) holding a progress
 * bar with its gain label and level value, two lower panels (`coin_panel` on the left with the coin
 * icon, the credited coins, the balance and a Shop button; `missions_panel` on the right with the
 * underlined `Daily Missions` title and three checklist rows), and the two navigation shortcuts at
 * the card's foot. Every rect is `REWARDS_LAYOUT`'s, converted through `menuRect` — the one
 * conversion `menuLayout.ts` owns — and **no number in this file re-states a wireframe percentage**.
 * The table is milestone 1's, `menuLayout.test.ts` audits it against the spec, and this screen adds
 * no rect to it.
 *
 * # Every figure is `reward.ts`'s or the snapshot's; the one sum is of two paid halves
 *
 * The run's coins, the mission payouts, the XP gain and the bar's fractions are all
 * `RunReward`'s (`state/reward.ts`), computed once at the store's handoff and recorded by
 * `sessionStore` before `/results` even draws. This file never divides by `LEVEL_XP_SPAN`, never
 * imports `profile.levelProgress`, never reads a grade and never touches a mission target to derive
 * anything: `xpBarStages(reward)` supplies the bar's legs and `formatXpGain(reward)` the label, so
 * the arithmetic is the module `reward.test.ts` pins rather than a second copy here.
 *
 * The **one** addition in this file is `reward.coinsFromRun + reward.coinsFromMissions`, the single
 * "credited this run" figure the card prints. Both halves are already-paid integers; what the sum
 * states is that the coin panel reflects the mission income too, which is the wireframe's own
 * annotation `A_COINS_MISSIONS` ("also reflects coins earned from missions"). It is not a
 * re-derivation of the balance — that is `profile.coins`, printed as it stands.
 *
 * # Why the reward and the card are read unsubscribed, and the profile is not
 *
 * `/(game)` records the reward and the card together at the handoff, and the store keeps the first
 * of each — so neither can change under a mounted `/rewards`, and a subscription to them would be a
 * subscription to nothing. The profile *can* change while this screen is up (milestone 6's `SaveHost`
 * hydrates, a coin moves), so it is read through the one
 * `useSyncExternalStore(subscribe, snapshot, snapshot)` triple, with `import * as profileStore` as
 * `store.ts`'s header prescribes for the `snapshot` name collision.
 *
 * Reading the reward unsubscribed is also the source-level half of "a second visit pays nothing":
 * this file never calls `completeRun` and never writes, so leaving to Shop and coming back can only
 * re-print the same numbers.
 *
 * # Why the stages are memoized — the one invisible defect in this screen
 *
 * `xpBarStages(reward)` is wrapped in a `useMemo` keyed on the reward object, and the effect that
 * plays it depends on `[fill, stages]`. Both are load-bearing. A fresh stage array on every render
 * would re-run the effect whenever **anything else** notified the store — a coin moving, an equip, a
 * hydration — and the bar would restart from its first leg while the player watched it. Results'
 * stamp is armed the same way and for the same reason. `reward` comes from a module slot that cannot
 * change while this screen is mounted, so the memo never invalidates in practice; that is the point.
 *
 * The legs are played one `withTiming` at a time, chained on the previous one's `finished`
 * callback, because `levelProgress` clamps at 1: one timing across a level-up would freeze the bar at
 * full, and one from a small carry would draw a bar that *shrank*. `reward.ts` solved that in
 * `xpBarStages`; this file only plays what it is handed.
 *
 * # The two panels are card-space siblings, not nested origins
 *
 * `coinPanel` and `missionsPanel` are drawn as absolutely-positioned *background* views in the
 * card's own coordinate space, and so is every element the spec places inside them — `coinIcon`,
 * `coinsEarned`, `coinsOwned`, `shopButton`, `missionsTitle`, `missionRows`. Nesting the children
 * inside the panel views would make each one's origin the panel's, and a stage rect inside an
 * absolutely-positioned parent lands double-offset (`customization.tsx#local` and `IconButton.tsx`
 * record the trap). One level of `local(box, card)` is the whole conversion here, so a panel child
 * cannot land anywhere but where the table puts it.
 *
 * # The mission rows: real state, a derived pitch, and captions the spec only hints at
 *
 * Three rows from `snapshot().missions` — `missions.ts`'s own labels and counters, never a literal.
 * `mission_rows` gives no row rects (the table's `NOT_LAID_OUT.rewards` is empty because the spec's
 * `rows[]` there carries no `bounds_pct` at all), so the pitch is `missionRows.height / missions.length`
 * and the row font is capped from it — the same derivation Results records, and the only way three
 * rows with a `(1,000/1,000)` caption keep their baselines apart on a phone at `scale ≈ 0.39`.
 *
 * Each row draws its own Skia tick when `complete`, and a caption that is one of:
 *
 * - `({progress}/{target})` while incomplete — the spec's third row draws `(2/4)`, and the numbers
 *   come from `MissionState` through `formatScore`, so a four-figure target prints `(990/1,000)`
 *   rather than an unseparated run of digits;
 * - `+{rewardCoins}` when the row's id is in `reward.missionsCompleted` — the just-completed emphasis,
 *   which makes §3.5's "completion awards coins which the Rewards screen reflects" visible per row;
 * - nothing when the mission was already complete before this run, which is the spec's checked row:
 *   it draws a tick and no caption.
 *
 * The tick is a **locally authored path**, not a `GLYPH_NAMES` entry: no tick exists in the kit and
 * `IconButton.tsx` is not this milestone's file. It is the exact trade `app/results.tsx` made for its
 * block arrow, and the arrow at this card's `song_select_shortcut` is the second one made here.
 *
 * # Navigation, and why two of the three exits replace
 *
 * `shopButton` **pushes** `/shop`, so Back returns to this card — the Shop is a place the player
 * stepped into from here. `homeShortcut` and `songSelectShortcut` **replace**, because a Rewards card
 * belongs to a run that has already ended: a Back gesture from Home into the card of a run two screens
 * ago would be a stack the player cannot account for. That is three `replace`s in this file (the two
 * shortcuts and the refusal) and one `push`.
 *
 * # Deviations, all recorded in `docs/wireframe-mapping.md`
 *
 * The `(progress/target)` caption and its numbers, the just-completed row's payout caption, the tick
 * as a local path, the second local arrow, the run's real coins where the sketch prints `Coins + 10`,
 * the level value from the live profile, the derived mission-row pitch, the derived baseline rule (the
 * spec's card description mentions one and gives it no element), the flat neon bar fill where the
 * sketch draws a teal scribble, the shared `WASHES.results` art, and the refusal card, which has no
 * wireframe rect at all.
 *
 * # What this file does not do
 *
 * No audio **owner**: `/rewards` is outside `menuBgm.ts`'s allowlist, so no menu music plays here, and
 * this file creates no player. It plays its credit through phase 9's one owner instead —
 * `playUiSfx('purchase-chime')` from `@/audio/SfxHost` — when the bar's last leg lands, which is why
 * `sfx.ts`'s route gate is an exclusion list: an allowlist copied from the loop's would have kept this
 * screen silent. No payout: the award happened at the handoff, before `/results` drew, which is what
 * makes a force-quit here keep the coins.
 */

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ICONS, WASHES } from '@/assets/registry';
import { playUiSfx } from '@/audio/SfxHost';
import { formatScore } from '@/game/handoff';
import { result, reward as rewardFromSession } from '@/game/sessionStore';
import { formatLevelLabel } from '@/state/profile';
import { formatXpGain, xpBarStages, type RunReward, type XpBarStage } from '@/state/reward';
import * as profileStore from '@/state/store';
import { GlyphMark, MenuCard, PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { REWARDS_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { colors, fonts, motion, neon, radii, type as typography } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The screen's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/** `level_gain_label.style.font_size_px` and `level_value`'s — 26 design px in the spec. */
const LABEL_FONT_PX = 26;

/** `coins_earned`, `coins_owned`, `missions_title` and the shortcuts — the spec's 22. */
const BODY_FONT_PX = 22;

/** `mission_rows.style.font_size_px` — the row size the derived pitch caps downwards. */
const ROW_FONT_PX = 22;

/**
 * The fraction of a mission row's pitch its text may occupy.
 *
 * Below 1 so two rows can never touch: the cap plus the derived pitch is what holds three rows and
 * their captions apart at any stage size (Results' `ROW_FONT_PITCH_FRACTION` is the same device).
 */
const ROW_FONT_PITCH_FRACTION = 0.62;

/**
 * The bar fill's inset from the track's outline, as a fraction of the track's height.
 *
 * The spec draws the track as "a rounded rectangle outline" with the fill inside it, so the fill is
 * inset on every side rather than covering the border. Relative to the height, so it stays a
 * hairline-on-a-small-stage rather than a fraction of the width.
 */
const BAR_INSET_FRACTION = 0.22;

/** A mission checkbox's side, as fractions of the row's pitch and of the block's width. */
const CHECKBOX_PITCH_FRACTION = 0.62;
const CHECKBOX_WIDTH_FRACTION = 0.16;

/**
 * The mission tick, authored in a 24 × 24 box like `IconButton`'s glyphs and Results' arrow.
 *
 * Local rather than added to `GLYPH_NAMES`: no tick exists there, and `IconButton.tsx` is not this
 * milestone's file — the same trade `app/results.tsx` made for the block arrow.
 */
const TICK_PATH = 'M5.5 12.5l4.5 4.5L18.5 7';

/**
 * The block right arrow at `song_select_shortcut`, in the same 24 × 24 box.
 *
 * `GLYPH_NAMES` has no arrow of any direction, so this is the second locally authored glyph in phase
 * 7 and the same recorded deviation Results' `next_arrow` is.
 */
const BLOCK_ARROW_PATH = 'M2.5 9.5h10V4.5l9 7.5-9 7.5v-5h-10z';

/** The arrow's inset from its rect, as a fraction of the rect's shorter side. */
const ARROW_INSET_FRACTION = 0.12;

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function RewardsRoute() {
  return (
    <DesignStage shell={{ layout: REWARDS_LAYOUT, keys: SHELL_KEYS.rewards }}>
      {metrics => <RewardsScreen metrics={metrics} />}
    </DesignStage>
  );
}

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function RewardsScreen({ metrics }: { metrics: StageMetrics }) {
  /*
   * The profile store, read once — `store.ts`'s documented `(subscribe, snapshot, snapshot)` shape.
   * Aliased as a namespace because both stores export `snapshot`, and this screen needs
   * `sessionStore`'s slots too.
   */
  const app = useSyncExternalStore(
    profileStore.subscribe,
    profileStore.snapshot,
    profileStore.snapshot,
  );

  /*
   * The run's reward and its card, read **unsubscribed**: both are written once at the handoff and
   * the store keeps the first of each, so neither can change under this mount. The reward is read
   * rather than recomputed — a screen that called `completeRun` here would pay the run again.
   */
  const reward = rewardFromSession();
  const card = result();

  if (reward === null || card === null) return <RewardsRefusal />;

  return <RewardsCard metrics={metrics} reward={reward} app={app} />;
}

/**
 * The refusal: a named card for a `/rewards` with no paid run behind it.
 *
 * A deep link, a reload, a quit-then-back, a hardware restart and a *new run started since* all
 * arrive here with the two slots empty (`clearResult` drops the pair when the next run begins). A card
 * of zeroes would be a lie that looks like a bug — and, unlike Results, this one would be a lie about
 * the player's balance. Its own rect is **invented** (the spec draws no refusal) and recorded as the
 * same deviation Song Select's and Results' refusals are.
 *
 * The way out `replace`s to Song Select so Back cannot land on a card for a run that no longer
 * exists.
 */
function RewardsRefusal() {
  return (
    <View style={styles.refusalRoot} testID="rewards-refusal">
      <View style={styles.refusalCard}>
        <Text style={styles.refusalEyebrow}>rewards</Text>
        <Text style={styles.refusalTitle}>no reward to show</Text>
        <Text style={styles.refusalNote}>
          A reward is paid once, when a run clears or fails, and it stays here until the next run
          begins. No run has been paid in this app session — or the next one has already started —
          so there is nothing to show. This is not a zero reward, it is no reward.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="to Song Select"
          onPress={() => router.replace('/select')}
          style={({ pressed }) => [styles.refusalButton, pressed ? styles.pressed : null]}
          testID="rewards-refusal-select">
          <Text style={styles.refusalButtonLabel}>to Song Select</Text>
        </Pressable>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The card                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The wireframe's card, drawn.
 *
 * Split out of {@link RewardsScreen} so the drawing's hooks (`useMemo` for the rects and the stages,
 * the bar's shared value) sit in a component that only mounts once a reward exists — the refusal path
 * above then has no hooks to keep in order.
 */
function RewardsCard({
  metrics,
  reward,
  app,
}: {
  metrics: StageMetrics;
  reward: RunReward;
  app: profileStore.AppSnapshot;
}) {
  const { canvas, scale } = metrics;

  /*
   * Every wireframe rect, converted once per stage size. The card's children are **re-origined**
   * against the card by `local`, because a stage `left`/`top` inside an absolutely-positioned parent
   * lands double-offset. The two panels are card-space backgrounds, not parents (see the header), so
   * their contents need no second origin.
   */
  const boxes = useMemo(() => {
    const cardBox = menuRect(REWARDS_LAYOUT.rewardsCard, canvas, scale);

    return {
      card: cardBox,
      bar: local(menuRect(REWARDS_LAYOUT.levelProgressBar, canvas, scale), cardBox),
      gain: local(menuRect(REWARDS_LAYOUT.levelGainLabel, canvas, scale), cardBox),
      level: local(menuRect(REWARDS_LAYOUT.levelValue, canvas, scale), cardBox),
      coinPanel: local(menuRect(REWARDS_LAYOUT.coinPanel, canvas, scale), cardBox),
      coinIcon: local(menuRect(REWARDS_LAYOUT.coinIcon, canvas, scale), cardBox),
      coinsEarned: local(menuRect(REWARDS_LAYOUT.coinsEarned, canvas, scale), cardBox),
      coinsOwned: local(menuRect(REWARDS_LAYOUT.coinsOwned, canvas, scale), cardBox),
      shop: local(menuRect(REWARDS_LAYOUT.shopButton, canvas, scale), cardBox),
      missionsPanel: local(menuRect(REWARDS_LAYOUT.missionsPanel, canvas, scale), cardBox),
      missionsTitle: local(menuRect(REWARDS_LAYOUT.missionsTitle, canvas, scale), cardBox),
      missionRows: local(menuRect(REWARDS_LAYOUT.missionRows, canvas, scale), cardBox),
      home: local(menuRect(REWARDS_LAYOUT.homeShortcut, canvas, scale), cardBox),
      songSelect: local(menuRect(REWARDS_LAYOUT.songSelectShortcut, canvas, scale), cardBox),
    } as const;
  }, [canvas, scale]);

  /*
   * The bar's legs, memoized on the reward object. Load-bearing: a fresh array per render would make
   * the effect below re-run on any store notification and restart the fill mid-flight.
   */
  const stages = useMemo(() => xpBarStages(reward), [reward]);

  /*
   * The baseline the spec's card description mentions ("a horizontal baseline near the bottom
   * separates the card content from the two navigation shortcuts") and gives no element. Derived from
   * the shortcuts' own top edge so it cannot drift away from them; recorded as a deviation.
   */
  const baselineTop = Math.max(0, boxes.home.top - boxes.card.height * 0.025);

  return (
    <View style={styles.root}>
      {/*
       * The results wash — the menu family's art for the two post-song cards, low-opacity and
       * transparent to touches so it is a backdrop rather than a second layer of UI.
       */}
      <Image source={WASHES.results} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <MenuCard
        rect={boxes.card}
        cornerRadius={radii.rewards * scale}
        texture="grain"
        testID="rewards-card">
        {/*
         * The two panels first: they are the card's furniture, behind the content they hold. Their
         * children are siblings in card space, so the panels are `pointerEvents="none"` backdrops.
         */}
        <View style={[styles.panel, panelRadius(boxes.coinPanel, scale), boxStyle(boxes.coinPanel)]} pointerEvents="none" />
        <View
          style={[styles.panel, panelRadius(boxes.missionsPanel, scale), boxStyle(boxes.missionsPanel)]}
          pointerEvents="none"
        />

        {/* The baseline, between the panels and the two shortcuts. */}
        <View
          style={[styles.baseline, { left: boxes.card.width * 0.03, top: baselineTop, width: boxes.card.width * 0.94 }]}
          pointerEvents="none"
        />

        {/*
         * The level bar. The track is the spec's rect; the fill is a width in **px** against the
         * track's inner width, never a percentage, so the animated value is a plain number that cannot
         * be interpolated as a string.
         */}
        <XpBar box={boxes.bar} stages={stages} scale={scale} onFilled={() => playUiSfx('purchase-chime')} />

        {/* `+125`-shaped gain, right-aligned per the spec's `align: right`. */}
        <View style={[styles.labelBox, boxStyle(boxes.gain)]} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.gainLabel, { fontSize: scaled(LABEL_FONT_PX, scale) }]}
            testID="rewards-gain">
            {formatXpGain(reward)}
          </Text>
        </View>

        {/*
         * The level, from the **live** profile rather than from `reward.levelBefore`: a run that
         * crossed a level should show the level entered while the bar is still filling. Recorded as a
         * deviation (the sketch prints a static `LV 21`).
         */}
        <View style={[styles.labelBox, boxStyle(boxes.level)]} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.levelLabel, { fontSize: scaled(LABEL_FONT_PX, scale) }]}
            testID="rewards-level">
            {formatLevelLabel(app.profile)}
          </Text>
        </View>

        {/* The coin panel's contents: the app's one coin, the credited amount, the balance. */}
        <Image
          source={ICONS.coin}
          style={[styles.coinIcon, boxStyle(boxes.coinIcon)]}
          resizeMode="contain"
          accessible={false}
          pointerEvents="none"
          testID="rewards-coin-icon"
        />

        <View style={[styles.labelBox, boxStyle(boxes.coinsEarned)]} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.coinLabel, { fontSize: scaled(BODY_FONT_PX, scale) }]}
            testID="rewards-coins-earned">
            {`Coins + ${formatScore(reward.coinsFromRun + reward.coinsFromMissions)}`}
          </Text>
        </View>

        {/* The spec's `line_break`: `Owned:` above the balance, not beside it. */}
        <View style={[styles.owned, boxStyle(boxes.coinsOwned)]} pointerEvents="none">
          <Text style={[styles.coinLabel, { fontSize: scaled(BODY_FONT_PX, scale) }]}>Owned:</Text>
          <Text
            numberOfLines={1}
            style={[styles.ownedValue, { fontSize: scaled(BODY_FONT_PX, scale) }]}
            testID="rewards-coins-owned">
            {formatScore(app.profile.coins)}
          </Text>
        </View>

        {/*
         * The Shop at the coin panel's foot. A `push`, not a `replace`: the Shop is a place the player
         * stepped into from this card, so Back is this card.
         */}
        <PillButton
          variant="ghost"
          label="Shop"
          rect={boxes.shop}
          scale={scale}
          onPress={() => router.push('/shop')}
          testID="rewards-shop"
        />

        {/* `Daily Missions`, underlined as the spec's `style.underline` says. */}
        <View style={[styles.labelBox, boxStyle(boxes.missionsTitle)]} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.missionsTitle, { fontSize: scaled(BODY_FONT_PX, scale) }]}
            testID="rewards-missions-title">
            Daily Missions
          </Text>
        </View>

        <MissionRows box={boxes.missionRows} missions={app.missions} completed={reward.missionsCompleted} scale={scale} />

        {/* The two shortcuts. Both replace — a finished run's card is not a step to go back to. */}
        <HomeShortcut box={boxes.home} scale={scale} />
        <SongSelectShortcut box={boxes.songSelect} scale={scale} />
      </MenuCard>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The XP bar                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * `level_progress_bar`: the track, and a fill that walks `xpBarStages`' legs.
 *
 * One `withTiming` per stage at `motion.xpFillMs`, each chained on the previous one's `finished`
 * callback. The chain comes back to the JS thread through `runOnJS` before it re-enters itself, which
 * is `app/shop-item.tsx`'s pattern for the same reason: a completion callback runs on the UI thread
 * and the next leg's bookkeeping (including the `cancelled` flag) is JavaScript.
 *
 * The cleanup cancels the animation and sets `cancelled`, so an unmount mid-fill cannot leave a
 * callback trying to start another leg on a gone component. The effect depends on `[fill, stages]`,
 * and `stages` is the card's memo, so a store notification does not restart the fill.
 */
function XpBar({
  box,
  stages,
  scale,
  onFilled,
}: {
  box: StageBox;
  stages: readonly XpBarStage[];
  scale: number;
  /**
   * Called once the last leg has finished — phase 9, milestone 5's chime hook.
   *
   * Optional, and held in a ref below rather than added to the effect's dependencies: the card's
   * caller passes a closure, and a fresh closure per render would re-run the effect and restart the
   * fill mid-flight. The ref keeps the effect keyed on `[fill, stages]` — which is what makes a
   * store notification harmless — while letting the callback see the current prop.
   */
  onFilled?: () => void;
}) {
  const inset = Math.max(1, box.height * BAR_INSET_FRACTION);
  const innerWidth = Math.max(0, box.width - inset * 2);
  const innerHeight = Math.max(0, box.height - inset * 2);
  const fill = useSharedValue(stages[0]?.from ?? 0);

  const onFilledRef = useRef(onFilled);
  onFilledRef.current = onFilled;

  useEffect(() => {
    let cancelled = false;

    /** Play one leg, then the next, until the stages run out. */
    const play = (index: number): void => {
      if (cancelled) return;
      const stage: XpBarStage | undefined = stages[index];
      if (stage === undefined) {
        /*
         * The chain is over, so the credit has landed. This is the exact instant and the reason the
         * callback lives here rather than on a timer or a mount effect: a level-up plays two legs, so
         * a chime at mount would arrive while the bar was still filling and one at a fixed delay would
         * need a duration this screen does not own — `motion.xpFillMs × stages.length` — with its own
         * cleanup for an unmount mid-fill. Placed **after** the `cancelled` guard, so a fill that was
         * cut short by leaving the screen is silent, and before the return, so it does not depend on
         * what the caller does with the value.
         */
        onFilledRef.current?.();
        return;
      }

      fill.value = stage.from;
      fill.value = withTiming(
        stage.to,
        { duration: motion.xpFillMs, easing: Easing.out(Easing.cubic) },
        finished => {
          // Only a completed leg advances: an interrupted one (a cancelled animation) must not
          // start the next, or two legs would be running against one value.
          if (finished) runOnJS(play)(index + 1);
        },
      );
    };

    play(0);
    return () => {
      cancelled = true;
      cancelAnimation(fill);
    };
  }, [fill, stages]);

  const fillStyle = useAnimatedStyle(() => ({
    // Clamped at both ends: a rect that shrank under an in-flight animation cannot produce a
    // negative width or one wider than the track.
    width: Math.min(1, Math.max(0, fill.value)) * innerWidth,
  }));

  return (
    <View style={[styles.barTrack, boxStyle(box)]} pointerEvents="none" testID="rewards-xp-track">
      <Animated.View
        style={[
          styles.barFill,
          {
            left: inset,
            top: inset,
            height: innerHeight,
            borderRadius: innerHeight / 2,
          },
          fillStyle,
        ]}
        testID="rewards-xp-fill"
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The mission rows                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The three daily missions, from the snapshot rather than from the spec's squiggles.
 *
 * The pitch is `MissionRows`' own height divided by the number of missions actually in the snapshot,
 * and the row font is capped from that pitch, so a fourth mission (or a second line of caption) would
 * shrink the type instead of overlapping. The caption rules are in the file header.
 */
function MissionRows({
  box,
  missions,
  completed,
  scale,
}: {
  box: StageBox;
  missions: profileStore.AppSnapshot['missions'];
  completed: RunReward['missionsCompleted'];
  scale: number;
}) {
  if (missions.length === 0) return null;

  const pitch = box.height / missions.length;
  const rowFont = scaled(ROW_FONT_PX, scale);
  const cappedFont = Math.max(8, Math.min(rowFont, pitch * ROW_FONT_PITCH_FRACTION));
  const boxSide = Math.max(6, Math.min(pitch * CHECKBOX_PITCH_FRACTION, box.width * CHECKBOX_WIDTH_FRACTION));

  return (
    <View style={[styles.missionRows, boxStyle(box)]} pointerEvents="none" testID="rewards-missions">
      {missions.map((mission, index) => {
        const justCompleted = completed.includes(mission.id);
        const caption = missionCaption(mission, justCompleted);

        return (
          <View
            key={mission.id}
            style={[styles.missionRow, { top: pitch * index, height: pitch }]}
            testID={`rewards-mission-${mission.id}`}>
            <MissionCheck side={boxSide} complete={mission.complete} accent={justCompleted} />
            <Text
              numberOfLines={1}
              style={[
                styles.missionLabel,
                { fontSize: cappedFont },
                justCompleted ? styles.missionLabelFresh : null,
              ]}>
              {mission.label}
            </Text>
            {caption === null ? null : (
              <Text numberOfLines={1} style={[styles.missionCaption, { fontSize: cappedFont }]}>
                {caption}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * A mission row's caption, or `null` for "draw none".
 *
 * Three cases, in this order: a mission this run just completed shows its payout; one that was
 * already complete shows nothing (the spec's checked row has no caption); any other shows its
 * progress against its target, formatted by the app's one separator.
 */
function missionCaption(
  mission: profileStore.AppSnapshot['missions'][number],
  justCompleted: boolean,
): string | null {
  if (justCompleted) return `+${formatScore(mission.rewardCoins)}`;
  if (mission.complete) return null;
  return `(${formatScore(mission.progress)}/${formatScore(mission.target)})`;
}

/**
 * One mission's checkbox: a rounded square outline, with a Skia tick when it is complete.
 *
 * The outline is a `borderRadius` view rather than a drawn rounded rect, because a four-corner
 * `Path` would be a second drawing of something a view already draws exactly; the tick is Skia
 * because a check mark is a stroke and there is no `View` for one.
 */
function MissionCheck({ side, complete, accent }: { side: number; complete: boolean; accent: boolean }) {
  return (
    <View
      style={[
        styles.checkbox,
        {
          width: side,
          height: side,
          borderRadius: side * 0.22,
          borderWidth: Math.max(1, side * 0.09),
          borderColor: accent ? neon.edge : neon.edgeDim,
        },
      ]}>
      {complete ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group transform={[{ scale: side / 24 }]}>
            <Path
              path={TICK_PATH}
              style="stroke"
              strokeWidth={3}
              strokeCap="round"
              strokeJoin="round"
              color={neon.edge}
            />
          </Group>
        </Canvas>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The two shortcuts                                                          */
/* -------------------------------------------------------------------------- */

/** `home_shortcut`: the kit's outlined house, beside the spec's `to home menu`. */
function HomeShortcut({ box, scale }: { box: StageBox; scale: number }) {
  const icon = Math.max(8, Math.min(box.height * 0.62, box.width * 0.16));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="to home menu"
      onPress={() => router.replace('/home')}
      style={({ pressed }) => [styles.shortcut, boxStyle(box), pressed ? styles.pressed : null]}
      testID="rewards-home">
      <View style={{ width: icon, height: icon }}>
        <GlyphMark glyph="house" box={{ width: icon, height: icon }} color={colors.textSecondary} />
      </View>
      <Text numberOfLines={1} style={[styles.shortcutLabel, { fontSize: scaled(BODY_FONT_PX, scale) }]}>
        to home menu
      </Text>
    </Pressable>
  );
}

/**
 * `song_select_shortcut`: the label, then the spec's "large outlined right-pointing arrow".
 *
 * The arrow is drawn from this file's own path — `GLYPH_NAMES` has none — inside its own box, so the
 * `Pressable` keeps the wireframe rect and the drawing scales with the stage.
 */
function SongSelectShortcut({ box, scale }: { box: StageBox; scale: number }) {
  const arrow = Math.max(8, Math.min(box.height * 0.62, box.width * 0.16));
  const inset = arrow * ARROW_INSET_FRACTION;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="to Song Select"
      onPress={() => router.replace('/select')}
      style={({ pressed }) => [styles.shortcutEnd, boxStyle(box), pressed ? styles.pressed : null]}
      testID="rewards-song-select">
      <Text numberOfLines={1} style={[styles.shortcutLabel, { fontSize: scaled(BODY_FONT_PX, scale) }]}>
        to Song Select
      </Text>
      <View style={{ width: arrow, height: arrow }}>
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group transform={[{ translateX: inset }, { translateY: inset }, { scale: Math.max(0, arrow - inset * 2) / 24 }]}>
            <Path
              path={BLOCK_ARROW_PATH}
              style="stroke"
              strokeWidth={2}
              strokeJoin="round"
              color={neon.edge}
            />
          </Group>
        </Canvas>
      </View>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard` is `position: 'absolute'`, and React Native measures an absolute child from its parent's
 * own box — so a child placed with its *stage* `left`/`top` inside the card lands double-offset.
 * `customization.tsx` and `app/results.tsx` record the same trap; the size is unchanged, only the
 * origin moves.
 */
function local(box: StageBox, parent: StageBox): StageBox {
  return {
    left: box.left - parent.left,
    top: box.top - parent.top,
    width: box.width,
    height: box.height,
  };
}

/** A converted rect as a style fragment, so no call site can spread a `Pct` by accident. */
function boxStyle(box: StageBox) {
  return { left: box.left, top: box.top, width: box.width, height: box.height } as const;
}

/**
 * A panel's corner radius on this stage, clamped so a small panel is not a lozenge.
 *
 * `radii.panel` is the spec's `corner_radius_px: 14` scaled like every other radius; the clamp is the
 * `Math.max(8, …)` legibility rule applied to geometry, since a 14 design-px radius on a very small
 * stage would round a 40-px panel into a circle.
 */
function panelRadius(box: StageBox, scale: number): { borderRadius: number } {
  const radius = radii.panel * scale;
  return { borderRadius: Math.min(radius, Math.min(box.width, box.height) * 0.24) };
}

/**
 * A design-px size on this stage, with a legibility floor.
 *
 * `customization.tsx`'s `Math.max(8, …)` rule: a 22–26 design px font at a phone's ~0.4 scale is
 * 9–10 px, and a raw multiply would take it under the readable minimum on a small stage.
 */
function scaled(designPx: number, scale: number): number {
  return Math.max(8, designPx * scale);
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
  },
  wash: {
    ...StyleSheet.absoluteFill,
    opacity: 0.3,
  },
  panel: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.scrim,
  },
  baseline: {
    position: 'absolute',
    height: 1.5,
    backgroundColor: colors.stageBorder,
  },
  barTrack: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.track,
    overflow: 'hidden',
  },
  barFill: {
    position: 'absolute',
    backgroundColor: neon.edge,
  },
  labelBox: {
    position: 'absolute',
    justifyContent: 'center',
  },
  gainLabel: {
    ...typography.label,
    fontFamily: fonts.mono,
    letterSpacing: 1,
    textAlign: 'right',
    color: neon.edge,
  },
  levelLabel: {
    ...typography.label,
    fontFamily: fonts.mono,
    letterSpacing: 1.4,
    color: colors.textPrimary,
  },
  coinIcon: {
    position: 'absolute',
  },
  coinLabel: {
    ...typography.label,
    fontFamily: fonts.mono,
    letterSpacing: 0.8,
    color: colors.textPrimary,
  },
  owned: {
    position: 'absolute',
    justifyContent: 'center',
  },
  ownedValue: {
    ...typography.label,
    fontFamily: fonts.mono,
    letterSpacing: 0.8,
    color: colors.textSecondary,
  },
  missionsTitle: {
    ...typography.label,
    textDecorationLine: 'underline',
    color: colors.textPrimary,
  },
  missionRows: {
    position: 'absolute',
  },
  missionRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  missionLabel: {
    ...typography.label,
    flexShrink: 1,
    color: colors.textPrimary,
  },
  missionLabelFresh: {
    color: neon.edge,
  },
  missionCaption: {
    ...typography.label,
    fontFamily: fonts.mono,
    marginLeft: 'auto',
    color: colors.textSecondary,
  },
  checkbox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcut: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shortcutEnd: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  shortcutLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
  refusalRoot: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  refusalCard: {
    maxWidth: 560,
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.card,
  },
  refusalEyebrow: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  refusalTitle: {
    ...typography.title,
    fontSize: 22,
  },
  refusalNote: {
    ...typography.label,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  refusalButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.accent,
  },
  refusalButtonLabel: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.background,
  },
});
