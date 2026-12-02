/**
 * `/results` — the results card. Phase 7, milestone 4: `wireframes/02_results_screen.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One rounded card (`results_card` `{13, 15, 56, 66}`, `corner_radius_px: 24`) on the results wash,
 * holding a title band, a left stats column of ten rows, the grade band with its stamp, a freehand
 * divider, the mascot-or-jacket slot with its speech bubble, and a block arrow to Rewards. Every
 * rect is `RESULTS_LAYOUT`'s, converted through `menuRect` — the one conversion `menuLayout.ts`
 * owns — and **no number in this file re-states a wireframe percentage**. The table is milestone 1's
 * and `menuLayout.test.ts` already audits it against the spec, so this milestone adds no rect to it.
 *
 * # Every number on the card comes from `handoff.ts`, and none is computed here
 *
 * `app/results.tsx` imports React Native, so no Node test can load it. The score's thousands
 * separators, the two-decimal accuracy, the stamp word, the stamp's raster (`STAMP_ICONS`) and the
 * five judgement rows with their zeroes are the things that can be wrong invisibly, so they live in
 * `@/game/handoff` — where `handoff.test.ts` pins them — and this file renders what that returns.
 * There is no counting arithmetic below: `resultCard`'s `rows` supply all five counts, the zeroes
 * included, and their sum equalling `noteCount` is the invariant the card exists to show.
 *
 * # Why `result()` is read unsubscribed, and why the profile is not
 *
 * `/(game)` records the card with `recordResult` immediately before it navigates here, and the
 * store keeps the **first card of the current run** — a token minted when that run began scopes the
 * slot, so beginning the next run clears it and a stale handoff is refused. The card therefore
 * cannot change under a mounted screen, and a subscription would be a subscription to nothing.
 * The profile and the settings *can* change while this screen is
 * up (milestone 6's `SaveHost` hydrates, a coin moves, the mascot row is toggled), so those are read
 * through the one `useSyncExternalStore(subscribe, snapshot, snapshot)` triple, with
 * `import * as profileStore` as `store.ts`'s header prescribes for the `snapshot` name collision.
 *
 * # The row pitch is derived, not the sketch's 40 px
 *
 * `stats_block` is `y: 24 h: 43` — 240 → 670 design px — and `grade_value` starts at `y: 58` (580)
 * with `clear_stamp` at `y: 57` (570). At the spec's `line_spacing_px: 40` the ninth and tenth rows
 * would land at 560 and 600 and sit *inside* the grade band. Ten rows in the 330 px between the
 * block's top and the grade's top is a 33 px pitch, so the pitch is computed from the two rects it
 * must clear and the row font is capped from that pitch. The block therefore cannot overflow into
 * the grade however many rows a later milestone adds. Recorded in `docs/wireframe-mapping.md`.
 *
 * # The ten rows, and the one entry that is not a row
 *
 * In the spec's order: Song, Difficulty, then the five judgements in `JUDGEMENTS` order (Perfect,
 * **Great**, Good, Bad, Miss — the sketch draws four, and phase 6's scoring was built with five),
 * then Combo, Score and Accuracy. The last two are drawn here and not in the sketch. **`GRADE` is
 * not a row of the block**: the spec both lists a `GRADE` entry in `rows[]` and gives `grade_value`
 * its own rect at `{17, 58, 18, 6}`, so the letter and the word `GRADE:` are drawn once, at
 * `gradeValue`, left-aligned inside it — `clear_stamp` overlaps that box's right edge, and a centred
 * band would clip under the stamp.
 *
 * # The stamp: a PNG for three stamps, the word `FAILED` for the fourth
 *
 * `STAMP_ICONS` maps three stamps to the pipeline's 256 × 256 badges and `failed` to `null`, because
 * a failed run's stamp *is* the word — a crossed-out `CLEAR` PNG under it would be two claims about
 * one run. The PNGs are square and the rect is 8 × 9 %, so `resizeMode="contain"` (never `cover` or
 * `stretch`, which would squash the badge). Both branches are one ternary on the map's value, so the
 * rect can never draw neither.
 *
 * The stamp settles from `STAMP_START_SCALE` to 1 over `motion.stampMs`, armed **once in an effect**,
 * as Home's divider is. A store notification re-renders this screen; a shared value assigned in the
 * render body would restart the animation whenever a coin moved.
 *
 * # The mascot-or-jacket swap is decision 9
 *
 * `A_MASCOT` says the slot shows the Mascot/Partner and, toggled off, the song's jacket. So
 * `settings.mascot` on draws `CHARACTERS[profile.equipped.partner]` in one Skia canvas at `mascot`'s
 * rect, and off draws `JACKETS[card.songId]`. The thumbs-up is passed exactly when the equipped
 * partner is the mascot: only `Mascot` implements `pose`, and the registry's `CharacterProps`
 * deliberately omits it so the other two cannot silently ignore it. No `songPalette` is passed —
 * the trim is a Home concern and this spec makes no palette claim. The canvas carries
 * `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`, the
 * obligation `Mascot.tsx`'s header hands to whichever screen composes it.
 *
 * The bubble overlaps the mascot's rect by 13 × 12 %, so it is a sibling drawn **after** the canvas;
 * if it ever needs to move it moves within its own rect, because the mascot's rect is the table's.
 *
 * # Deviations, all recorded in `docs/wireframe-mapping.md`
 *
 * The Great row, the Score and Accuracy rows, GRADE drawn once rather than twice, the derived pitch,
 * the `contain`-letterboxed stamp, the failure line in the bubble, the cover-cropped jacket, the
 * straight divider (the sketch's is freehand and curves), the local block-arrow glyph (`GLYPH_NAMES`
 * has no right arrow, and `IconButton.tsx` is not this milestone's file), and the refusal card below
 * (which has no wireframe rect at all).
 *
 * # What this file does not do
 *
 * No audio **owner**: `/results` is outside `menuBgm.ts`'s allowlist, so no menu music plays here, and
 * this file creates no player. The stamp lands audibly through phase 9's one owner —
 * `playUiSfx('stamp-hit')` from `@/audio/SfxHost`, in `Stamp`'s settle effect, so it fires once at the
 * impact and the refusal card (which mounts no `Stamp`) stays silent. No reward: `/rewards` is
 * milestone 5's screen, and the arrow is wired to it now — Home's precedent — so it lands on
 * expo-router's unmatched route until then. Both exits `replace`; there is no `push` in this file,
 * because a results card is a destination rather than a step in a stack a deep link may not have built.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Path, useClock } from '@shopify/react-native-skia';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ICONS, JACKETS, SONGS, WASHES } from '@/assets/registry';
import { playUiSfx } from '@/audio/SfxHost';
import { STAMP_ICONS, STAMP_WORDS, resultCard, type ResultCard } from '@/game/handoff';
import { result } from '@/game/sessionStore';
import type { GameplayResult, GameplayStamp } from '@/game/types';
import { Mascot } from '@/render/characters/Mascot';
import { CHARACTERS } from '@/render/characters/registry';
import type { CosmeticPartnerId } from '@/state/cosmetics';
import * as profileStore from '@/state/store';
import { MenuCard } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { RESULTS_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { colors, fonts, motion, neon, radii, type as typography } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The screen's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/** `results_title.style.font_size_px` — the spec's own title size, in design px. */
const TITLE_FONT_PX = 34;

/** `stats_block.style.font_size_px` — the row size the derived pitch caps downwards. */
const ROW_FONT_PX = 28;

/**
 * The fraction of a row's pitch the row's text may occupy.
 *
 * Below 1 so two rows can never touch: the cap is what makes the ten-row block hold at any stage
 * size, and the derived pitch (33 design px at reference, against the sketch's 40) is the other half
 * of that pair.
 */
const ROW_FONT_PITCH_FRACTION = 0.7;

/** The stamp's scale at the first frame of its settle — 30 % over its resting size. */
const STAMP_START_SCALE = 1.3;

/** The clear bubble's line, which is the spec's `mascot_speech_bubble.text`. */
const BUBBLE_CLEAR = 'Great Work!!';

/**
 * The failed run's line.
 *
 * The spec only draws the congratulation, and a card that says `Great Work!!` to a player whose
 * health bar emptied is the kind of detail that makes a demo feel unfinished. The swap is recorded
 * as a deviation rather than drawn as specified.
 */
const BUBBLE_FAILED = "Don't give up!";

/**
 * The block arrow, authored in a 24 × 24 box like `IconButton`'s glyphs.
 *
 * Local rather than added to `GLYPH_NAMES`: this milestone's file list has no `IconButton.tsx`, and
 * `GLYPH_NAMES` has no right-pointing arrow — the same trade milestone 5 makes for the mission tick.
 * Stroked, not filled: the spec's `next_arrow` is "an outlined right-pointing arrow".
 */
const BLOCK_ARROW_PATH = 'M2.5 9.5h10V4.5l9 7.5-9 7.5v-5h-10z';

/** The arrow's inset from its rect, as a fraction of the rect's shorter side. */
const ARROW_INSET_FRACTION = 0.12;

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function ResultsRoute() {
  return (
    <DesignStage shell={{ layout: RESULTS_LAYOUT, keys: SHELL_KEYS.results }}>
      {metrics => <ResultsScreen metrics={metrics} />}
    </DesignStage>
  );
}

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function ResultsScreen({ metrics }: { metrics: StageMetrics }) {
  /*
   * The profile store, read once — `store.ts`'s documented `(subscribe, snapshot, snapshot)` shape.
   * Aliased as a namespace because both stores export `snapshot`, and this screen needs
   * `sessionStore`'s `result` too.
   */
  const app = useSyncExternalStore(
    profileStore.subscribe,
    profileStore.snapshot,
    profileStore.snapshot,
  );

  /*
   * The finished run, read **unsubscribed**. `recordResult` keeps the first card, so the card cannot
   * change while this screen is mounted; a subscription here would re-render the card on every coin
   * or setting change for a value that is not in the store's notifying slice.
   */
  const card = result();

  if (card === null) return <ResultsRefusal />;

  /*
   * The title is the song's own, from the registry rather than from a second copy of the names: the
   * card carries `songId`, and the registry is where a title lives.
   */
  const view = resultCard(card, SONGS[card.songId].meta.title);

  return (
    <ResultsCard
      metrics={metrics}
      card={card}
      view={view}
      showMascot={app.settings.mascot}
      partner={app.profile.equipped.partner}
    />
  );
}

/**
 * The refusal: a named card for a `/results` that has no run behind it.
 *
 * A deep link, a reload, a quit-then-back and a hardware restart all arrive with `result() === null`,
 * and a zeroed card would be a lie that looks like a bug. Its own rect is **invented** — the spec
 * draws no refusal, and it is the same recorded deviation Song Select's is. It offers no arrow to
 * Rewards: an arrow into a reward screen from a run that never happened is exactly what the refusal
 * exists to prevent.
 */
function ResultsRefusal() {
  return (
    <View style={styles.refusalRoot} testID="results-refusal">
      <View style={styles.refusalCard}>
        <Text style={styles.refusalEyebrow}>results</Text>
        <Text style={styles.refusalTitle}>no result to show</Text>
        <Text style={styles.refusalNote}>
          A card is written when a run clears or fails, and quitting produces none. Nothing has
          finished in this app session, so there is nothing here to draw — this is not an empty
          result, it is no result.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="to Song Select"
          onPress={() => router.replace('/select')}
          style={({ pressed }) => [styles.refusalButton, pressed ? styles.pressed : null]}
          testID="results-refusal-select">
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
 * Split out of {@link ResultsScreen} so the drawing's hooks (`useMemo` for nine rects, the stamp's
 * shared value) sit in a component that only mounts once a card exists — the refusal path above then
 * has no hooks to keep in order.
 */
function ResultsCard({
  metrics,
  card,
  view,
  showMascot,
  partner,
}: {
  metrics: StageMetrics;
  card: GameplayResult;
  view: ResultCard;
  showMascot: boolean;
  partner: CosmeticPartnerId;
}) {
  const { canvas, scale } = metrics;

  /*
   * Every wireframe rect, converted once per stage size. The card's children are **re-origined**
   * against the card by `local`, because a stage `left`/`top` inside an absolutely-positioned parent
   * lands double-offset (`customization.tsx#local` and `IconButton.tsx` record the trap).
   */
  const boxes = useMemo(() => {
    const cardBox = menuRect(RESULTS_LAYOUT.resultsCard, canvas, scale);

    return {
      card: cardBox,
      title: local(menuRect(RESULTS_LAYOUT.resultsTitle, canvas, scale), cardBox),
      stats: local(menuRect(RESULTS_LAYOUT.statsBlock, canvas, scale), cardBox),
      grade: local(menuRect(RESULTS_LAYOUT.gradeValue, canvas, scale), cardBox),
      stamp: local(menuRect(RESULTS_LAYOUT.clearStamp, canvas, scale), cardBox),
      mascot: local(menuRect(RESULTS_LAYOUT.mascot, canvas, scale), cardBox),
      bubble: local(menuRect(RESULTS_LAYOUT.mascotSpeechBubble, canvas, scale), cardBox),
      arrow: local(menuRect(RESULTS_LAYOUT.nextArrow, canvas, scale), cardBox),
      divider: local(menuRect(RESULTS_LAYOUT.dividerLine, canvas, scale), cardBox),
    } as const;
  }, [canvas, scale]);

  /*
   * The ten rows, in the spec's order. `view.rows` supplies the five judgements **with their zeroes**
   * — this file adds no counting arithmetic — and the labels are `JUDGEMENT_LABELS`' own, so "Great"
   * is phase 6's word rather than a second spelling here.
   */
  const rows: readonly { label: string; value: string }[] = [
    { label: 'Song', value: view.title },
    { label: 'Difficulty', value: view.difficulty.toUpperCase() },
    ...view.rows.map(row => ({ label: row.label, value: String(row.count) })),
    { label: 'Combo', value: view.maxCombo },
    { label: 'Score', value: view.score },
    { label: 'Accuracy', value: `${view.accuracy}%` },
  ];

  /*
   * The derived pitch: from the block's own top down to whichever of the grade band and the stamp
   * starts first, divided by the rows actually being drawn. See the header on why the sketch's 40 px
   * cannot hold ten rows in this rect.
   */
  const rowsBottom = Math.min(boxes.grade.top, boxes.stamp.top);
  const rowPitch = Math.max(0, (rowsBottom - boxes.stats.top) / rows.length);
  const rowFont = Math.max(8, Math.min(ROW_FONT_PX * scale, rowPitch * ROW_FONT_PITCH_FRACTION));

  return (
    <View style={styles.root}>
      {/*
       * The results wash — the menu family's art for this card, low-opacity and transparent to
       * touches so it is a backdrop rather than a second layer of UI.
       */}
      <Image source={WASHES.results} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <MenuCard
        rect={boxes.card}
        cornerRadius={radii.card * scale}
        texture="grain"
        testID="results-card">
        {/* The divider first: it is the card's furniture, behind the two columns it separates. */}
        <View style={[styles.divider, boxStyle(boxes.divider)]} pointerEvents="none" />

        {/* The title band: `RESULTS`, in the spec's rectangular outline box. */}
        <View style={[styles.titleBand, boxStyle(boxes.title)]} pointerEvents="none">
          <Text style={[styles.title, { fontSize: scaled(TITLE_FONT_PX, scale) }]}>RESULTS</Text>
        </View>

        {/*
         * The stats column. Each row is a full-width strip at its own pitch, label left and value
         * right with the spec's dotted leader between them; the strip is `box-none` so nothing here
         * can eat the arrow's press.
         */}
        <View style={[styles.stats, boxStyle(boxes.stats)]} pointerEvents="none" testID="results-stats">
          {rows.map((row, index) => (
            <View
              key={row.label}
              style={[
                styles.statRow,
                { top: rowPitch * index, height: rowPitch },
              ]}>
              <Text numberOfLines={1} style={[styles.statLabel, { fontSize: rowFont }]}>
                {row.label}
              </Text>
              <View style={styles.statLeader} />
              <Text
                numberOfLines={1}
                style={[styles.statValue, { fontSize: rowFont }]}>
                {row.value}
              </Text>
            </View>
          ))}
        </View>

        {/*
         * The grade band, left-aligned inside its rect. `clear_stamp` overlaps the box's right edge,
         * so a centred band would run under the stamp; left-aligned, `GRADE: A` ends well clear.
         */}
        <View style={[styles.gradeBand, boxStyle(boxes.grade)]} pointerEvents="none">
          <Text style={[styles.gradeWord, { fontSize: scaled(32, scale) }]}>GRADE:</Text>
          <Text style={[styles.gradeLetter, { fontSize: boxes.grade.height * 0.62 }]}>
            {view.grade}
          </Text>
        </View>

        <Stamp box={boxes.stamp} stamp={card.stamp} />

        {/*
         * The mascot slot — decision 9. The character canvas is only mounted when the setting is on,
         * so its clock is only created when something is actually drawn; with the setting off the
         * same rect holds the song's jacket.
         */}
        {showMascot ? (
          <MascotSlot box={boxes.mascot} partner={partner} />
        ) : (
          <Image
            source={JACKETS[card.songId]}
            style={[styles.jacket, boxStyle(boxes.mascot)]}
            resizeMode="cover"
            accessible={false}
            pointerEvents="none"
            testID="results-jacket"
          />
        )}

        {/*
         * The bubble, after the canvas so it draws over the character. It overlaps the mascot's own
         * rect, so it is a sibling rather than a child: if it has to move, it moves inside its own
         * box and the mascot's rect — which is the audit table's — never does.
         */}
        <View style={[styles.bubble, boxStyle(boxes.bubble)]} pointerEvents="none">
          <Text
            style={[styles.bubbleText, { fontSize: Math.max(8, boxes.bubble.height * 0.26) }]}>
            {view.failed ? BUBBLE_FAILED : BUBBLE_CLEAR}
          </Text>
        </View>

        {/*
         * The one exit the wireframe draws. `replace`, not `push`: Rewards is the next screen of the
         * same run, and a back gesture into a finished run's card is not a step anyone wants.
         * `/rewards` is milestone 5's route; wiring it now is what makes that milestone land without
         * editing this file.
         */}
        <NextArrow box={boxes.arrow} onPress={() => router.replace('/rewards')} />
      </MenuCard>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The stamp                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `clear_stamp`: the pipeline's badge for three stamps, the word `FAILED` for the fourth.
 *
 * The settle is armed **once**, in an effect with only the shared value as a dependency, so a store
 * notification re-rendering this card cannot restart it. `withTiming` rather than a spring: an
 * overshoot on a rubber-stamp reads as a bounce, and `motion.stampMs` is short enough to read as
 * weight.
 */
function Stamp({ box, stamp }: { box: StageBox; stamp: GameplayStamp }) {
  const icon = STAMP_ICONS[stamp];
  const settle = useSharedValue(STAMP_START_SCALE);

  useEffect(() => {
    settle.value = STAMP_START_SCALE;
    settle.value = withTiming(1, { duration: motion.stampMs, easing: Easing.out(Easing.cubic) });
    /*
     * The stamp lands audibly — phase 9, milestone 5, the gap `wireframe-mapping.md` recorded as
     * "drawn but not heard".
     *
     * In this effect rather than in the render body, for the settle's own reason: a store
     * notification re-renders this card, and a call from the body would play the hit again on every
     * one. Keyed on `[settle]`, so it fires exactly once per mount.
     *
     * At the *start* of the settle, not at its end: the settle **is** the impact, and a delayed
     * callback would need a `setTimeout` with its own cleanup for no perceptual gain — `motion.stampMs`
     * is short enough that the sound and the scale already read as one event.
     *
     * The refusal card above mounts no `Stamp`, so a `/results` with no run behind it stays silent
     * without a second guard.
     */
    playUiSfx('stamp-hit');
  }, [settle]);

  const settleStyle = useAnimatedStyle(() => ({ transform: [{ scale: settle.value }] }));

  return (
    <Animated.View
      style={[styles.stamp, boxStyle(box), settleStyle]}
      pointerEvents="none"
      testID="results-stamp">
      {icon === null ? (
        // The failed run's stamp is the word: there is no crossed-out badge in the pipeline, and a
        // `CLEAR` PNG under a `FAILED` word would be two claims about one run.
        <Text style={[styles.stampWord, { fontSize: Math.max(8, box.height * 0.34) }]}>
          {STAMP_WORDS.failed}
        </Text>
      ) : (
        // `contain`, never `cover`: the badges are square and this rect is 8 × 9 %, so any other fit
        // squashes a stamp that is meant to read as pressed on.
        <Image source={ICONS[icon]} style={styles.stampImage} resizeMode="contain" accessible={false} />
      )}
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* The mascot slot                                                            */
/* -------------------------------------------------------------------------- */

/**
 * The equipped partner in `mascot`'s rect — one canvas, one clock.
 *
 * A component of its own so `useClock()` is called **only when the slot draws**: with the mascot
 * setting off this never mounts, and a clock nobody reads is a frame callback walking the JS thread
 * for a jacket image.
 *
 * The thumbs-up is passed exactly when the equipped partner is the mascot. Only `Mascot` implements
 * `pose`, and `CharacterProps` deliberately omits it, so widening the registry to pass it to every
 * partner would be two components silently ignoring a prop a caller believes it set.
 */
function MascotSlot({ box, partner }: { box: StageBox; partner: CosmeticPartnerId }) {
  const clock = useClock();

  /*
   * The equipped partner, resolved through the registry. `CHARACTERS` is
   * `Readonly<Record<CosmeticPartnerId, CharacterComponent>>`, so this cannot be `undefined` and
   * needs no fallback — that is the point of the total map.
   */
  const Equipped = CHARACTERS[partner];

  return (
    <Canvas
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Group transform={[{ translateX: box.left }, { translateY: box.top }]}>
        {partner === 'mascot' ? (
          <Mascot width={box.width} height={box.height} clock={clock} pose="thumbs-up" />
        ) : (
          <Equipped width={box.width} height={box.height} clock={clock} />
        )}
      </Group>
    </Canvas>
  );
}

/* -------------------------------------------------------------------------- */
/* The arrow                                                                  */
/* -------------------------------------------------------------------------- */

/** The right-pointing block arrow, as a pressable with a drawn glyph. */
function NextArrow({ box, onPress }: { box: StageBox; onPress: () => void }) {
  const side = Math.min(box.width, box.height);
  const inset = side * ARROW_INSET_FRACTION;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continue to the rewards screen"
      onPress={onPress}
      testID="results-next"
      style={({ pressed }) => [styles.arrow, boxStyle(box), pressed ? styles.pressed : null]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group transform={[{ translateX: inset }, { translateY: inset }, { scale: Math.max(0, side - inset * 2) / 24 }]}>
          <Path
            path={BLOCK_ARROW_PATH}
            style="stroke"
            strokeWidth={2}
            strokeJoin="round"
            color={neon.edge}
          />
        </Group>
      </Canvas>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard` is `position: 'absolute'`, and React Native measures an absolute child from its
 * parent's own box — so a child placed with its *stage* `left`/`top` inside the card lands
 * double-offset. `customization.tsx` records the same trap; the size is unchanged, only the origin
 * moves.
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
 * A design-px size on this stage, with a legibility floor.
 *
 * `customization.tsx`'s `Math.max(8, …)` rule: a 22–34 design px font at a phone's ~0.4 scale is
 * 9–14 px, and a raw multiply would take it under the readable minimum on a small stage.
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
  divider: {
    position: 'absolute',
    backgroundColor: colors.stageBorder,
  },
  titleBand: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
  },
  title: {
    ...typography.title,
    letterSpacing: 3,
    color: colors.textPrimary,
  },
  stats: {
    position: 'absolute',
  },
  statRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  statLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  /** The spec's dotted leader between a label and its value. */
  statLeader: {
    flex: 1,
    height: 0,
    marginHorizontal: 6,
    borderBottomWidth: 1,
    borderStyle: 'dotted',
    borderColor: colors.stageBorder,
  },
  statValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    color: colors.textPrimary,
  },
  gradeBand: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gradeWord: {
    ...typography.label,
    letterSpacing: 1.6,
    color: colors.textSecondary,
  },
  gradeLetter: {
    ...typography.title,
    fontFamily: fonts.mono,
    color: colors.accent,
  },
  stamp: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampImage: {
    width: '100%',
    height: '100%',
  },
  stampWord: {
    ...typography.label,
    fontFamily: fonts.mono,
    letterSpacing: 1.4,
    textAlign: 'center',
    color: neon.danger,
  },
  jacket: {
    position: 'absolute',
    borderRadius: 6,
  },
  bubble: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.card,
  },
  bubbleText: {
    ...typography.label,
    textAlign: 'center',
    color: colors.textPrimary,
  },
  arrow: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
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
