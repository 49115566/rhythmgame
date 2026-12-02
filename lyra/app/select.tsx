/**
 * `/select` — Song Select. Phase 6, milestone 7: `wireframes/04_song_select.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One splash card (`screen_card`, `{9, 12, 69, 55}`, `corner_radius_px: 24`) with a vertical
 * divider inside it; on the left a curved **DJ-disk edge** and four song rows that "fan out from
 * this curved edge" and "recede toward the left disk edge"; on the right a jacket preview, the
 * song's title and artist, four availability dots and a Begin pill; hanging **outside** the
 * card's right edge, a strip of four difficulty medallions with a `<` chevron at its left; and a
 * house glyph in the card's top-right corner. Every rect is `SELECT_LAYOUT`'s, converted through
 * `menuRect`, and no percentage is re-stated here.
 *
 * # The interaction, and the one number that is easy to get wrong
 *
 * A vertical drag on the list moves a single shared value holding the carousel's position **in
 * design px**; every row, the disk and the jacket preview read it inside worklets, so a 60 Hz
 * drag re-renders nothing. Only the *settled* row index is React state, which is what makes the
 * highlighted row's chrome and the preview's text update once per snap instead of once per frame
 * (`app/home.tsx`'s header records the same rule for the mascot's clock).
 *
 * The responder reports **screen** px and `carousel.ts` works in **design** px, so every `dy` is
 * divided by `metrics.scale` before it reaches the model. That division is the single line most
 * likely to be forgotten: forgetting it typechecks, passes the unit test, and shows up only on a
 * phone as a carousel that jumps several rows per drag.
 *
 * It is a **raw responder on a plain `View`** — not `PanResponder`, not
 * `react-native-gesture-handler` — because `VolumeSlider`'s header records that the app has no
 * `PanResponder` anywhere and `GameSurface` established the raw-responder idiom, and
 * `react-native-gesture-handler` is not a dependency of this app.
 *
 * `onMoveShouldSetResponder` claims only when the movement is more vertical than horizontal
 * **and** past a small slop. The two conditions are load-bearing: a horizontal drag has to stay
 * with the stack's edge-back gesture, and a tap has to reach the row underneath, which a
 * `onStartShouldSetResponder: () => true` would swallow (`VolumeSlider` can be blunt there
 * because nothing inside it is pressable; here all four rows are).
 *
 * # The levels come from the chart header, and availability from `chartFor`
 *
 * Both survive verbatim from the phase-3/5 screen and neither is re-derived. The medallion
 * number is a *level* (`3 / 7 / 11 / 15`), separately from the tier (`easy`…`expert`), and it is
 * `formatLevel(chart.level, chart.levelSuffix)` for that pair's own chart, so a chart whose
 * header says `13+` prints `13+`. `SONG_LEVELS` remains as the documented fallback for a pair
 * with no chart, and Begin is replaced by a named refusal when `chartFor` answers `undefined` —
 * unreachable today, since all sixteen pairs ship a chart, and kept for the same reason
 * `playable.ts` keeps its own guard: a removed chart file must not navigate into a crash.
 *
 * The four **row** numbers follow the same rule per song, which is why two of them differ from
 * the wireframe's `1, 5, 8, 10+` — see the deviations below.
 *
 * # Deviations and drawing choices, recorded for `docs/wireframe-mapping.md` (milestone 12)
 *
 * 1. **The row levels are the real ones.** The sketch's four rows carry invented numbers
 *    (`1/5/8/10+`, `3/7/9/12`, `5+/8+/13/15`, `4/7+/9/11`) and the phase-6 plan's §3.3 table is
 *    `3/7/11/15`, `2/6/10/13+`, `4/8/12/16`, `1/5/9/12+`. The built rows print each song's four
 *    real levels, so every row differs from the sketch. `A_DIFFICULTY` is cited: the annotation
 *    says the scale is 1→16+ and the drawn numbers are illustrative.
 * 2. **Arrival is row 0, not the sketch's third row.** The sketch lights row 3 with its
 *    `SONG NAME / ARTIST` placeholder. Opening on row 0 is what makes a clamped, non-looping
 *    carousel read correctly at both ends, and it keeps the screen's opening pair inside the
 *    list rather than at its middle.
 * 3. **The vertical divider has no rect.** `screen_card`'s description says "a vertical divider
 *    separates the song carousel from the preview panel" and no element carries one, so it is
 *    **derived** from the two group rects in the table — the midpoint between
 *    `leftCarouselGroup`'s right edge and `rightPreviewGroup`'s left edge — rather than typed as
 *    a new percentage.
 * 4. **The selector's chevron and medallion sizes are invented.** The spec draws a bare `<`
 *    outside the selector's left edge with no rect, and gives the medallions no diameter (unlike
 *    the availability dots, which state `22`). So the chevron gets a small rect immediately left
 *    of the selector with a generous hit slop, and the medallions are sized from the selector
 *    box's own height. The chevron is drawn with `GlyphMark`, not `IconButton`, because
 *    `IconButton` would draw a circle the wireframe does not.
 * 5. **The chevron wraps.** Pressing it with `easy` selected moves to `expert` rather than
 *    nothing: a single affordance that is inert at one end is the dead button §3.1 forbids, and
 *    the medallions themselves remain the direct path to any tier.
 * 6. **`WASHES.cards`.** Song Select has no wash of its own; `cards` is the menu family Home
 *    already draws. A fourth wash is phase-2/3 art work, not this milestone's.
 * 7. **The list's clip box is derived.** Rows must be able to slide left over the disk (the fan
 *    cap is 64 design px, from `song_list.x − dj_disk_edge.x`), so the clipping container spans
 *    from the disk's left edge to the list's right edge rather than being the list's own box.
 *    Without it a receding row would draw over the screen card's margin instead of under the
 *    disk.
 * 8. **The refusal card** replaces Begin rather than sitting beside it, exactly as the previous
 *    screen did, and stays unreachable from the shipped record.
 * 9. **The preview's text swaps on settle; its jacket cross-fades continuously.** The art has
 *    four stacked images whose weights sum to 1 (`carousel.ts#jacketOpacity`), so the fade is
 *    worklet-only; the title and artist are two short strings and re-rendering them at a
 *    half-row boundary would be a React render mid-drag for no visible gain.
 *
 * # What this file does not do
 *
 * No transition animation (milestone 12 owns `app/_layout.tsx`), no audio of its own — `/select`
 * is already in `MENU_BGM_ROUTES` and `MenuBgmHost` owns the loop, so a player created here
 * would restart the music on every visit — and no SFX (milestone 11 gates those at the settings
 * row that turns them on). No persistence and no economy: this screen reads the catalogue and
 * navigates.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { JACKETS, SONGS, WASHES } from '@/assets/registry';
import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SongId } from '@/assets/types';
import { SONG_LEVELS, formatLevel } from '@/game/handoff';
import { chartFor } from '@/game/playable';
import type { Pct } from '@/game/geometry';
import { GlyphMark, IconButton, MenuCard, PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { SELECT_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import {
  CAROUSEL_JACKET_PX,
  CAROUSEL_ROW_COUNT,
  CAROUSEL_ROW_FONT_PX,
  CAROUSEL_ROW_PITCH_PX,
  DIFFICULTY_DOT_DIAMETER_PX,
  DIFFICULTY_DOT_GAP_PX,
  clampPosition,
  diskRotationDeg,
  jacketOpacity,
  rowPositionOf,
  rowTransform,
  settleDurationMs,
  snapTo,
} from '@/ui/carousel';
import { colors, fonts, neon, radii, space, type as typography } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function SelectRoute() {
  return <DesignStage>{metrics => <SelectScreen metrics={metrics} />}</DesignStage>;
}

/* -------------------------------------------------------------------------- */
/* Rects derived from the table, not restated                                  */
/* -------------------------------------------------------------------------- */

/**
 * The list's clipping box: from the disk's left edge to the list's right edge, at the list's own
 * height. Derived so the fan has somewhere to travel — see deviation 7 in the header.
 */
const LIST_CLIP_PCT: Pct = {
  x: SELECT_LAYOUT.djDiskEdge.x,
  y: SELECT_LAYOUT.songList.y,
  w: SELECT_LAYOUT.songList.x + SELECT_LAYOUT.songList.w - SELECT_LAYOUT.djDiskEdge.x,
  h: SELECT_LAYOUT.songList.h,
};

/**
 * The divider's rect: the midpoint between `leftCarouselGroup`'s right edge and
 * `rightPreviewGroup`'s left edge, over the two groups' shared vertical span.
 *
 * Derived because the spec describes the divider and gives it no `bounds_pct` — see deviation 3.
 */
const DIVIDER_PCT: Pct = (() => {
  const leftGroupRight = SELECT_LAYOUT.leftCarouselGroup.x + SELECT_LAYOUT.leftCarouselGroup.w;
  const rightGroupLeft = SELECT_LAYOUT.rightPreviewGroup.x;
  const top = Math.min(SELECT_LAYOUT.leftCarouselGroup.y, SELECT_LAYOUT.rightPreviewGroup.y);
  const bottom = Math.max(
    SELECT_LAYOUT.leftCarouselGroup.y + SELECT_LAYOUT.leftCarouselGroup.h,
    SELECT_LAYOUT.rightPreviewGroup.y + SELECT_LAYOUT.rightPreviewGroup.h,
  );
  return { x: (leftGroupRight + rightGroupLeft) / 2, y: top, w: 0, h: bottom - top };
})();

/**
 * The chevron's rect: a small box immediately left of `difficulty_selector`'s own left edge,
 * vertically centred on it. The spec draws the glyph and gives it no rect — see deviation 4.
 */
const CHEVRON_PCT: Pct = {
  x: SELECT_LAYOUT.difficultySelector.x - 2.4,
  y: SELECT_LAYOUT.difficultySelector.y + SELECT_LAYOUT.difficultySelector.h / 2 - 1.6,
  w: 2,
  h: 3.2,
};

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the distance a touch must travel vertically, in **screen** px, before the list
 * claims the drag. Below it a tap reaches the row; above it a scroll is unambiguous.
 */
const DRAG_START_SLOP_PX = 8;

/** A release with no move for this long has no velocity — a held finger is not a fling. */
const VELOCITY_STALE_MS = 90;

/** The line weights and radii that are drawing choices rather than spec numbers, in design px. */
const DIVIDER_WIDTH_PX = 2;
const ROW_INSET_PX = 8;
const ROW_GAP_PX = 12;
const LEVEL_FONT_FRACTION = 0.62;
const ARTIST_FONT_FRACTION = 0.74;

function SelectScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;

  /** The settled song. React state, changed once per snap — never during a drag. */
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [difficulty, setDifficulty] = useState<DifficultyId>('expert');

  /**
   * The carousel's continuous position, **in design px**, and the only thing a drag writes.
   *
   * A shared value rather than state: a 60 Hz drag lifted into `useState` would re-render four
   * rows, the disk and the preview per frame. Everything that moves reads this inside a
   * worklet; the one thing that needs React state is the row index a snap lands on.
   */
  const position = useSharedValue(0);

  const songId: SongId = SONG_IDS[selectedIndex] ?? SONG_IDS[0];

  /** Every rect, converted once per render through `menuRect` — the one conversion. */
  const boxes = useMemo(
    () =>
      ({
        card: menuRect(SELECT_LAYOUT.screenCard, canvas, scale),
        homeButton: menuRect(SELECT_LAYOUT.homeButton, canvas, scale),
        disk: menuRect(SELECT_LAYOUT.djDiskEdge, canvas, scale),
        list: menuRect(SELECT_LAYOUT.songList, canvas, scale),
        listClip: menuRect(LIST_CLIP_PCT, canvas, scale),
        divider: menuRect(DIVIDER_PCT, canvas, scale),
        jacket: menuRect(SELECT_LAYOUT.previewJacket, canvas, scale),
        songName: menuRect(SELECT_LAYOUT.previewSongName, canvas, scale),
        artist: menuRect(SELECT_LAYOUT.previewArtist, canvas, scale),
        dots: menuRect(SELECT_LAYOUT.availableDifficultyDots, canvas, scale),
        begin: menuRect(SELECT_LAYOUT.beginButton, canvas, scale),
        selector: menuRect(SELECT_LAYOUT.difficultySelector, canvas, scale),
        chevron: menuRect(CHEVRON_PCT, canvas, scale),
      }) as const,
    [canvas, scale],
  );

  /**
   * The four levels of each of the four songs, from each pair's own chart header.
   *
   * Computed once for the whole list rather than once per row per render: sixteen `chartFor`
   * lookups are cheap, but the row numbers are static for the app's lifetime and re-deriving
   * them on every settle would be work with no result. Keys can be `undefined` only for an id
   * outside `SONG_IDS`, which the type forbids.
   */
  const levelsBySong = useMemo(() => {
    const table = {} as Record<SongId, Record<DifficultyId, string>>;
    for (const id of SONG_IDS) {
      const row = {} as Record<DifficultyId, string>;
      for (const tier of DIFFICULTY_IDS) {
        const chart = chartFor(id, tier);
        row[tier] = chart === undefined ? SONG_LEVELS[id][tier] : formatLevel(chart.level, chart.levelSuffix);
      }
      table[id] = row;
    }
    return table;
  }, []);

  /*
   * The row strip is **centred** in `song_list`, not pinned to its top edge.
   *
   * Four rows at the spec's `row_height_px: 96` are 384 design px inside a box that is `42 %` of
   * a 1000 px canvas — 420 px — so there are 18 px of slack above and below. Centring them means
   * the four rows sit where the wireframe draws them, and a drag moves the selection *within* the
   * strip instead of sliding the whole strip out of the box's bottom.
   */
  const stripTop = (boxes.list.height - CAROUSEL_ROW_COUNT * CAROUSEL_ROW_PITCH_PX * scale) / 2;

  const song = SONGS[songId];
  const levels = levelsBySong[songId];

  // The availability query, asked for the selected pair: `chartFor` is the same function
  // `/game` uses to decide whether a pair is playable, so Begin cannot offer a crash.
  const available = useMemo(() => chartFor(songId, difficulty) !== undefined, [songId, difficulty]);

  const difficultyIndex = DIFFICULTY_IDS.indexOf(difficulty);

  /* ---------------------------------------------------------------------- */
  /* The drag                                                               */
  /* ---------------------------------------------------------------------- */

  // Where the finger first landed, in screen px. Recorded on `onTouchStart`, which bubbles from
  // the rows without claiming the responder — so a tap still reaches a row.
  const touchOrigin = useRef({ x: 0, y: 0 });
  // The drag's own origin: the finger's `pageY` and the position at the moment it was claimed.
  const dragOrigin = useRef({ y: 0, position: 0 });
  // The last move, for the release velocity. `t` is also the staleness stamp.
  const lastMove = useRef({ y: 0, t: 0 });
  const lastVelocity = useRef(0);

  /** Settle to a row: one animation, one React state change. */
  const settleTo = useCallback(
    (index: number) => {
      const from = position.value;
      position.value = withTiming(index * CAROUSEL_ROW_PITCH_PX, {
        duration: settleDurationMs(rowPositionOf(from), index),
      });
      setSelectedIndex(index);
    },
    [position],
  );

  function handleTouchStart(event: GestureResponderEvent): void {
    const { pageX, pageY } = event.nativeEvent;
    touchOrigin.current = { x: pageX, y: pageY };
  }

  /**
   * Claim the drag only for a deliberate vertical movement.
   *
   * Two conditions, and both matter: more vertical than horizontal keeps the stack's edge-back
   * swipe with the navigator, and the slop keeps a tap on a row a tap.
   */
  function handleMoveShouldSet(event: GestureResponderEvent): boolean {
    const { pageX, pageY } = event.nativeEvent;
    const dy = pageY - touchOrigin.current.y;
    const dx = pageX - touchOrigin.current.x;
    return Math.abs(dy) > DRAG_START_SLOP_PX && Math.abs(dy) > Math.abs(dx);
  }

  function handleResponderGrant(event: GestureResponderEvent): void {
    dragOrigin.current = { y: event.nativeEvent.pageY, position: position.value };
    lastMove.current = { y: event.nativeEvent.pageY, t: Date.now() };
    lastVelocity.current = 0;
  }

  function handleResponderMove(event: GestureResponderEvent): void {
    const y = event.nativeEvent.pageY;

    // Screen px → design px, then the model's own clamp. A finger moving *up* increases the
    // position, which is why the delta is negated.
    position.value = clampPosition(
      dragOrigin.current.position - (y - dragOrigin.current.y) / scale,
      CAROUSEL_ROW_COUNT,
    );

    const now = Date.now();
    const elapsed = now - lastMove.current.t;
    if (elapsed > 0) {
      const dyDesignPx = (y - lastMove.current.y) / scale;
      lastVelocity.current = (-dyDesignPx / elapsed) * 1000;
      lastMove.current = { y, t: now };
    }
  }

  function handleResponderRelease(): void {
    // A finger that has been still for a moment is not a fling, however fast it was moving
    // before it stopped.
    const stale = Date.now() - lastMove.current.t > VELOCITY_STALE_MS;
    settleTo(snapTo(rowPositionOf(position.value), stale ? 0 : lastVelocity.current, CAROUSEL_ROW_COUNT));
  }

  /**
   * The responder was taken away — a system gesture, an incoming call's overlay, a parent's
   * claim. Settle to the nearest row rather than leaving the fan frozen mid-drag; `GameSurface`
   * pays the same debt by emitting each pointer's last known point.
   */
  function handleResponderTerminate(): void {
    settleTo(snapTo(rowPositionOf(position.value), 0, CAROUSEL_ROW_COUNT));
  }

  /** The `<` chevron: one tier, wrapping. See deviation 5 in the header. */
  function nextDifficulty(): void {
    const next = DIFFICULTY_IDS[(difficultyIndex + 1) % DIFFICULTY_IDS.length];
    if (next !== undefined) setDifficulty(next);
  }

  return (
    <View style={styles.root}>
      {/*
       * The cards wash, the menu art family Home draws, at a low opacity and transparent to
       * touches so it is a backdrop rather than a second layer of UI.
       */}
      <Image source={WASHES.cards} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <MenuCard
        rect={boxes.card}
        cornerRadius={radii.card * scale}
        texture="grain"
        testID="select-card"
      />

      {/* The divider the spec describes and gives no rect — derived from the two group rects. */}
      <View
        style={[
          styles.divider,
          {
            left: boxes.divider.left,
            top: boxes.divider.top,
            height: boxes.divider.height,
            width: Math.max(1, DIVIDER_WIDTH_PX * scale),
            backgroundColor: neon.edgeDim,
          },
        ]}
        pointerEvents="none"
      />

      {/*
       * The disk, drawn **before** the rows: a receding row is supposed to slide over its arcs,
       * and `pointerEvents="none"` keeps a decorative Skia node from eating drags near the left
       * edge. Hidden from a screen reader — the obligation `Home`'s art canvas pays for the same
       * reason, since a Skia node has no accessibility surface at all.
       */}
      <DjDisk box={boxes.disk} offset={position} scale={scale} />

      {/*
       * The list. The responder lives here; the clip box spans to the disk's left edge so the
       * fan has somewhere to travel (deviation 7).
       */}
      <View
        style={[
          styles.listClip,
          {
            left: boxes.listClip.left,
            top: boxes.listClip.top,
            width: boxes.listClip.width,
            height: boxes.listClip.height,
          },
        ]}
        onTouchStart={handleTouchStart}
        onMoveShouldSetResponder={handleMoveShouldSet}
        onResponderGrant={handleResponderGrant}
        onResponderMove={handleResponderMove}
        onResponderRelease={handleResponderRelease}
        onResponderTerminate={handleResponderTerminate}
        testID="song-list">
        {SONG_IDS.map((id, index) => (
          <SongRow
            key={id}
            index={index}
            songId={id}
            levels={levelsBySong[id]}
            selected={index === selectedIndex}
            selectedIndex={selectedIndex}
            offset={position}
            scale={scale}
            left={boxes.list.left - boxes.listClip.left}
            top={stripTop}
            width={boxes.list.width}
            onPress={() => settleTo(index)}
          />
        ))}
      </View>

      {/* The four jackets, stacked and cross-faded by the drag's position. */}
      <PreviewJacket box={boxes.jacket} offset={position} scale={scale} />

      <Text
        style={[
          styles.songName,
          {
            left: boxes.songName.left,
            top: boxes.songName.top,
            width: boxes.songName.width,
            height: boxes.songName.height,
            fontSize: CAROUSEL_ROW_FONT_PX * scale,
          },
        ]}
        numberOfLines={1}
        testID="preview-song-name">
        {song.meta.title}
      </Text>
      <Text
        style={[
          styles.artist,
          {
            left: boxes.artist.left,
            top: boxes.artist.top,
            width: boxes.artist.width,
            height: boxes.artist.height,
            fontSize: CAROUSEL_ROW_FONT_PX * ARTIST_FONT_FRACTION * scale,
          },
        ]}
        numberOfLines={1}
        testID="preview-artist">
        {song.meta.artist}
      </Text>

      {/* The four availability dots: filled when that tier has a chart. */}
      <View
        style={[
          styles.dots,
          {
            left: boxes.dots.left,
            top: boxes.dots.top,
            width: boxes.dots.width,
            height: boxes.dots.height,
            gap: DIFFICULTY_DOT_GAP_PX * scale,
          },
        ]}
        pointerEvents="none">
        {DIFFICULTY_IDS.map(tier => {
          const present = chartFor(songId, tier) !== undefined;
          return (
            <View
              key={tier}
              testID={`dot-${tier}`}
              style={{
                width: DIFFICULTY_DOT_DIAMETER_PX * scale,
                height: DIFFICULTY_DOT_DIAMETER_PX * scale,
                borderRadius: (DIFFICULTY_DOT_DIAMETER_PX * scale) / 2,
                borderWidth: Math.max(1, scale),
                borderColor: present ? neon.difficulty[tier] : neon.edgeDim,
                backgroundColor: present ? neon.difficulty[tier] : 'transparent',
              }}
            />
          );
        })}
      </View>

      {/*
       * Begin, or a named refusal. The refusal replaces the button rather than sitting beside
       * it: `PillButton`'s `primary` variant cannot even be disabled by type, so a caller that
       * would grey it out has to render nothing — which is the wireframe's own reading and the
       * `PauseCard` convention.
       */}
      {available ? (
        <PillButton
          label="Begin"
          rect={boxes.begin}
          scale={scale}
          variant="primary"
          onPress={() => router.push(`/game?song=${songId}&difficulty=${difficulty}`)}
          testID="begin"
        />
      ) : (
        <View
          style={[
            styles.missing,
            {
              left: boxes.begin.left,
              top: boxes.begin.top,
              paddingHorizontal: space.sm * scale,
              paddingVertical: space.xs * scale,
            },
          ]}
          testID="chart-missing">
          <Text style={[styles.missingTitle, { fontSize: 12 * scale }]}>chart not in this build</Text>
          <Text style={[styles.missingNote, { fontSize: 9 * scale }]}>
            {song.meta.title} · {difficulty} has no chart in this build.
          </Text>
        </View>
      )}

      {/*
       * The house glyph, in the card's top-right corner, returning to the Home menu
       * (`home_button`'s interaction, and `flows`' `song_select → home_menu`).
       *
       * `back` when there is a screen to go back to and `replace('/home')` when there is not:
       * `/pause` reaches this screen with a `replace`, and a deep-linked `/select` has an empty
       * stack, so `back` alone would be a dead button on both. Home did not exist when the
       * previous version of this file wrote `replace('/')`.
       */}
      <IconButton
        glyph="house"
        rect={boxes.homeButton}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        accessibilityLabel="Return to the Home menu"
        testID="select-home"
      />

      {/*
       * The difficulty selector — a **sibling of the card**, not a child. `difficulty_selector`
       * is at `x: 81` and the card ends at `78`, and `MenuCard` clips its children
       * (`overflow: 'hidden'`), so a selector rendered inside it would be cut at the card's edge
       * and nothing would fail.
       */}
      <DifficultySelector
        box={boxes.selector}
        levels={levels}
        selected={difficulty}
        scale={scale}
        onSelect={setDifficulty}
      />

      {/*
       * The chevron: `GlyphMark`, not `IconButton`, because the spec draws a bare `<` and a
       * circle would be chrome the wireframe does not contain. The hit slop is generous so the
       * 2 %-wide rect is not the target.
       */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next difficulty"
        onPress={nextDifficulty}
        hitSlop={14}
        style={({ pressed }) => [
          styles.chevron,
          {
            left: boxes.chevron.left,
            top: boxes.chevron.top,
            width: boxes.chevron.width,
            height: boxes.chevron.height,
          },
          pressed ? styles.pressed : null,
        ]}
        testID="difficulty-next">
        <GlyphMark glyph="chevron-left" box={{ width: boxes.chevron.width, height: boxes.chevron.height }} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* One song row                                                               */
/* -------------------------------------------------------------------------- */

/**
 * One row of the carousel.
 *
 * The transform is a function of the row's index and the shared position only, so the row never
 * needs to know which song is selected — the highlight is React state and changes once per snap,
 * the motion is a worklet and changes sixty times a second.
 *
 * `accessibilityState.selected` and the row's own label are the accessible path through this
 * screen: a drag-only carousel is unreachable by VoiceOver, and a tap on a row is exactly the
 * same operation as a snap to it.
 */
function SongRow({
  index,
  songId,
  levels,
  selected,
  selectedIndex,
  offset,
  scale,
  left,
  top,
  width,
  onPress,
}: {
  index: number;
  songId: SongId;
  levels: Record<DifficultyId, string>;
  selected: boolean;
  selectedIndex: number;
  offset: SharedValue<number>;
  scale: number;
  left: number;
  top: number;
  width: number;
  onPress: () => void;
}) {
  const meta = SONGS[songId].meta;

  // The live transform. `scale` is captured as a number, which is what keeps the worklet's
  // closure free of the component's props object.
  const live = useAnimatedStyle(() => {
    const transform = rowTransform(index, offset.value);
    return {
      transform: [
        { translateX: transform.translateX * scale },
        { translateY: transform.translateY * scale },
        { scale: transform.scale },
        { rotate: `${transform.rotateDeg}deg` },
      ],
      opacity: transform.opacity,
    };
  }, [index, offset, scale]);

  /*
   * `Animated.View` outside the `Pressable`, not a style on it. The transform is what moves on
   * every frame of a drag, and Reanimated 4 only binds an animated style to one of its own
   * components — handing the handle to a plain `Pressable` typechecks in some versions and
   * silently does nothing in others, which is the failure worth designing out. The wrapper is
   * the row's box; the `Pressable` fills it and owns the touch.
   */
  return (
    // The row's box: the spec's pitch, positioned by the worklet. The `Pressable` fills it and
    // owns the touch, so a tap anywhere on a row selects it — the accessible path, since a
    // drag-only carousel is unreachable by VoiceOver.
    <Animated.View
      style={[styles.rowSlot, { left, top, width, height: CAROUSEL_ROW_PITCH_PX * scale }, live]}
      testID={`row-${songId}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${meta.title}, ${meta.artist}${index === selectedIndex ? ', selected' : ''}`}
        accessibilityState={{ selected }}
        onPress={onPress}
        style={[
          styles.row,
          {
            paddingHorizontal: ROW_INSET_PX * scale,
            gap: ROW_GAP_PX * scale,
            borderRadius: space.sm * scale,
            borderColor: selected ? neon.edge : 'transparent',
            backgroundColor: selected ? neon.glow : 'transparent',
          },
        ]}
        testID={`song-${songId}`}>
        <Image
          source={JACKETS[songId]}
          style={{
            width: CAROUSEL_JACKET_PX * scale,
            height: CAROUSEL_JACKET_PX * scale,
            borderRadius: space.xs * scale,
            borderColor: neon.edgeDim,
            borderWidth: Math.max(1, scale),
          }}
          resizeMode="cover"
          pointerEvents="none"
        />

        <View style={styles.rowLabels}>
          <Text
            style={[styles.rowTitle, { fontSize: CAROUSEL_ROW_FONT_PX * scale }]}
            numberOfLines={1}>
            {meta.title}
          </Text>
          <Text
            style={[styles.rowArtist, { fontSize: CAROUSEL_ROW_FONT_PX * ARTIST_FONT_FRACTION * scale }]}
            numberOfLines={1}>
            {meta.artist}
          </Text>
        </View>

        {/*
         * The row's four levels, from that song's own charts. The sketch's numbers are invented
         * (deviation 1); these are `§3.3`'s real table, which is what the medallions on the right
         * print too.
         */}
        <View style={styles.rowLevels}>
          {DIFFICULTY_IDS.map(tier => (
            <Text
              key={tier}
              style={[
                styles.rowLevel,
                {
                  fontSize: CAROUSEL_ROW_FONT_PX * LEVEL_FONT_FRACTION * scale,
                  color: neon.difficulty[tier],
                },
              ]}>
              {levels[tier]}
            </Text>
          ))}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* The cross-fading preview jacket                                            */
/* -------------------------------------------------------------------------- */

/**
 * All four jackets, stacked, each faded by its own weight.
 *
 * The plan's prose describes two images cross-fading. Four stacked `Image`s are better here for
 * one concrete reason: a two-image version would have to swap `source` the moment the pair
 * changes mid-drag, which is a React re-render per crossing for no visual gain, while the
 * weights of a tent function already sum to 1 over all four (`carousel.ts#jacketOpacity`). The
 * decode cost is zero because the row thumbnails have already decoded the same four PNGs.
 */
function PreviewJacket({
  box,
  offset,
  scale,
}: {
  box: StageBox;
  offset: SharedValue<number>;
  scale: number;
}) {
  // The spec calls the box "square album-art placeholder" and gives it `{16, 21}` pct, so on the
  // 1600 × 1000 reference canvas it is 256 × 210 — a square drawn inside it, centred, keeps the
  // art square (a stretched jacket is a visible defect) and the spec's box intact.
  const side = Math.min(box.width, box.height);
  const left = box.left + (box.width - side) / 2;
  const top = box.top + (box.height - side) / 2;

  return (
    <View
      style={[
        styles.jacketStack,
        {
          left,
          top,
          width: side,
          height: side,
          borderRadius: space.xs * scale,
          borderWidth: Math.max(1, scale),
        },
      ]}
      pointerEvents="none"
      testID="preview-jacket">
      {SONG_IDS.map((id, index) => (
        <FadingJacket key={id} songId={id} index={index} offset={offset} />
      ))}
    </View>
  );
}

/** One jacket in the stack, with its opacity derived from the shared position. */
function FadingJacket({
  songId,
  index,
  offset,
}: {
  songId: SongId;
  index: number;
  offset: SharedValue<number>;
}) {
  const live = useAnimatedStyle(() => ({ opacity: jacketOpacity(index, offset.value) }), [index, offset]);

  return (
    <Animated.Image
      source={JACKETS[songId]}
      style={[StyleSheet.absoluteFill, live]}
      resizeMode="cover"
      pointerEvents="none"
    />
  );
}

/* -------------------------------------------------------------------------- */
/* The disk                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The disk's geometry, in design px **inside its own `{10, 27, 6, 26}` box** (96 × 260 on the
 * reference canvas).
 *
 * The box is tall and narrow, so most of the disk is off-canvas to the left: the arcs are
 * authored once around a centre outside the box, which is what makes a 96 px-wide strip read as
 * the edge of a record rather than as a set of stripes. The centre is a drawing choice — the spec
 * gives "concentric arcs / disk edge" and no radius — and it is recorded as one.
 */
const DISK_CENTRE = { x: -30, y: 130 } as const;

/**
 * The four arcs' radii. Each is chosen so `centre.x + radius` stays inside the box's 96 design
 * px — the *outside* of every arc is the rightmost point, and it is the part the rows slide over.
 */
const DISK_RADII = [60, 78, 96, 114] as const;
const DISK_ARC_HALF_SPAN_DEG = 62;

/** One arc, as an SVG path string, in the disk box's design px. */
function arcPath(radius: number): string {
  const toPoint = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return {
      x: DISK_CENTRE.x + radius * Math.cos(rad),
      y: DISK_CENTRE.y + radius * Math.sin(rad),
    };
  };
  const from = toPoint(-DISK_ARC_HALF_SPAN_DEG);
  const to = toPoint(DISK_ARC_HALF_SPAN_DEG);
  // SVG's arc: radius, radius, x-axis rotation, large-arc flag, sweep flag, end point. The sweep
  // runs clockwise through the box's right half.
  return `M ${from.x} ${from.y} A ${radius} ${radius} 0 0 1 ${to.x} ${to.y}`;
}

const DISK_ARCS = DISK_RADII.map(arcPath);

/** The "small stack of horizontal lines at the left edge" — the spec's other half of the drawing. */
const DISK_STAVES = [96, 130, 164].map(y => ({ y, from: 2, to: 26 }));

/**
 * The rotating disk edge.
 *
 * One `Canvas` sized to the spec's box, one derived rotation. Everything is authored in the box's
 * design px and scaled once, which is what keeps the arcs' curvature the same at every stage
 * size. `accessibilityElementsHidden` and the Android flag are the obligation the art canvas on
 * `Home` pays: a Skia node has no accessibility surface, and a decorative spinning disk announced
 * on every visit would be worse than silence.
 */
function DjDisk({
  box,
  offset,
  scale,
}: {
  box: StageBox;
  offset: SharedValue<number>;
  scale: number;
}) {
  const rotate = useDerivedValue(() => [
    { rotate: (diskRotationDeg(offset.value) * Math.PI) / 180 },
  ]);

  if (box.width <= 0 || box.height <= 0) return null;

  return (
    <View
      style={[styles.disk, { left: box.left, top: box.top, width: box.width, height: box.height }]}
      pointerEvents="none">
      <Canvas
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {/* Design px → stage px, once. */}
        <Group transform={[{ scale }]}>
          {/* The rotation's pivot: the disk's centre, which is outside the box on the left. */}
          <Group transform={[{ translateX: DISK_CENTRE.x }, { translateY: DISK_CENTRE.y }]}>
            <Group transform={rotate}>
              <Group transform={[{ translateX: -DISK_CENTRE.x }, { translateY: -DISK_CENTRE.y }]}>
                {DISK_ARCS.map(path => (
                  <Path
                    key={path}
                    path={path}
                    color={neon.edgeDim}
                    style="stroke"
                    strokeWidth={2.4}
                    strokeCap="round"
                  />
                ))}
                {DISK_STAVES.map(stave => (
                  <Path
                    key={stave.y}
                    path={`M ${stave.from} ${stave.y} L ${stave.to} ${stave.y}`}
                    color={neon.track}
                    style="stroke"
                    strokeWidth={2}
                    strokeCap="round"
                  />
                ))}
              </Group>
            </Group>
          </Group>
        </Group>
      </Canvas>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The difficulty selector                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The four medallions, each carrying its tier's real level from the chart header.
 *
 * Sized from the selector box's own height rather than from a spec diameter: `difficulty_selector`
 * gives no `diameter_px`, unlike `available_difficulty_dots` (deviation 4). The tint is
 * `neon.difficulty`, which mirrors the pipeline's own difficulty hues, so a medallion here and a
 * note colour in play cannot disagree.
 */
function DifficultySelector({
  box,
  levels,
  selected,
  scale,
  onSelect,
}: {
  box: StageBox;
  levels: Record<DifficultyId, string>;
  selected: DifficultyId;
  scale: number;
  onSelect: (tier: DifficultyId) => void;
}) {
  const diameter = box.height * 0.72;
  const gap = (box.width - DIFFICULTY_IDS.length * diameter) / (DIFFICULTY_IDS.length + 1);

  return (
    <View
      style={[
        styles.selector,
        {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          gap,
          paddingHorizontal: gap,
          borderRadius: box.height / 2,
        },
      ]}
      testID="difficulty-selector">
      {DIFFICULTY_IDS.map(tier => {
        const active = tier === selected;
        return (
          <Pressable
            key={tier}
            accessibilityRole="button"
            accessibilityLabel={`${tier}, level ${levels[tier]}`}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(tier)}
            style={({ pressed }) => [
              styles.medallion,
              {
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                borderColor: neon.difficulty[tier],
                borderWidth: active ? Math.max(2, 2.6 * scale) : Math.max(1, 1.2 * scale),
                backgroundColor: neon.difficulty[tier],
                opacity: active ? 1 : 0.55,
              },
              pressed ? styles.pressed : null,
            ]}
            testID={`difficulty-${tier}`}>
            <Text
              style={[
                styles.medallionLevel,
                {
                  fontSize: diameter * 0.44,
                  color: active ? colors.background : colors.textPrimary,
                },
              ]}
              numberOfLines={1}>
              {levels[tier]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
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
    opacity: 0.22,
  },
  divider: {
    position: 'absolute',
    opacity: 0.9,
  },
  disk: {
    position: 'absolute',
  },
  listClip: {
    position: 'absolute',
    overflow: 'hidden',
  },
  rowSlot: {
    position: 'absolute',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  rowLabels: {
    flex: 1,
    justifyContent: 'center',
  },
  rowTitle: {
    ...typography.title,
    includeFontPadding: false,
  },
  rowArtist: {
    ...typography.label,
    includeFontPadding: false,
  },
  rowLevels: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowLevel: {
    fontFamily: fonts.mono,
    includeFontPadding: false,
  },
  jacketStack: {
    position: 'absolute',
    overflow: 'hidden',
    borderColor: neon.edgeDim,
    backgroundColor: colors.surface,
  },
  songName: {
    position: 'absolute',
    ...typography.title,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  artist: {
    position: 'absolute',
    ...typography.label,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  dots: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selector: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.card,
  },
  medallion: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionLevel: {
    fontFamily: fonts.mono,
    includeFontPadding: false,
  },
  chevron: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  missing: {
    position: 'absolute',
    gap: 2,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: neon.danger,
    backgroundColor: colors.surface,
    maxWidth: 420,
  },
  missingTitle: {
    ...typography.label,
    color: neon.danger,
  },
  missingNote: {
    ...typography.label,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.72,
  },
});
