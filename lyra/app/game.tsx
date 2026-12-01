/**
 * `/game` — the gameplay route, and after milestone 6 the playable loop.
 *
 * Phase 3, milestone 5 drew the picture; milestone 6 makes it a game. The route now owns a
 * `GameplayState` (`session.ts`), feeds it from three places and draws what it says:
 *
 * 1. **The audio clock** drives it: one `requestAnimationFrame` tick calls `advanceTo` with
 *    `readSongTimeMs()`, which is where every consequence of time — a hold's tail, a note's
 *    expiry, the countdown ending, the run clearing — is applied by the reducer.
 * 2. **`GameSurface`** turns touches into `PointerSample`s, which go through `input`. The
 *    surface holds no game logic; the reducer judges.
 * 3. **The HUD and the two cards** render the resulting status: the countdown over the
 *    pre-roll, SONG CLEAR over the outro, FAILED when the bar empties.
 *
 * # The countdown is the session's, not a timer's
 *
 * `start()` is given `countdownEndMs = song.countdownWindow.endMs`, so the run stays in
 * `countdown` until the audio clock reaches that instant — the countdown cannot drift from
 * the music because it is a function of song time. The *display* is
 * `countdown.ts#countdownLabelFor`, which shows `3 · 2 · 1 · SONG` over the window's last
 * 1500 ms and nothing over the intro before it. The audio is already playing throughout, so
 * the player hears the intro rather than silence (the milestone's own requirement).
 *
 * # The clock does not start until there is something to start
 *
 * The tick skips while `clockState.anchor === null`. An unanchored clock answers 0, and
 * calling `advanceTo(state, 0)` on the frame after a seek is not wrong so much as
 * meaningless — it would let `Date.now()` stamp a `finishedAtMs` for a song that had not
 * begun. Anchoring first means the first advance is the first honest song position.
 *
 * # The backend is a verdict, not a switch
 *
 * `RENDER_BACKEND` is `'skia'` (phase 1's device session, recorded in
 * `docs/device-testing.md`). This route imports Skia at module scope and **throws a named
 * error** if the constant is ever anything but `'skia'`, because there is no SVG gameplay
 * renderer and there is not going to be one: the probe's fallback existed to make the verdict
 * and was never a second implementation of the game. The alternative — silently drawing
 * nothing, or falling back to a component that does not exist — is how someone spends an hour
 * hunting a "rendering bug" that is a constant set to `'svg'`.
 *
 * # Route params
 *
 * `?song=<SongId>&difficulty=<DifficultyId>`, validated against the committed tuples and
 * defaulted to the one pair this build ships a chart for. An unknown value is refused by name
 * rather than silently replaced with the default: a link that asks for `bloom-theory` should
 * say so, not quietly play Neon Skyline.
 *
 * # Why there is still a start tap
 *
 * `useSongClock`'s header states the rule this screen has to respect: **iOS will not start an
 * audio session before a user gesture**, and the hook assumes its caller is mounted *by* a
 * tap. Without one the clock has no anchor, the worklet extrapolates `NaN`, and every note's
 * alpha is 0 — a playfield that draws its background, its lanes and its HUD and no notes, which
 * looks exactly like a sprite bug.
 *
 * The idle card is therefore the gesture iOS requires, not a stand-in for a menu. Milestone 7's
 * Song Select becomes the second way in; this stays as the dev entry point.
 *
 * # What this milestone deliberately does not do
 *
 * No `/pause` route and no results handoff: the HUD's pause button stays inert, and the
 * stall below pauses the reducer and offers an in-screen Resume rather than navigating into a
 * file that does not exist. Milestone 7 owns both, along with the restart/quit teardown.
 * No haptics and no tap SFX (phase 8). No diagnostics overlay (milestone 8).
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Canvas, Group } from '@shopify/react-native-skia';
import { useKeepAwake } from 'expo-keep-awake';
import type { SharedValue } from 'react-native-reanimated';

import { BACKGROUNDS } from '@/assets/registry';
import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SongId } from '@/assets/types';
import { RENDER_BACKEND } from '@/config/renderBackend';
import { DESIGN_CANVAS } from '@/design/canvas';
import { countdownLabelFor, countdownProgress, isStalled, showOutroCard } from '@/game/countdown';
import { loadPlayableSong, MissingChartError, type LoadedSong } from '@/game/playable';
import { advanceTo, input, pause, resume, start, type GameplayState } from '@/game/session';
import { NOTE_SPEED_DEFAULT, travelMsFor } from '@/game/tuning';
import type { Judgement } from '@/game/types';
import { useSongClock } from '@/game/useSongClock';
import { GameSurface } from '@/input/GameSurface';
import { Hud, type HudState } from '@/render/Hud';
import { NoteSprite, useNoteSkinImage } from '@/render/NoteSprite';
import { BACKGROUND_BRIGHTNESS_DEFAULT, Playfield } from '@/render/Playfield';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

/**
 * The pair this build has a chart for — `playable.ts` ships exactly one.
 *
 * Named here so the default is a documented choice rather than an unexplained literal, and so
 * milestone 7's Song Select has one place to compare against when it decides what to do with
 * the fifteen pairs that throw `MissingChartError`.
 */
const DEFAULT_SONG_ID: SongId = 'neon-skyline';
const DEFAULT_DIFFICULTY: DifficultyId = 'expert';

/**
 * The backend guard, as a module-level check *and* a component-level throw.
 *
 * The module form fails at import — before any render, with the route's own name in the
 * message — which is the earliest possible moment. The component form is not redundant: it is
 * what makes the refusal a red box carrying this message, because a throw at import time can be
 * swallowed by a bundler's error boundary with a stack that says nothing about gameplay.
 */
function assertSkiaBackend(): void {
  if (RENDER_BACKEND !== 'skia') {
    throw new Error(
      `[game] RENDER_BACKEND is ${JSON.stringify(RENDER_BACKEND)}, but /game only renders Skia. ` +
        'There is no SVG gameplay renderer: the react-native-svg variant in src/spike/RenderProbe.tsx ' +
        'was the phase-1 probe that made the verdict and was never a second implementation of the ' +
        'game. Either flip src/config/renderBackend.ts back to "skia" (the committed verdict) or ' +
        'write the renderer this route is asking for.',
    );
  }
}

assertSkiaBackend();

/** A route param, validated against a committed tuple — or `undefined` if it is not one. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  if (typeof value !== 'string') return undefined;
  return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/**
 * What the route resolved to: a song to draw, or the reason it cannot.
 *
 * A discriminated union rather than a thrown error out of the component, because
 * `loadPlayableSong` throws `MissingChartError` for fifteen of this build's sixteen pairs and
 * that is the *normal* state of the phase, not an exceptional one. Milestone 7's Song Select
 * draws all sixteen buttons, so this is the shape that turns a refusal into "not in this build"
 * rather than a red box.
 */
type Resolved =
  | { kind: 'ready'; tune: LoadedSong }
  | { kind: 'missing'; message: string }
  | { kind: 'unknown-param'; message: string };

export default function GameRoute() {
  const params = useLocalSearchParams<{ song?: string; difficulty?: string }>();

  const resolved = useMemo<Resolved>(() => {
    // A present-but-unknown param is refused by name. An absent one takes the default, which
    // is what makes `/game` reachable by hand while there is no Song Select to come from.
    const songParam = params.song;
    const difficultyParam = params.difficulty;

    if (songParam !== undefined && oneOf(songParam, SONG_IDS) === undefined) {
      return {
        kind: 'unknown-param',
        message: `/game?song=${songParam} is not a song in this build. Known: ${SONG_IDS.join(', ')}.`,
      };
    }
    if (difficultyParam !== undefined && oneOf(difficultyParam, DIFFICULTY_IDS) === undefined) {
      return {
        kind: 'unknown-param',
        message:
          `/game?difficulty=${difficultyParam} is not a difficulty. ` +
          `Known: ${DIFFICULTY_IDS.join(', ')}.`,
      };
    }

    const songId = oneOf(songParam, SONG_IDS) ?? DEFAULT_SONG_ID;
    const difficulty = oneOf(difficultyParam, DIFFICULTY_IDS) ?? DEFAULT_DIFFICULTY;

    try {
      // The note speed is the settings default (phase 5 owns the slider); `tuning.ts` owns the
      // formula, so `travelMs` has exactly one spelling in the app.
      return { kind: 'ready', tune: loadPlayableSong(songId, difficulty, travelMsFor(NOTE_SPEED_DEFAULT)) };
    } catch (error) {
      if (error instanceof MissingChartError) return { kind: 'missing', message: error.message };
      throw error;
    }
  }, [params.song, params.difficulty]);

  return (
    <DesignStage>{metrics => <GameStage metrics={metrics} resolved={resolved} />}</DesignStage>
  );
}

function GameStage({ metrics, resolved }: { metrics: StageMetrics; resolved: Resolved }) {
  if (resolved.kind !== 'ready') {
    return <Refusal title={resolved.kind === 'missing' ? 'not in this build' : 'unknown route'} message={resolved.message} />;
  }

  return <Playable song={resolved.tune} metrics={metrics} />;
}

/* -------------------------------------------------------------------------- */
/* The run                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how often the stall watchdog re-renders so the clock's snapshot refreshes,
 * in ms.
 *
 * `clockState` is a render-time snapshot (`useSongClock` says so), and a stalled status stream
 * produces no re-render of its own — so without a heartbeat the age of a stalled anchor would
 * be frozen at whatever it was on the last render and `isStalled` could never fire. 250 ms is
 * four checks a second: fine-grained enough that a 1 s stall is caught within a quarter second
 * of crossing the threshold, cheap enough to be invisible.
 */
const STALL_WATCHDOG_MS = 250;

/**
 * The route's interactive shell: the priming tap, and then the session.
 *
 * The tap is the whole reason this component exists as a state machine rather than a direct
 * render of `GameSession` — see the file header. `generation` remounts the session on restart,
 * which releases the player and starts a clean clock; a second `play()` on an existing player
 * would leave the clock's anchor and the audio's position disagreeing.
 */
function Playable({ song, metrics }: { song: LoadedSong; metrics: StageMetrics }) {
  const [armed, setArmed] = useState(false);
  const [generation, setGeneration] = useState(0);

  const prime = useCallback(() => {
    setArmed(true);
    setGeneration(previous => previous + 1);
  }, []);

  const restart = useCallback(() => {
    setGeneration(previous => previous + 1);
  }, []);

  const stop = useCallback(() => setArmed(false), []);

  if (!armed) {
    return <Priming song={song} metrics={metrics} onPrime={prime} />;
  }

  return (
    <GameSession
      key={`${song.songId}/${song.difficulty}/${generation}`}
      song={song}
      metrics={metrics}
      onRestart={restart}
      onStop={stop}
    />
  );
}

/**
 * The clock-bearing child, and the session.
 *
 * Mounting this is what satisfies iOS's gesture-before-audio rule, so it must be reachable only
 * from a press — and `useSongClock` must be called unconditionally here, which is why the player
 * is created on this component's first render.
 */
function GameSession({
  song,
  metrics,
  onRestart,
  onStop,
}: {
  song: LoadedSong;
  metrics: StageMetrics;
  onRestart: () => void;
  onStop: () => void;
}) {
  /*
   * Keep the screen awake for the whole time this component is mounted.
   *
   * Phase-3 plan risk 1: the tuning session is one person's and there is exactly one of it, so
   * an auto-lock part-way through would cost the phase's only measurement. One call, no tag —
   * the hook's default tag is per-owner, so a remount does not stack activations. Verified
   * against `expo/bundledNativeModules.json` (`expo-keep-awake ~58.0.4`), so it is in Expo Go's
   * bundled set and needs no dev client.
   */
  useKeepAwake();

  const clock = useSongClock(song.songId);

  /*
   * The run. Built once per mount from the resolved chart.
   *
   * `countdownEndMs` is the *derived* pre-roll's end (`song.ts`'s `countdownWindow`), so the
   * session's `countdown` status lasts exactly as long as the chart says and the first note is
   * never reached early. `breakSection` comes from the song's `meta`, which is what gates break
   * notes to the BREAK section.
   */
  const [state, setState] = useState<GameplayState>(() =>
    start({
      songId: song.songId,
      difficulty: song.difficulty,
      notes: song.notes,
      breakSection: song.meta.breakSection,
      countdownEndMs: song.countdownWindow.endMs,
    }),
  );

  /** Why the run was paused by something other than the player, if it was. */
  const [interruption, setInterruption] = useState<'stall' | 'playback' | null>(null);

  /*
   * `clockState` is a render snapshot, so the tick needs the freshest one rather than the
   * closure's. A ref assigned during render is the cheapest correct way to hand it a value that
   * is current as of this render without making the tick effect depend on it (which would
   * restart the rAF loop on every status update).
   */
  const clockStateRef = useRef(clock.clockState);
  clockStateRef.current = clock.clockState;

  /*
   * Play from the top, once, on mount.
   *
   * The ref guard is about re-renders, not the gesture: `clock.status` is a new object ~31 times
   * a second, and an unguarded effect keyed on it would call `play()` on every status update.
   * The seek to 0 is what makes a restart a restart rather than a resume: `createAudioPlayer`
   * never rewinds itself, and the notes are drawn from the clock's position.
   *
   * A failure is surfaced in the screen rather than swallowed: without playback the clock never
   * anchors, so the countdown never advances and the run is frozen — which looks identical to a
   * broken clock and must not be left to a `console.warn` the player cannot see.
   */
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    clock.player
      .seekTo(0)
      .then(() => clock.player.play())
      .catch((error: unknown) => {
        console.warn('[lyra] game route could not start playback', error);
        setInterruption('playback');
      });
  }, [clock.player]);

  /*
   * The tick.
   *
   * One rAF, one `advanceTo` per frame — the reducer is what makes this safe: a repeated
   * `songTimeMs` returns the identical state (`advanceTo`'s idempotence, pinned in
   * `session.test.ts`), so a doubled frame cannot double-judge a note.
   *
   * The loop is created **once per mount**, which is why `readSongTimeMs` is held in a ref
   * rather than depended on: `useSongClock` returns a fresh object every render (it carries a
   * render-time snapshot), and a naive `[clock]` dependency would tear down and re-request the
   * animation frame on every one of the ~60 renders a second this route performs.
   *
   * Three gates, in the order they matter:
   *
   * - **no anchor**: the audio has not reported a position yet, so there is no song time to
   *   advance to. Skipping is what makes "seek to 0, wait for `currentTime > 0`" literal.
   * - **paused**: a paused run must not advance its `songTimeMs`, because resuming re-anchors
   *   rather than replaying the gap. `advanceTo` would move the stored time even though it
   *   judges nothing, which would then auto-miss a burst on resume.
   * - everything else is the reducer's business, including `cleared` and `failed`, where
   *   `advanceTo` is already a no-op.
   */
  const readSongTimeRef = useRef(clock.readSongTimeMs);
  readSongTimeRef.current = clock.readSongTimeMs;

  useEffect(() => {
    let frame = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);

      const snapshot = clockStateRef.current;
      if (snapshot.anchor === null) return;

      const nowMs = readSongTimeRef.current();
      setState(previous => {
        if (previous.status === 'paused') return previous;
        return advanceTo(previous, nowMs, Date.now());
      });
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  /*
   * The stall watchdog — phase-3 plan risk 8, and the reason this effect exists rather than a
   * line in the tick.
   *
   * `clockState` is only recomputed on render, and a stalled status stream produces no render of
   * its own. So a 4 Hz heartbeat forces one, which refreshes `anchorAgeMs` with a fresh
   * `performance.now()`; `isStalled` then reads the *age of the anchor*, not `songTimeMs` —
   * `clock.ts` keeps extrapolating at 1× while degraded, so song time grows through a stall and
   * only the age reveals it.
   *
   * The consequence of pausing (rather than freezing) is that the audio is paused too: a phone
   * call that paused the session would otherwise resume mid-play with the player's position
   * recovered by milestone 7's re-anchor. Until then Resume re-seeks nothing and the clock's
   * 250 ms re-acquisition window absorbs the gap.
   */
  const [, setWatchdog] = useState(0);
  useEffect(() => {
    const handle = setInterval(() => setWatchdog(previous => previous + 1), STALL_WATCHDOG_MS);
    return () => clearInterval(handle);
  }, []);

  const stalled = isStalled({ anchorAgeMs: clock.clockState.anchorAgeMs, status: state.status });

  /*
   * A latch, because a stall does not end the moment the player resumes.
   *
   * Resuming restarts the audio, but the *anchor* stays as old as the stall until a fresh status
   * sample arrives — up to one status interval later. Without this latch the effect below would
   * fire again on the next render (the watchdog keeps re-rendering), pausing the run the player
   * just resumed and trapping them in the notice. So one stall pauses once; the latch clears
   * when the stall does, and the next genuine stall re-arms it.
   */
  const stallHandledRef = useRef(false);
  useEffect(() => {
    if (!stalled) {
      stallHandledRef.current = false;
      return;
    }
    if (stallHandledRef.current) return;
    stallHandledRef.current = true;

    setState(previous => pause(previous));
    setInterruption('stall');
    // `pause()` is the reducer's rule; `player.pause()` is the audio's half of the same act.
    // Both, because a paused reducer over a playing song would keep drifting until the next
    // resume, which is exactly the stuck screen the milestone forbids.
    try {
      clock.player.pause();
    } catch (error) {
      console.warn('[lyra] could not pause audio after a stall', error);
    }
  }, [stalled, clock.player]);

  /** A touch, reduced. Samples are judged by `input`; the surface decides nothing. */
  const onSample = useCallback((sample: Parameters<typeof input>[1]) => {
    setState(previous => input(previous, sample, Date.now()));
  }, []);

  /** Resume from an interruption. Milestone 7 replaces this with the real `/pause` menu. */
  const resumeRun = useCallback(() => {
    setInterruption(null);
    // Keep the latch closed: the anchor is still stale at this instant, and the guard above must
    // not read its own age as a fresh stall a frame later. It reopens when `stalled` goes false,
    // i.e. when a new status sample lands.
    stallHandledRef.current = true;
    setState(previous => resume(previous));
    clock.player.play();
  }, [clock.player]);

  const countdownWord = countdownLabelFor(state.songTimeMs, song.countdownWindow);
  const countdownFade = 1 - countdownProgress(state.songTimeMs, song.countdownWindow) * 0.35;
  const outro = showOutroCard(state.status, state.songTimeMs, song.outroWindow);

  const hud: HudState = {
    score: state.score,
    combo: state.combo,
    health: state.health,
    judgement: state.lastJudgement === undefined ? null : JUDGEMENT_TEXT[state.lastJudgement],
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {/*
       * The canvas at the stage's exact size. §3.8's stage is already 16:10, so the canvas needs
       * no letterboxing: one `scale` group maps design px to stage px, and nothing inside the
       * canvas deals in stage coordinates. That is the same trick the probe used, and it is what
       * keeps every number in `geometry.ts` and `layout.ts` a design-px number.
       */}
      <Canvas style={{ width: metrics.stageWidth, height: metrics.stageHeight }}>
        <Group transform={[{ scale: metrics.scale }]}>
          <Playfield
            background={BACKGROUNDS[song.songId]}
            brightness={BACKGROUND_BRIGHTNESS_DEFAULT}
            width={DESIGN_CANVAS.width}
            height={DESIGN_CANVAS.height}
          />
          <NoteLayer song={song} songTime={clock.songTime} />
        </Group>
      </Canvas>

      {/*
       * The touch surface: full-stage, directly over the canvas and under the HUD, so every
       * touch the player means as a gesture reaches the reducer and nothing in the HUD (all
       * `pointerEvents="none"` this milestone) can intercept one.
       */}
      <GameSurface scale={metrics.scale} songTimeAt={clock.readSongTimeAt} onSample={onSample} />

      {/*
       * The HUD is RN views over the canvas, positioned in stage px from the wireframe's
       * `bounds_pct` — see `Hud.tsx` for why it is not Skia text.
       *
       * Live values, and the pause button still inert: `/pause` does not exist until
       * milestone 7, and a button that opened a missing route would be worse than one that
       * plainly does nothing.
       */}
      <Hud {...hud} scale={metrics.scale} />

      {/* The countdown, over the pre-roll. `pointerEvents="none"` so it never eats a touch. */}
      {countdownWord === null ? null : (
        <View style={styles.centre} pointerEvents="none">
          <Text style={[styles.countdown, { opacity: countdownFade }]} testID="countdown">
            {countdownWord}
          </Text>
        </View>
      )}

      {/* SONG CLEAR over the tail, from the last note's end to the song's end. */}
      {outro ? (
        <View style={styles.centre} pointerEvents="none">
          <View style={styles.card} testID="outro">
            <Text style={styles.cardTitle}>SONG CLEAR</Text>
            <Text style={styles.cardNote}>
              {formatScore(state.score)} · {state.maxCombo} max combo
            </Text>
            <Text style={styles.cardNote}>
              Results are milestone 7's; the run is over and the audio is still finishing.
            </Text>
          </View>
        </View>
      ) : null}

      {/* The failure card: the bar emptied. No navigation — `/results` does not exist yet. */}
      {state.status === 'failed' ? (
        <View style={styles.centre}>
          <View style={styles.card} testID="failed">
            <Text style={[styles.cardTitle, styles.failedTitle]}>FAILED</Text>
            <Text style={styles.cardNote}>
              {formatScore(state.score)} · {state.maxCombo} max combo
            </Text>
            <View style={styles.cardRow}>
              <DebugButton label="retry" onPress={onRestart} />
              <DebugButton label="back" onPress={onStop} />
            </View>
          </View>
        </View>
      ) : null}

      {/*
       * The interruption notice. Milestone 6 can pause the reducer but cannot open `/pause`, so
       * this is the in-screen stand-in: without it a stalled audio session would leave a frozen
       * playfield with no way forward, which the milestone forbids. Milestone 7 replaces it.
       */}
      {interruption === null ? null : (
        <View style={styles.centre}>
          <View style={styles.card} testID="interruption">
            <Text style={styles.cardTitle}>
              {interruption === 'stall' ? 'PAUSED — AUDIO STALLED' : 'AUDIO DID NOT START'}
            </Text>
            <Text style={styles.cardNote}>
              {interruption === 'stall'
                ? 'No audio position for over a second. That is a call, a notification, or the app ' +
                  'being backgrounded — not a dropped input.'
                : 'The player could not be started from this screen. The log names the error; ' +
                  'the run cannot advance without an audio position.'}
            </Text>
            {state.status === 'paused' ? (
              <View style={styles.cardRow}>
                <DebugButton label="resume" onPress={resumeRun} />
                <DebugButton label="restart" onPress={onRestart} />
              </View>
            ) : null}
          </View>
        </View>
      )}

      {/*
       * A development affordance, not a game control.
       *
       * `gestureEnabled: false` (app/_layout.tsx) is what stops iOS's back-swipe from stealing a
       * corner gesture, and the cost is that the route has no system back gesture — so this row
       * is the only way out until milestone 7's Quit. It sits bottom-left, outside the playfield
       * and clear of every hit radius.
       */}
      <View style={styles.debugRow} pointerEvents="box-none">
        <DebugButton label="restart" onPress={onRestart} />
        <DebugButton label="back" onPress={onStop} />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The note layer                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The note layer.
 *
 * `useNoteSkinImage` is called **once** here rather than per sprite: `useImage` starts a decode
 * per call, and the placeholder chart has 116 notes that all draw from one 1280×512 sheet.
 *
 * `songTime` is threaded down from `GameSession`'s single `useSongClock` call rather than read
 * from a second hook. Decision 2 is one anchor and two readers — the worklet-driven renderer and
 * the JS-thread judge — so a second `useSongClock` here would create a second player and a
 * second clock, which is exactly the thing that rule forbids.
 *
 * All 116 sprites are mounted and the invisible ones are drawn at opacity 0. About five are on
 * screen at any moment (3.25 notes/s × 1455 ms of travel), so this is deliberately the simple
 * version — milestone 8's frame-rate number is what would justify Skia's `Atlas` batching, and
 * pooling before there is a measurement would be optimising a guess.
 *
 * # Why this is memoised
 *
 * Milestone 6 re-renders the route every frame: the session's `songTimeMs` changes, so the
 * `GameplayState` is a new object ~60 times a second and the HUD has to redraw. Without the two
 * `memo` wrappers, every one of those renders would walk all 116 `<NoteSprite>`s and build a
 * derived value for each — JS-thread work for a picture that is already being animated on the UI
 * runtime from the shared value. `note` and `song` are stable for the run's life and `songTime`
 * is a shared value's identity, so the memo holds and the sprite tree mounts once.
 */
const NoteLayer = memo(function NoteLayer({
  song,
  songTime,
}: {
  song: LoadedSong;
  songTime: SharedValue<number>;
}) {
  const image = useNoteSkinImage();

  return (
    <>
      {song.notes.map(note => (
        <MemoNoteSprite
          key={note.index}
          note={note}
          image={image}
          songTime={songTime}
          travelMs={song.travelMs}
        />
      ))}
    </>
  );
});

/**
 * `NoteSprite`, memoised.
 *
 * The layer's `memo` is the one that matters (it stops the walk); this one additionally stops
 * the atlas decode's `image` prop from being a reason to redraw every child when only the layer's
 * own parent re-rendered. Both are the same argument, and both are cheap.
 */
const MemoNoteSprite = memo(NoteSprite);

/* -------------------------------------------------------------------------- */
/* Text                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The HUD's judgement word.
 *
 * The wireframe draws `Perfect!!` because it sketches a moment mid-song; the HUD takes a plain
 * word and `Hud` decides how to draw it. Capitalised here rather than in `Hud` so the component
 * stays a pure renderer of strings.
 */
const JUDGEMENT_TEXT: Record<Judgement, string> = {
  perfect: 'Perfect',
  great: 'Great',
  good: 'Good',
  bad: 'Bad',
  miss: 'Miss',
};

/** Score with thousands separators, matching the HUD's own formatter. */
function formatScore(score: number): string {
  return Math.max(0, Math.round(score)).toLocaleString('en-US');
}

/* -------------------------------------------------------------------------- */
/* Before the gesture, and the refusals                                       */
/* -------------------------------------------------------------------------- */

function Priming({ song, metrics, onPrime }: { song: LoadedSong; metrics: StageMetrics; onPrime: () => void }) {
  return (
    <View style={styles.cardCentred}>
      <Text style={styles.title}>{song.meta.title}</Text>
      <Text style={styles.subtitle}>
        {song.difficulty} · {song.notes.length} notes · {Math.round(song.travelMs)} ms travel · stage{' '}
        {Math.round(metrics.stageWidth)} × {Math.round(metrics.stageHeight)}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start the playfield"
        accessibilityHint="Starts audio and draws the notes against the song"
        onPress={onPrime}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
        <Text style={styles.buttonLabel}>▶ start</Text>
      </Pressable>

      <Text style={styles.note}>
        One tap: iOS will not start an audio session before a gesture, and the clock has no anchor until it
        does — so the notes need a real song behind them before they can be drawn.
      </Text>
    </View>
  );
}

function Refusal({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.cardCentred}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <DebugButton label="back" onPress={() => router.replace('/')} />
    </View>
  );
}

function DebugButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.debugButton, pressed && styles.buttonPressed]}>
      <Text style={styles.debugButtonLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardCentred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  /** A card pinned over the playfield, centred — the countdown, the outro and the notices. */
  centre: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 620,
    paddingHorizontal: 28,
    paddingVertical: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.stageBorder,
    backgroundColor: 'rgba(11, 11, 18, 0.82)',
  },
  cardTitle: {
    ...typography.title,
    textAlign: 'center',
    color: colors.accent,
  },
  failedTitle: {
    color: colors.textPrimary,
  },
  cardNote: {
    ...typography.label,
    textAlign: 'center',
  },
  cardRow: {
    flexDirection: 'row',
    gap: 10,
  },
  countdown: {
    color: colors.textPrimary,
    fontFamily: fonts.mono,
    fontSize: 96,
    letterSpacing: 4,
  },
  title: {
    ...typography.title,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.label,
    textAlign: 'center',
  },
  message: {
    ...typography.readout,
    textAlign: 'center',
    maxWidth: 640,
  },
  note: {
    ...typography.label,
    textAlign: 'center',
    maxWidth: 620,
  },
  button: {
    marginTop: 8,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  buttonPressed: {
    opacity: 0.6,
  },
  buttonLabel: {
    color: colors.accent,
    fontSize: 18,
    letterSpacing: 1,
    fontFamily: fonts.mono,
  },
  /** Bottom-left, clear of the HUD's own boxes and of every corner hit target. */
  debugRow: {
    position: 'absolute',
    left: 12,
    bottom: 8,
    flexDirection: 'row',
    gap: 8,
  },
  debugButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.stageBorder,
    backgroundColor: 'rgba(21, 21, 31, 0.7)',
  },
  debugButtonLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    letterSpacing: 0.6,
    fontFamily: fonts.mono,
  },
});
