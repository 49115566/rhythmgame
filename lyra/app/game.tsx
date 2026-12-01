/**
 * `/game` — the gameplay route. Phase 3, milestone 5.
 *
 * The real wireframe playfield at production fidelity, driven by the audio clock and the
 * committed placeholder chart. **No input this milestone**: this route draws the picture and
 * nothing judges it. The five gestures, the countdown, the pause menu and the overlay are
 * milestones 6–8, and the reducer is not wired here on purpose — a screen that is purely a
 * picture is the only way to tell a rendering fault from a judgement one.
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
 * The cost of the module-scope import is the probe's lesson inverted: `RenderProbe` loads
 * Skia behind `try/catch` so a missing native module degrades to SVG *and names the error*.
 * Here a Skia-less build (Expo Go without the dev client's native modules) shows a red box.
 * That is accepted rather than guarded, per the committed verdict — but it is a real
 * regression in diagnosability and this comment exists so it reads as intent.
 *
 * # Route params
 *
 * `?song=<SongId>&difficulty=<DifficultyId>`, validated against the committed tuples and
 * defaulted to the one pair this build ships a chart for. An unknown value is refused by name
 * rather than silently replaced with the default: a link that asks for `bloom-theory` should
 * say so, not quietly play Neon Skyline.
 *
 * # Why there is a start tap
 *
 * `useSongClock`'s header states the rule this screen has to respect: **iOS will not start an
 * audio session before a user gesture**, and the hook assumes its caller is mounted *by* a
 * tap. Without one the clock has no anchor, the worklet extrapolates `NaN`, and every note's
 * alpha is 0 — a playfield that draws its background, its lanes and its HUD and no notes, which
 * looks exactly like a sprite bug.
 *
 * So the route renders an idle card with one button and mounts the clock-bearing child when it
 * is pressed. That is **not** milestone 6's countdown: it counts nothing, judges nothing, and
 * disappears the moment the session mounts. It exists so the picture can be seen at all.
 *
 * # What the song does while the picture is up
 *
 * It plays. `player.play()` and a seek to 0 on mount, so the notes advance against the real
 * audio, and the HUD shows the constants this milestone passes (score 0, combo 0, a full health
 * bar). Nothing reads back — there is no session to advance and no judgement to record.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Canvas, Group } from '@shopify/react-native-skia';
import type { SharedValue } from 'react-native-reanimated';

import { BACKGROUNDS } from '@/assets/registry';
import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SongId } from '@/assets/types';
import { RENDER_BACKEND } from '@/config/renderBackend';
import { DESIGN_CANVAS } from '@/design/canvas';
import { loadPlayableSong, MissingChartError, type LoadedSong } from '@/game/playable';
import { NOTE_SPEED_DEFAULT, travelMsFor } from '@/game/tuning';
import { useSongClock } from '@/game/useSongClock';
import { Hud, INITIAL_HUD_STATE } from '@/render/Hud';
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
/* The picture                                                                */
/* -------------------------------------------------------------------------- */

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
 * The clock-bearing child. Mounting this is what satisfies iOS's gesture-before-audio rule, so
 * it must be reachable only from a press — and `useSongClock` must be called unconditionally
 * here, which is why the player is created on this component's first render.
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
  const clock = useSongClock(song.songId);

  /*
   * Play from the top, once, on mount.
   *
   * The ref guard is about re-renders, not the gesture: `clock.status` is a new object ~31 times
   * a second, and an unguarded effect keyed on it would call `play()` on every status update.
   * The seek to 0 is what makes a restart a restart rather than a resume: `createAudioPlayer`
   * never rewinds itself, and the notes are drawn from the clock's position.
   */
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    clock.player
      .seekTo(0)
      .then(() => clock.player.play())
      .catch((error: unknown) => {
        // A warning rather than a red box, the same choice `useSongClock` makes for the audio
        // session: the screen then shows an anchored clock at 0 with the notes at the spawn box,
        // which is the honest symptom and does not cost the picture this milestone exists for.
        console.warn('[lyra] game route could not start playback', error);
      });
  }, [clock.player]);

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
       * The HUD is RN views over the canvas, positioned in stage px from the wireframe's
       * `bounds_pct` — see `Hud.tsx` for why it is not Skia text.
       */}
      <Hud {...INITIAL_HUD_STATE} scale={metrics.scale} />

      {/* A development affordance, not a game control: this milestone has no transport. */}
      <View style={styles.debugRow} pointerEvents="box-none">
        <DebugButton label="restart" onPress={onRestart} />
        <DebugButton label="back" onPress={onStop} />
      </View>
    </View>
  );
}

/**
 * The note layer.
 *
 * `useNoteSkinImage` is called **once** here rather than per sprite: `useImage` starts a decode
 * per call, and the placeholder chart has 116 notes that all draw from one 1280×512 sheet.
 *
 * `songTime` is threaded down from `GameSession`'s single `useSongClock` call rather than read
 * from a second hook. Decision 2 is one anchor and two readers — the worklet-driven renderer and
 * the JS-thread judge — so a second `useSongClock` here would create a second player and a
 * second clock, which is exactly the thing that rule forbids. Milestone 6 lifts the clock into a
 * provider over the session; until then a prop is the honest wiring.
 *
 * All 116 sprites are mounted and the invisible ones are drawn at opacity 0. About five are on
 * screen at any moment (3.25 notes/s × 1455 ms of travel), so this is deliberately the simple
 * version — milestone 8's frame-rate number is what would justify Skia's `Atlas` batching, and
 * pooling before there is a measurement would be optimising a guess.
 */
function NoteLayer({ song, songTime }: { song: LoadedSong; songTime: SharedValue<number> }) {
  const image = useNoteSkinImage();

  return (
    <>
      {song.notes.map(note => (
        <NoteSprite key={note.index} note={note} image={image} songTime={songTime} travelMs={song.travelMs} />
      ))}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Before the gesture, and the refusals                                       */
/* -------------------------------------------------------------------------- */

function Priming({ song, metrics, onPrime }: { song: LoadedSong; metrics: StageMetrics; onPrime: () => void }) {
  return (
    <View style={styles.card}>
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
    <View style={styles.card}>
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
  card: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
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
