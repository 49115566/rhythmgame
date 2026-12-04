/**
 * `/game` — the gameplay route. Phase 3, milestones 5–7.
 *
 * Milestone 5 drew the picture; milestone 6 made it a game; milestone 7 closes the loop, so
 * a run has a beginning, an end and a way out. The route owns a `GameplayState`
 * (`session.ts`), feeds it from three places and draws what it says:
 *
 * 1. **The audio clock** drives it: one `requestAnimationFrame` tick calls `advanceTo` with
 *    `readSongTimeMs()`, which is where every consequence of time — a hold's tail, a note's
 *    expiry, the countdown ending, the run clearing — is applied by the reducer.
 * 2. **`GameSurface`** turns touches into `PointerSample`s, which go through `input`. The
 *    surface holds no game logic; the reducer judges.
 * 3. **The HUD and the cards** render the resulting status: the countdown over the
 *    pre-roll, SONG CLEAR over the outro, and — from milestone 7 — the pause menu and the
 *    results handoff.
 *
 * # The four exits, and where they live
 *
 * | Exit | Trigger | What happens |
 * |---|---|---|
 * | pause | HUD button, or a stall | `pause(state)`, `player.pause()`, open `/pause` |
 * | resume | `/pause` → Resume | `resume(state)`, `player.play()`, wait for a fresh sample |
 * | restart | `/pause` → Restart, or the in-song Restart | pause the player, `endSession('restart')` → remount with a new player |
 * | quit | `/pause` → Quit, or the in-song Back | pause the player, `endSession('quit')` → `/select` |
 * | handoff | cleared + outro elapsed, or failed | `endSession('handoff')` → `/results` |
 *
 * Every one of them goes through `session.ts#endSession`, which is the milestone's "one
 * path": it is what makes "exactly one `player.remove()` and no double navigation" a
 * property of the code rather than a hope. The `remove()` itself is not here — it is
 * `useSongClock`'s unmount cleanup, and it runs exactly once because the route leaves the
 * screen (quit/handoff) or remounts it (restart) rather than calling anything itself.
 *
 * **Both audio-stopping exits pause before they navigate or remount.** The cleanup releases the
 * player, but release is not the same instant as the navigation: the reported "the old song keeps
 * playing" came from relying on that gap. The in-song Back used to only clear the priming flag —
 * which re-drew the "tap to start" card over a still-running song — and now takes the quit path to
 * Song Select like the pause menu's Quit.
 *
 * # Restart is a remount, and that is not laziness
 *
 * `AudioAnchorClock#timeAt` is monotone with a high-water mark, its samples are monotone in
 * the audio position, and a post-seek sample that moves backwards is *rejected* — so a
 * `seekTo(0)` on the live player would leave the anchor past the end of the song and no
 * note would ever spawn again. A remount is the only restart that actually restarts: a new
 * player (which seeks to 0 in its start effect), a new clock, and a new reducer state.
 *
 * # Pause freezes the accounting, and resume re-anchors
 *
 * Three separate gates, because one is not enough — this is the phase's highest-risk item:
 *
 * 1. `advanceTo` returns the identical state for a paused run (`session.ts`), so the note
 *    cursor cannot move while the menu is up.
 * 2. The tick stops **reading** the clock while paused. A read during a pause would
 *    extrapolate the pause and raise the clock's monotone mark, permanently.
 * 3. After resume the tick **waits for a status sample that arrived later than the resume
 *    instant** before advancing again, and `useSongClock` re-anchors its mark on that same
 *    sample. Together these are the "the same 250 ms re-acquisition window the clock
 *    already handles" the milestone names.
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
 * and was never a second implementation of the game.
 *
 * # Route params
 *
 * `?song=<SongId>&difficulty=<DifficultyId>`, validated against the committed tuples and
 * defaulted to the one pair this build ships a chart for. An unknown value is refused by name
 * rather than silently replaced with the default: a link that asks for `bloom-theory` should
 * say so, not quietly play Neon Skyline. `/select` is the normal way in; these params are
 * what it passes.
 *
 * # Why there is still a start tap
 *
 * `useSongClock`'s header states the rule this screen has to respect: **iOS will not start an
 * audio session before a user gesture**, and the hook assumes its caller is mounted *by* a
 * tap. Without one the clock has no anchor, the worklet extrapolates `NaN`, and every note's
 * alpha is 0 — a playfield that draws its background, its lanes and its HUD and no notes, which
 * looks exactly like a sprite bug. The idle card is therefore the gesture iOS requires, not a
 * stand-in for a menu.
 *
 * # What this file does with the Settings screen — phase 6, milestone 11
 *
 * Five of the eight settings reach a run. Four are **read once per run** (the phase-6 plan's
 * decision 6), because a value that changed mid-song would move notes under a thumb:
 *
 * - **Note Speed** → `travelMsFor(settings.noteSpeed)`, at resolve time. It is read in the same
 *   `useMemo` that resolves the song, so a Restart or a fresh run picks up a new value and a
 *   mounted run never does.
 * - **Offset** → `loadPlayableSong`'s `playerOffsetMs`, so `resolveSong` sums it with the chart's
 *   author offset into one shift. That shift reaches the **notes**, through `resolveSong` — the run
 *   reads `song.offsetMs` (the combined value) for note times and **never** `song.chart.offsetMs`;
 *   that restatement is the one place a partial change would pass `typecheck` and every test,
 *   because all sixteen charts ship `offsetMs: 0`. The lane state is not offset at all: the
 *   header's opening set is the model's base set, applied before the first settle.
 * - **Background Brightness** → `Playfield`'s `brightness` prop, frozen at mount beside `runSkin`.
 * - **Tap Sounds** and **SFX Volume** → the five note-voice players this file now owns.
 *   They are created once per run, released with the run's other teardown, and one plays when a
 *   note is claimed by an *input* — `lastJudgedTiming` is `undefined` for an auto-miss, so the
 *   existing effect that feeds the diagnostics is exactly "a claimed note". **The note type
 *   selects the voice** (`audio/noteVoice.ts`), so the sound is feedback about *what* was hit;
 *   the note index used to pick it by rotation, which told the player nothing. There is still no
 *   per-lane pan: that is phase-9 tuning, stated here rather than half-built.
 *
 * The fifth is **Haptics** (phase 9, milestone 6), and it is the one that is **read live** rather
 * than frozen — `fireCue` reads `profileSnapshot().settings` at each fire, joining
 * `customization.tsx`'s press-time read and `SfxHost.tsx`'s per-play gain rather than the four
 * above. The reasoning is at that helper: a feedback preference is not a gameplay knob, nothing in
 * the run's arithmetic depends on it, and a player who flips it should hear the change without a
 * restart the way they cannot with Note Speed.
 *
 * # What reaches the phone, and through which file
 *
 * Five haptic cues, all through `src/feedback/haptics.ts` and all gated by the one helper:
 * the judgement effect fires the note cue (`tapHit` / `flickTick` / `breakImpact`, from a single
 * `hapticCueForNote` call), a health-keyed effect fires `healthCritical` on the downward crossing of
 * 25, and the handoff fires `fullCombo` for an FC or an AP stamp. **No route imports
 * `expo-haptics`** — this file never does, and `src/ui/gameFeedback.test.ts` walks every file in
 * `src/` and `app/` to keep that a fact rather than a habit.
 *
 * **Still phase 9's, and deliberately absent:** particles beyond milestone 2's bursts, hit effects
 * beyond the burst table, latency compensation, per-lane pan and any haptic on a hot path.
 *
 * No tuning changes (milestone 9). Milestone 6's failure
 * card is gone: a failure now **routes to `/results`** immediately, which is what the milestone
 * mandates, and the cost is that "retry from the failure card" no longer exists — Results offers
 * Continue to Song Select, and Restart is one pause away from the next run.
 *
 * # The diagnostics overlay — milestone 8
 *
 * A long press on the pause button opens `DevOverlay`, which is where the tuning session reads
 * every number `docs/gameplay-tuning.md` records and copies them off the phone as text. The
 * short press stays milestone 7's pause menu, so the two gestures share one target and
 * `Hud.tsx` suppresses the press that follows a long press. Three wiring decisions here are
 * load-bearing and are explained at their own sites:
 *
 * - the accumulator lives in `Playable`, so a restart does not throw away a session's clock
 *   evidence (`Playable`'s comment);
 * - opening the overlay pauses the run and the audio, and the **stall watchdog is suppressed
 *   while it is open** — otherwise the deliberately paused audio would raise a "stalled" card
 *   over the panel within a second (`stallHandledRef`'s effect);
 * - a calibration pass leaves the reducer `paused` and sends its touches to the accumulator
 *   through the real input pipeline, so "no chart" is literal and the measured pipeline is the
 *   one that judges notes (`onSample`).
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AppStateStatus,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router, useIsFocused, type ErrorBoundaryProps } from 'expo-router';
import { Canvas, Group, type SkImage } from '@shopify/react-native-skia';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useKeepAwake } from 'expo-keep-awake';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';

import { frameFor } from '@/assets/atlas';
import { BACKGROUNDS, NOTE_VOICES } from '@/assets/registry';
import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SkinId, type SfxName, type SongId } from '@/assets/types';
import { NOTE_VOICE_TYPES, noteVoiceFor } from '@/audio/noteVoice';
import { playUiSfx } from '@/audio/SfxHost';
import { RENDER_BACKEND } from '@/config/renderBackend';
// Phase 9, milestone 6: the vocabulary is `cues.ts`'s and the device call is `haptics.ts`'s. This
// route decides only *where* in the run each cue belongs — and the toggle is read in exactly one
// place here (the `fireCue` helper below), so the five call sites cannot disagree about it.
import { hapticCueForNote, healthCriticalCrossed, shouldFireHaptic, type HapticCue } from '@/feedback/cues';
import { fireHaptic } from '@/feedback/haptics';
import {
  countdownProgressAt,
  countdownWordFor,
  countdownWordIndexAt,
  isCountdownOverrun,
  isStalled,
  showOutroCard,
} from '@/game/countdown';
import { beatMsFor, SessionDiagnostics, type JudgedTimingSample } from '@/game/diagnostics';
import { gameplayLayout, type GameplayLayout } from '@/game/geometry';
import { formatScore } from '@/game/handoff';
// Phase 9, milestone 7: the interruption decision and its words are `interruptions.ts`'s, so this
// route decides only *where* to call them. The reason is published with the run and read by
// `/pause`; see the AppState effect below for why the two are one effect.
import { appStateOf, interruptionFor, type InterruptionAppState, type PauseReason } from '@/game/interruptions';
import { laneSetOf } from '@/game/lanes';
import { loadPlayableSong, MissingChartError, type LoadedSong } from '@/game/playable';
import {
  advanceTo,
  endSession,
  input,
  lanePictureOf,
  laneSignatureOf,
  pause,
  resume,
  start,
  type GameplayState,
} from '@/game/session';
import { beginRun, clearRun, pending, publish, recordResult, recordReward, subscribe, take } from '@/game/sessionStore';
import { NOTE_SPEED_DEFAULT, judgementWindowsFor, travelMsFor } from '@/game/tuning';
import type { Judgement, NoteInstance } from '@/game/types';
import { useSongClock, type ClockIngestObservation, type ClockSyncObservation } from '@/game/useSongClock';
import { GameSurface, PLAYFIELD_HINT } from '@/input/GameSurface';
import { DevOverlay } from '@/render/DevOverlay';
import { EffectsLayer, useBreakStar, useBursts } from '@/render/effects/EffectsLayer';
import { activeBreakWindow, breakNoteTimesMs, breakStarAnchor } from '@/render/effects/breakStar';
import { burstFor } from '@/render/effects/bursts';
import { Hud, type HudState } from '@/render/Hud';
import { LaneChanges } from '@/render/LaneChanges';
import { NoteSprite, useNoteSkinImage } from '@/render/NoteSprite';
import { Playfield } from '@/render/Playfield';
import { SONG_PALETTE } from '@/render/songPalette';
import { snapshot as profileSnapshot } from '@/state/store';
// A second statement rather than one more name in the brace above, and deliberately: the profile
// store's other export is asserted as that exact line by `noteSkin.test.ts`, a file this milestone
// does not own. `completeRun` is the run's payout — see the handoff effect below.
import { completeRun } from '@/state/store';
// A namespace rather than named imports, because this file already imports `snapshot` under an
// alias and a bare `completeRun` above, and `telemetry.append` reads as "the recorder's append"
// at every call site — which is the distinction that matters here (`game/sessionStore` also has
// a `recordResult`, and a bare `recordRun` beside it would be easy to misread).
import * as telemetry from '@/telemetry/store';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { deviceAspect } from '@/ui/stageMetrics';
import { colors, fonts, type as typography } from '@/ui/theme';

/**
 * The pair the route plays when its params name nothing.
 *
 * Named here so the default is a documented choice rather than an unexplained literal, and so
 * `/select` has one place to compare against when it reads `chartFor` for availability.
 * `/select` restates the pair rather than importing it (a route importing another route would
 * drag Skia into its bundle); the *availability* check it uses is `chartFor`, so the two cannot
 * disagree about what is playable.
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
 * What the route's params name: a pair to play, or the reason they cannot be read.
 *
 * A discriminated union rather than a thrown error out of the component, because
 * `loadPlayableSong` throws `MissingChartError` when a pair has no chart, and a route that
 * crashed on that would be a red box instead of a named refusal. Every pair ships a chart in
 * this build, so the `missing` case is a wiring fault rather than a normal state — but it is
 * still the shape that turns a refusal into "not in this build" rather than a crash.
 *
 * The pair is kept *unresolved* here rather than loaded, for one reason: the resolve needs the
 * canvas width, and the width only exists inside `DesignStage`'s render prop. Resolving in
 * `GameRoute` was what made the playfield a 16:10 square — it baked `NoteInstance.target` for
 * a 1600-wide canvas before anything had measured the phone.
 */
type RouteTarget =
  | { kind: 'pair'; songId: SongId; difficulty: DifficultyId }
  | { kind: 'missing'; message: string }
  | { kind: 'unknown-param'; message: string };

/** What a resolved target becomes: a song to draw, or the reason it cannot be. */
type Resolved =
  | { kind: 'ready'; tune: LoadedSong }
  | { kind: 'missing'; message: string }
  | { kind: 'unknown-param'; message: string };

export default function GameRoute() {
  const params = useLocalSearchParams<{ song?: string; difficulty?: string }>();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const target = useMemo<RouteTarget>(() => {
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

    return {
      kind: 'pair',
      songId: oneOf(songParam, SONG_IDS) ?? DEFAULT_SONG_ID,
      difficulty: oneOf(difficultyParam, DIFFICULTY_IDS) ?? DEFAULT_DIFFICULTY,
    };
  }, [params.song, params.difficulty]);

  /*
   * The stage asks for the safe area's own aspect rather than the wireframe's 16:10.
   *
   * `deviceAspect` is a pure function of the window and its insets — the same two numbers
   * `DesignStage` measures itself, through the same helper `computeStageRect` compares
   * against — so the stage and the canvas cannot disagree about how much screen there is.
   * `DesignStage` clips to the safe area, so `stageWidth × stageHeight` being the whole
   * available rectangle is exactly right: the 16:10 letterbox disappears instead of moving
   * somewhere else. The menus pass no aspect and keep the wireframe's shape.
   *
   * Passing these measurements *and* `DesignStage` measuring them again is deliberate: the
   * alternative is a second copy of the inset subtraction in this file, which is the drift
   * `stageMetrics.ts` exists to prevent.
   */
  const aspect = deviceAspect(window, insets);

  return (
    <DesignStage aspect={aspect}>
      {metrics => <GameStage metrics={metrics} target={target} />}
    </DesignStage>
  );
}

/**
 * The route's error boundary — expo-router's `ErrorBoundary` export.
 *
 * Gameplay had none, and that is why the reported crash was a process-level failure with no
 * message rather than a named card: a throw inside this route's render or an effect during it
 * becomes the navigator's unhandled error, which in a release build is the app going away. Expo
 * Router honours this export per route, so `/game` — the one screen with an audio session, a
 * native player and a frame loop — now names its own failure and offers the one useful way out.
 *
 * `error.message` is printed verbatim rather than summarised. The whole value of this card is that
 * the next report of a gameplay crash arrives with its words attached, instead of a red box on a
 * laptop or a silent close on a phone.
 *
 * The retry is deliberately *not* offered as the primary action: a thrown error in this route's
 * run is usually a state the same mount would reproduce. **Song Select** is where the player came
 * from and where a run can be started cleanly, and `retry` stays available for the case where the
 * fault was a transient one.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.cardCentred}>
      <Text style={styles.title}>gameplay stopped</Text>
      <Text style={styles.message}>{error.message}</Text>
      <Text style={styles.note}>
        The run ended because the screen hit an error. Song Select starts a fresh one; Retry
        re-renders this mount, which is worth trying only if the cause was transient.
      </Text>
      <View style={styles.cardRow}>
        <DebugButton label="song select" onPress={() => router.replace('/select')} />
        <DebugButton label="retry" onPress={() => void retry()} />
      </View>
    </View>
  );
}

/**
 * Resolve the song against the **device** layout, then play it.
 *
 * `layout` is memoised on the canvas width alone, which is what keeps `NoteLayer`'s and
 * `NoteSprite`'s `memo` premises intact: a fresh layout object every render would defeat both
 * wrappers and re-walk every sprite in the chart per frame, the exact cost `NoteLayer`'s header
 * warns about.
 *
 * The width is a dependency of the *resolve* as well as of the layout, and that is correct
 * rather than incidental: `NoteInstance.target` is baked at resolve time, so a width change
 * has to re-resolve for the judge to test touches against the corners that are drawn. It is a
 * re-resolve, not a remount — `GameSession` is keyed on the song pair and the generation, so
 * the note cursor and the clock survive; the one visible cost is a single frame's worth of
 * work when the safe-area insets arrive.
 */
function GameStage({ metrics, target }: { metrics: StageMetrics; target: RouteTarget }) {
  const layout = useMemo<GameplayLayout>(
    () => gameplayLayout(metrics.canvas.width),
    [metrics.canvas.width],
  );

  const resolved = useMemo<Resolved>(() => {
    if (target.kind !== 'pair') {
      return {
        kind: target.kind === 'missing' ? 'missing' : 'unknown-param',
        message: target.message,
      };
    }

    try {
      /*
       * Note speed and Offset, read **once per resolve** — see this file's header.
       *
       * `profileSnapshot()` is the aliased profile store (`sessionStore` owns the bare name
       * `snapshot` here, and `state/store.ts` prescribes the alias). It is read rather than
       * subscribed: a slider drag on `/settings` must not re-resolve a run that is not mounted,
       * and a mounted run must not re-resolve at all. A Restart remounts `Playable`, which is
       * where the next read happens.
       */
      const settings = profileSnapshot().settings;
      return {
        kind: 'ready',
        tune: loadPlayableSong(
          target.songId,
          target.difficulty,
          // `tuning.ts` owns the formula, so `travelMs` has exactly one spelling in the app.
          travelMsFor(settings.noteSpeed),
          layout,
          settings.offsetMs,
        ),
      };
    } catch (error) {
      if (error instanceof MissingChartError) return { kind: 'missing', message: error.message };
      throw error;
    }
  }, [target, layout]);

  if (resolved.kind !== 'ready') {
    return <Refusal title={resolved.kind === 'missing' ? 'not in this build' : 'unknown route'} message={resolved.message} />;
  }

  return <Playable song={resolved.tune} layout={layout} metrics={metrics} />;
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
function Playable({
  song,
  layout,
  metrics,
}: {
  song: LoadedSong;
  layout: GameplayLayout;
  metrics: StageMetrics;
}) {
  const [armed, setArmed] = useState(false);
  const [generation, setGeneration] = useState(0);

  /*
   * The diagnostics accumulator, created once per route visit rather than once per run.
   *
   * That is what lets a retry keep the evidence the session exists to gather: the clock's
   * distributions and the calibration pass belong to the *session*, while the timing deltas
   * belong to a run and are cleared by `beginRun`. A fresh accumulator per mount would throw
   * away a full song's clock numbers every time the player restarted — and on a phase whose
   * one job is to produce those numbers, that is the difference between a measurement and a
   * memory.
   */
  const diagnosticsRef = useRef<SessionDiagnostics | null>(null);
  if (diagnosticsRef.current === null) diagnosticsRef.current = new SessionDiagnostics();
  const diagnostics = diagnosticsRef.current;

  const prime = useCallback(() => {
    setArmed(true);
    setGeneration(previous => previous + 1);
  }, []);

  const restart = useCallback(() => {
    // A new run inside the same session: the per-run deltas start clean, the clock's evidence
    // does not.
    diagnostics.beginRun();
    setGeneration(previous => previous + 1);
  }, [diagnostics]);

  if (!armed) {
    return <Priming song={song} metrics={metrics} onPrime={prime} />;
  }

  return (
    <GameSession
      key={`${song.songId}/${song.difficulty}/${generation}`}
      song={song}
      layout={layout}
      metrics={metrics}
      diagnostics={diagnostics}
      onRestart={restart}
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
  layout,
  metrics,
  diagnostics,
  onRestart,
}: {
  song: LoadedSong;
  layout: GameplayLayout;
  metrics: StageMetrics;
  diagnostics: SessionDiagnostics;
  onRestart: () => void;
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

  /*
   * The clock, with the diagnostics' status observer attached.
   *
   * `onIngest` is the hook's own out-of-band door, put there by milestone 2 for exactly this.
   * It receives the interval and the **honest** anchor error (the residual against the previous
   * anchor, computed before the ingest), so the overlay never has to re-derive a number the
   * bridge already measured — and never has the chance to derive a different one.
   *
   * The observer is a plain ref write into the accumulator, no state: this runs ~31 times a
   * second and a `setState` here would re-render the route on every status update, which is the
   * exact perturbation `/dev/clock`'s header warns about.
   */
  const onIngest = useCallback(
    (observation: ClockIngestObservation) => diagnostics.onClock(observation),
    [diagnostics],
  );

  /*
   * The reconciliation's evidence, on the same out-of-band door `onIngest` uses.
   *
   * `useSongClock` is the only place the two readers — the picture's shared value and the judge's
   * read — are held at one instant, so it is the only place the gap between them can be measured.
   * Feeding the accumulator from inside the hook rather than measuring again in the route means the
   * overlay prints the number the correction was actually computed from, not a second reading that
   * could disagree with it.
   */
  const onSync = useCallback(
    (observation: ClockSyncObservation) => diagnostics.observeClockSync(observation.leadMs, observation.correctionMs),
    [diagnostics],
  );

  const clock = useSongClock(song.songId, { onIngest, onSync });

  /*
   * The song the *run* was built from, frozen at mount.
   *
   * `useState`'s initializer below captures `song.notes`, and it only runs once — so if the
   * song is re-resolved while this component is mounted (a change in `metrics.canvas.width`
   * re-resolves it, because `NoteInstance.target` is baked at resolve time), the state would
   * keep the old targets while the renderer drew the new geometry. That is a silent
   * judgement mismatch: the player aims at the ring that is drawn and the reducer tests a
   * different point.
   *
   * Freezing the drawn notes to the run's own song makes the two agree by construction. In
   * practice the width is already settled before this component mounts — `Playable` only
   * mounts it on the priming tap, which is long after the safe-area insets arrive — so this
   * is a guard against a class of bug rather than an observed path. Only the *notes* need
   * freezing: every other field the render reads (`travelMs`, the two windows, the pair) is
   * width-independent.
   */
  const runSong = useRef(song).current;

  /*
   * The skin the *run* draws with, frozen at mount — phase 6, milestone 10.
   *
   * The same idiom as `runSong` above, for the same class of reason. `NoteSprite`'s `frame` feeds
   * `holdBodyFor` and the clip rects, so it has to stay a per-mount constant: a sprite that
   * re-laid itself out mid-song would jump, and the four skins' holds are genuinely different
   * geometry. Reading the profile "once per run" here rather than subscribing in the note path is
   * what phase 6's decision 6 asks for, and `GameSession` is keyed on the song pair and the
   * generation — so a restart reads the skin again and pressing Restart after equipping something
   * new draws it.
   *
   * A `useState` initializer rather than a `useRef`, deliberately: this is the file's documented
   * idiom for "freeze at mount" and it says so in the type, where a ref would read as a cache.
   * `profileSnapshot` is aliased because `@/game/sessionStore` already owns the name `snapshot`
   * here (`state/store.ts` prescribes exactly this alias).
   */
  const [runSkin] = useState(() => profileSnapshot().profile.equipped.skin);

  /*
   * The note-skin sheet, decoded **once** for the whole run — phase 4, milestone 5.
   *
   * It used to be decoded inside `NoteLayer`, which was correct while the notes were the only
   * thing drawing from it. The arc's head marker draws from the same sheet, and `useImage` starts
   * a decode per call, so a second call in `LaneChanges` would decode the same 1280×1024 PNG again
   * for at most four marks. Hoisted here so both layers take one decode's result.
   *
   * `null` until the decode completes; both layers draw nothing for those first frames.
   */
  const atlasImage = useNoteSkinImage();

  /*
   * The lane-change marker's frame, for the run's skin — a module-table object from `atlas.ts`.
   *
   * Memoised on the skin only because `frameFor` is a table read: the value it returns is
   * deep-frozen at module load, so this is the same object for the run's life and the arc layer's
   * `memo` costs nothing. Passing the **frame** rather than the skin id is deliberate — see
   * `LaneChanges.tsx`'s header: `skin={runSkin}` appears exactly once in this file, because one
   * place decides a run's skin (`noteSkin.test.ts` asserts the count).
   */
  const laneChangeFrame = useMemo(() => frameFor(runSkin, 'laneChange'), [runSkin]);

  /*
   * Background Brightness and Tap Sounds, frozen at mount — the same idiom, for the same reason.
   *
   * Brightness reaches `Playfield` as a prop whose value feeds a Skia overlay's opacity; changing
   * it mid-song would redraw the whole playfield's overlay for a menu setting the player is not
   * looking at. The tap players' gain is set at creation for the mirrored reason: a run's SFX
   * level is decided when the run starts, and re-reading it per note would be a store read in the
   * judgement path. (Unlike `shop-item.tsx`, which must track the slider *live* — that screen is
   * the menu the slider is on.)
   */
  const [runBrightness] = useState(() => profileSnapshot().settings.brightness);
  const [runTapSounds] = useState(() => profileSnapshot().settings.tapSounds);

  /*
   * The hit-burst table — phase 9, milestone 2.
   *
   * One Reanimated shared value holding the run's live bursts, and one `spawn` to add to it. The
   * table lives in `EffectsLayer.tsx` rather than here so its type and its ring-buffer policy are
   * written once, beside the only thing that reads it; this route keeps one hook call and one
   * `spawn`, both inside machinery it already has.
   *
   * It is **not** frozen at mount like the three values above: a burst table is written once per
   * judged note, and a restart remounts `GameSession`, which recreates it — so the bursts clear
   * with the run for free.
   */
  const { bursts, spawn } = useBursts();

  /*
   * The break supernova's latch — phase 9, milestone 3.
   *
   * One shared value holding the **song time a break was last judged at** (`NaN` for "none yet"),
   * and the one write. Beside `useBursts` because it is the same shape of thing: a piece of the
   * effects layer's state whose type belongs next to its only reader, written once per judgement
   * from the effect below rather than per frame.
   *
   * A restart remounts `GameSession` (keyed on the song pair and the generation), so the latch
   * clears with the run — a second run cannot expand on the first run's hit.
   */
  const { breakJudgeMs, judgeBreak } = useBreakStar();

  /*
   * The breaks this run can charge the star for, computed once.
   *
   * `runSong` is `useRef(song).current` — frozen at mount — so this is three numbers for every
   * shipped chart, memoised only to give the layer a stable array identity: `EffectsLayer` is
   * `memo`-wrapped and a fresh array per render would defeat it on a route that re-renders every
   * frame.
   *
   * `runSong.notes` is the *resolved* list, with the chart and player offsets already applied, so
   * these are the same instants the sprites are drawn from and the judge tests against. Building it
   * from `song.chart.notes` instead would be the phase-6 offset trap again, one layer down.
   *
   * The anchor is the first break note's hoisted `target`, which `rows.ts` aims at `layout.centre`
   * for the run's own device width — the point `Playfield.tsx` draws the rim at, so the star and its
   * rim agree by construction rather than by two files agreeing on a number.
   */
  const breakTimesMs = useMemo(() => breakNoteTimesMs(runSong.notes), [runSong]);
  const breakAnchor = useMemo(() => breakStarAnchor(runSong.notes), [runSong]);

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
      /*
       * The lane state the run opens in and the window that makes it computable — fixed for the
       * run, like the note speed above.
       *
       * `openingLanes` is the chart's header set (`ChartHeader.lanes`, already normalised to
       * `LANE_ORDER` order by `parseChart`) and it is the lane model's **base set**, applied before
       * any arc settles. There is no per-time entry to copy and no count to lose: a set-shaped
       * header goes in, a `LaneSet` comes out, so the earlier stopgap's "lossy for a non-prefix
       * opening set" caveat is gone rather than worked around.
       *
       * The song's offset does **not** reach the lane state. It reaches the notes, through
       * `resolveSong` (chart `offsetMs` + the player's Offset setting summed into one shift), so a
       * run's arcs and folds are all in the same time base as its notes. Reading
       * `song.chart.offsetMs` here — or offsetting the opening set — would be the phase-6 plan's
       * risk 6: the notes would move with the player's Offset setting and the lanes would not. That
       * mistake typechecks and every test passes, because all sixteen committed charts ship
       * `offsetMs: 0`, so nothing but a device run would catch it regressing.
       *
       * `travelMs` is the note speed's flight time, read once at resolve time beside it. The
       * session needs it to compute each arc's spawn instant (and therefore its in-flux window);
       * passing the same value the resolver used is what keeps the notes a run draws and the lanes
       * it draws them on in step.
       *
       * `lanes` and `centre` are the device layout's, not the reference one: a fold re-derives
       * `target` from a lane, and the judge tests a touch against it.
       */
      openingLanes: laneSetOf(song.chart.lanes),
      travelMs: song.travelMs,
      lanes: layout.lanes,
      centre: layout.centre,
    }),
  );

  /**
   * The lane picture the playfield is drawn from — phase 4, milestone 4.
   *
   * Three props' worth of one derivation, memoised on `laneSignatureOf(state)`: the signature is a
   * complete description of the picture, so it changes exactly when the picture does — at an arc's
   * spawn, its release and its settle, at an arc's final Miss, and at a note's spawn and landing
   * (a lane's target becomes `solid` when a note is on its way) — and not on the ~60 frames a
   * second in between.
   *
   * That memo is **not** cosmetic. `state` moves every frame, so `lanePictureOf(state)` returns
   * three fresh values every frame, and `Playfield`'s own `memo` would then never bail out: six
   * rails × three strokes, the diamond and the six targets would be rebuilt sixty times a second,
   * which is the per-frame cost phase 9 removed. Passing this memo's fields is what keeps that
   * removed; `memoBoundaries.test.ts` asserts the call site passes them by identity so a defeat is
   * a red test rather than measured jank.
   *
   * `state` itself is deliberately not a dependency: it changes on every frame and would defeat the
   * memo entirely. That is safe precisely because the signature covers everything the picture is
   * built from — the lane model, the notes and the judgements — and `lanePictureOf` closes over the
   * state this render is drawing. `state.config` **is** a dependency because a restart reuses the
   * same object but a different run's lanes could otherwise be served stale.
   */
  const picture = useMemo(() => lanePictureOf(state), [laneSignatureOf(state), state.config]);

  /*
   * The holds the player is **actually holding**, as one shared value the note layer reads.
   *
   * A hold's body only greys once its start has been claimed, so the sprite needs a fact the clock
   * cannot give it: `state.openHolds`. It is written into a shared value rather than passed as a
   * prop because it changes at input speed while `NoteLayer`'s props must keep their identity for
   * its `memo` — one array, whose identity is stable for the run, mutated by a plain write from a
   * `useEffect` keyed on `state.openHolds` (which changes exactly when a hold opens, resolves, or is
   * settled by a pause).
   *
   * The list is the open holds' note indices, sorted so a re-render that writes the same set writes
   * the same array — `includes` is the only reader, so the order is not load-bearing, but a stable
   * array keeps a paused or idle frame from waking the UI runtime for nothing.
   */
  const heldHolds = useSharedValue<readonly number[]>([]);
  /*
   * The key is the joined indices, not the array: a fresh array is built every render, so the effect
   * would otherwise fire on every one of the route's ~60 frames a second for a set that has not
   * changed. The joined string moves exactly when the set does.
   */
  const heldKey = Object.keys(state.openHolds).join(',');
  useEffect(() => {
    heldHolds.value = heldKey === '' ? [] : heldKey.split(',').map(Number);
  }, [heldKey, heldHolds]);

  /** Why the run cannot proceed for a reason that is not a pause. */
  const [playbackFailed, setPlaybackFailed] = useState(false);

  /*
   * The diagnostics overlay, and the calibration pass it can run.
   *
   * `overlayOpen` is the panel; `calibrating` is the 30-second pass. They are separate because
   * the two need different overlays: the panel covers the playfield (the run is paused and there
   * is nothing to touch), while the pass must leave the playfield tappable so its touches go
   * through the real input pipeline. `DevOverlay` renders a slim strip in that second case.
   */
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [calibrating, setCalibrating] = useState(false);

  /*
   * Feed the reducer's own observations to the accumulator, one effect per concern.
   *
   * `lastJudgedTiming` is `undefined` after an auto-miss, so "nothing to report" and "a note was
   * judged at 0 ms" stay distinguishable. The effect is keyed on the object identity, which
   * changes exactly when `resolveNote` runs, so this fires once per judgement.
   *
   * `lateInputCount` is a running total in the reducer and a running total here, so it is handed
   * over on every change rather than incremented: an increment on a re-render would double-count.
   */
  const lastJudgedTiming = state.lastJudgedTiming;
  useEffect(() => {
    if (lastJudgedTiming === undefined) return;
    diagnostics.onJudged(lastJudgedTiming satisfies JudgedTimingSample);
  }, [diagnostics, lastJudgedTiming]);

  /*
   * One `judgement` event per judged note — **including auto-misses**.
   *
   * Keyed on `lastJudgedIndex`, not on `lastJudgedTiming`, and the difference is the whole reason
   * this is a second effect rather than an extension of the two above: `session.ts#resolveNote`
   * leaves `lastJudgedTiming` `undefined` for an auto-miss (there was no input to measure), so an
   * effect keyed on it would log only the notes the player claimed. A log that cannot say what was
   * *missed* is a log that cannot describe a run — and a miss is the single most interesting
   * judgement in phase 9's tuning work.
   *
   * `lastJudgedIndex` changes exactly when `resolveNote` finalises a note, which is once per
   * judgement, so the effect's dependency is the note identity rather than the timing object.
   * `timingMs` is spread conditionally: absent on a miss, which is `record.ts`'s shape for it.
   *
   * Nothing here touches `onSample`, `input()` or the worklet (decision 2): this runs after the
   * reducer has already decided, on the React thread, once per note. An Expert run is ~207 events,
   * which is the largest consumer of `EVENT_CAPACITY` and the reason `droppedEvents` exists.
   */
  const lastJudgedIndex = state.lastJudgedIndex;
  const lastJudgement = state.lastJudgement;

  /*
   * The newest state, for the judgement effect below.
   *
   * That effect must stay keyed on `lastJudgedIndex` — it fires once per judgement, which is what
   * makes an auto-miss loggable — while a burst needs the *folded* note and the instant it was
   * judged at. Reading those from the closure would mean depending on `state.notes` and
   * `state.songTimeMs`, and `songTimeMs` changes every frame: the effect would then append a
   * judgement event ~60 times a second instead of once per note. A ref keeps the effect's key the
   * note identity and the values it reads current, which is the same trade `statusRef` and
   * `clockStateRef` above make.
   */
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  /**
   * Fire one cue, if the player's toggle allows it — **the one place this route reads the setting**.
   *
   * Phase 9, milestone 6. Every haptic below goes through this, so "the toggle means something" is
   * one line of code with one reader rather than three call sites that each have to remember. The
   * decision itself is not here: `cues.ts#shouldFireHaptic` owns the strict `=== true` read (a
   * hand-edited save holding `'yes'` must not buzz), and {@link HapticCue} is a closed union so a
   * typo is a `typecheck` failure.
   *
   * # Read live, not frozen at mount — a conscious divergence from decision 6
   *
   * Note Speed, Offset, Background Brightness, Tap Sounds and SFX Volume are all resolved once at
   * run mount, because a value that changed mid-song would move notes under a thumb. Haptics is
   * not that: a feedback preference is not a gameplay knob, nothing about the run's arithmetic
   * depends on it, and `customization.tsx` (its equip tick) and `SfxHost.tsx` (its per-play gain)
   * both read their feedback settings live. So this joins *those* two rather than the run-frozen
   * group.
   *
   * Today the two choices are observationally identical — Settings is unreachable without leaving
   * the run — and that is exactly why it is written down: if `/pause` ever gains a Settings link,
   * reading once would freeze a toggle the player had just flipped.
   *
   * `null` is accepted because `hapticCueForNote` returns it for a miss and a bad (a note that was
   * not hit has nothing to confirm), so a call site can pass the lookup's result straight in.
   *
   * # Instrumented, because "never felt in the app" cannot be answered from the code (bug-fix pass)
   *
   * The wiring here reads correct end to end, so the reported "haptics worked in the spike but never
   * during the app" is a question for a device. Each cue therefore records which link it reached in
   * the diagnostics accumulator — `gated` when the toggle refused it, `fired` when it reached the
   * native call, `failed` when the call threw or rejected — and the long-press overlay prints the
   * three counts. That is instrumentation rather than a change: no threshold, no audio-session
   * edit, and no speculative "fix" for a cause nobody has measured. See
   * `docs/device-testing.md` §13.7 for the walk that reads it.
   */
  const fireCue = useCallback((cue: HapticCue | null) => {
    if (cue === null) return;
    if (!shouldFireHaptic(profileSnapshot().settings)) {
      diagnostics.observeHaptic('gated');
      return;
    }
    diagnostics.observeHaptic('fired');
    fireHaptic(cue, () => diagnostics.observeHaptic('failed'));
  }, [diagnostics]);

  useEffect(() => {
    if (lastJudgedIndex === undefined || lastJudgement === undefined) return;
    telemetry.append({
      ...telemetry.stamp(),
      kind: 'judgement',
      songId: state.config.songId,
      difficulty: state.config.difficulty,
      noteIndex: lastJudgedIndex,
      judgement: lastJudgement,
      ...(lastJudgedTiming === undefined ? {} : { timingMs: lastJudgedTiming.deltaMs }),
    });

    /*
     * The hit burst — phase 9, milestone 2, in this effect rather than a third judgement effect.
     *
     * Both halves are load-bearing:
     *
     * - **`state.notes`, not `state.config.notes`.** `config.notes` is the *authored* list;
     *   `state.notes` is the row-swipe-folded list the renderer draws and the judge tests against.
     *   After a missed row change the two differ by lane, so a burst built from the config would
     *   appear on a lane the note was never drawn on — the same silent mismatch `NoteLayer`'s
     *   header warns about, and invisible in a typecheck because both lists hold `NoteInstance`.
     * - **`state.songTimeMs`, not wall clock.** Burst lifetime is song time, so a pause freezes a
     *   burst for free and an effect cannot outlive the run that caused it.
     *
     * `burstFor` refuses a `miss` (nothing was hit, so nothing sparks) and a non-finite instant.
     * Two notes finalised in one frame spawn one burst, because this effect is keyed on the newest
     * index — accepted, and written down rather than left to be discovered.
     *
     * Nothing here touches `onSample`, `input()` or a worklet: this is a JS-thread write on the
     * effect that already fires once per judgement, and `useBursts`' `spawn` assigns a new array.
     */
    const judged = latestStateRef.current;
    const judgedNote = judged.notes[lastJudgedIndex];
    if (judgedNote !== undefined) {
      const burst = burstFor(judgedNote, lastJudgement, judged.songTimeMs);
      if (burst !== null) spawn(burst);

      /*
       * The break supernova's trigger — phase 9, milestone 3, in this effect for the burst's
       * reasons, and one line longer than it because there is one more refusal.
       *
       * Three guards, and each is a different fact:
       *
       * - **`judgedNote.type === 'break'`.** Only a break charges the star; every other note is
       *   `bursts.ts`'s business.
       * - **`lastJudgement !== 'miss'`.** A missed break must charge and withdraw — which is what
       *   the star does with no latch at all — and must never expand. Writing the instant on a
       *   miss would make `breakStarFrame` play the supernova for a break the player did not hit,
       *   which is feedback for something that did not happen.
       * - **`judged.songTimeMs` is finite.** A judgement cannot actually land at `NaN` (the reducer
       *   only finalises against a clock that has an anchor), but `judgeBreak` refuses it too, and
       *   the two refusals agreeing is what keeps a stalled clock from latching an instant no window
       *   can ever contain.
       *
       * The instant is `state.songTimeMs`, **song time and not wall clock**, for `burstFor`'s
       * reason: a pause freezes the expansion mid-flight, and an effect cannot outlive the run that
       * caused it. `latestStateRef` supplies it because this effect's key is the note identity.
       */
      if (judgedNote.type === 'break' && lastJudgement !== 'miss') {
        judgeBreak(judged.songTimeMs);
      }

      /*
       * The note cue — phase 9, milestone 6 — and **one call for all three note cues**.
       *
       * `hapticCueForNote` returns `flickTick` for a flick, `breakImpact` for a break and `tapHit`
       * for everything else, and `null` for a miss or a bad. So a break buzzes *here* and must not
       * be given a second `fireHaptic('breakImpact')` in the `judgeBreak` branch above: a break
       * would then feel two medium impacts for one note. That is the milestone's first risk, and
       * the only reason it is stated at the call site rather than in a comment somewhere above.
       *
       * The silence for a miss is **inherited, not re-implemented** — there is deliberately no
       * `lastJudgement !== 'miss'` guard of this kind here. `cues.ts` decides it, checks the
       * judgement before the note type (so a missed *break* is silent rather than a thud), and
       * `cues.test.ts` pins the whole 5 × 5 table. A second guard in this route would be a second
       * spelling of one rule, free to disagree.
       *
       * Two notes finalised in one frame fire **one** haptic, for the reason the burst above
       * documents: this effect is keyed on the newest index, so the earlier judgement of the pair
       * never reaches a call site. Accepted, written down, and carried to
       * `docs/device-testing.md` §13 rather than left to be discovered on the phone.
       */
      fireCue(hapticCueForNote(judgedNote.type, lastJudgement));
    }
    // One line, and it stays one line: `tapInstrumentation.test.ts` locates this array by
    // searching for `}, [lastJudged` after the judgement event literal, which is how it proves the
    // append is keyed on the note identity rather than on the timing object. Reformatting it is a
    // red test in a file this milestone does not own.
  }, [lastJudgedIndex, lastJudgement, lastJudgedTiming, state.config.songId, state.config.difficulty, spawn, judgeBreak, fireCue]);

  /*
   * The health-critical warning — phase 9, milestone 6.
   *
   * Its own effect, keyed on `state.health` (a primitive), against a ref of the previous value, and
   * **not** folded into the judgement effect above. Two reasons, and both are real:
   *
   * 1. `healthCriticalCrossed` asks "did the bar go from above 25 to at or below it", and that is a
   *    fact about the bar, not about a note. Health moves on an auto-miss, on a hold's settlement
   *    and on a heal, and the judgement effect's `lastJudgedIndex` guard returns early for several
   *    of those.
   * 2. Two notes in one frame update the bar twice and this effect sees the final value once — the
   *    right count for one crossing, where the judgement effect would have fired on the first
   *    note's intermediate health.
   *
   * **A pause can fire this**, if pausing settles an open hold into a miss that crosses the line.
   * That is left ungated on purpose: the player did just drop near death, and the run is about to
   * resume into it. It is a decision, not an accident — `pause()` settling a hold is `session.ts`'s
   * documented behaviour, and silence there would be the game declining to say what it just did.
   *
   * The ref starts at the run's initial health (full, through `start()`), so a run that began below
   * the line cannot fire on its first render: `healthCriticalCrossed` is `previous > threshold &&
   * next <= threshold`, and `previous === next` is no crossing.
   */
  const previousHealthRef = useRef(state.health);
  useEffect(() => {
    const previous = previousHealthRef.current;
    previousHealthRef.current = state.health;
    if (healthCriticalCrossed(previous, state.health)) fireCue('healthCritical');
  }, [state.health, fireCue]);

  /*
   * The note voices — one player per note **type**, created once per run.
   *
   * Five players now rather than three, because five note types each get their own voice
   * (`audio/noteVoice.ts`). The mapping is `NOTE_VOICES` in the registry: a
   * `Record<NoteType, AssetModule>`, so a sixth type added to `types.ts` is a `typecheck` failure
   * here rather than a note that plays nothing. `NOTE_VOICE_TYPES` is the iteration order — it is
   * the same closed tuple, typed, so this loop cannot walk a string key Metro could not resolve.
   *
   * `createAudioPlayer` **never releases itself** (`useSongClock.ts`), so the cleanup is the
   * load-bearing half and it is the same `try/catch` `shop-item.tsx` uses: a native media-services
   * reset can have taken a player already, and that must not throw out of an unmount.
   *
   * Created in one effect keyed on `runTapSounds`, which is itself frozen at mount — so in
   * practice this runs once per mounted run, and the dependency is there only to keep the
   * condition honest rather than to invite a re-run. The run is remounted by `Playable`'s
   * `generation` on a restart, so a restart re-reads the settings, which is decision 6's "once per
   * run" read at its natural boundary. Nothing is created when the player has Tap Sounds off:
   * five silent native players are five things to release for no sound, and flipping the setting
   * on takes a restart anyway.
   *
   * **A failed `createAudioPlayer` costs one voice, not the set.** The map is keyed by the voice
   * name and filled per iteration, so a break whose player could not be made leaves the other four
   * working and the play site finds `undefined` for that one voice. The alternative — an array
   * index — is what made the old code's failure mode "every later note is silent".
   *
   * **What this deliberately does not do**, because phase 9 owns it: per-lane pan, latency
   * compensation, and a gain envelope. Those are written down in the phase-6 plan's risk list
   * rather than half-built here, which is the same call `wireframe-mapping.md` records for the
   * game's other tunables. The *voice policy* is no longer on that list: the note type decides.
   */
  const notePlayers = useRef<Partial<Record<SfxName, AudioPlayer>>>({});
  useEffect(() => {
    if (!runTapSounds) return undefined;

    /*
     * The gain is `sfxVolume / 100`, read once — see `runBrightness` above. A non-finite value
     * reads as silence rather than as a blast, which is `shop-item.tsx`'s `sfxGain` rule.
     */
    const sfxVolume = profileSnapshot().settings.sfxVolume;
    const gain = Number.isFinite(sfxVolume) ? Math.min(1, Math.max(0, sfxVolume / 100)) : 0;

    const created: Partial<Record<SfxName, AudioPlayer>> = {};
    for (const type of NOTE_VOICE_TYPES) {
      // Keyed by the **voice**, not the type: the play site asks the policy for a `SfxName` and
      // indexes with it, so the map's key type has to be that name. Today the mapping is
      // one-to-one, so the two keyings would behave identically — but pinning the map to the thing
      // it is indexed by is what keeps them from disagreeing if two types ever share a file.
      const voice = noteVoiceFor(type);
      try {
        const player = createAudioPlayer(NOTE_VOICES[type]);
        player.volume = gain;
        created[voice] = player;
      } catch (error: unknown) {
        // A missing audio session must not cost the run: the notes still draw and judge, they
        // are just silent. The warn is the only trace, and it names what was lost.
        console.warn(`[lyra] the ${type} note voice (${voice}) could not be created`, error);
      }
    }
    notePlayers.current = created;

    return () => {
      notePlayers.current = {};
      for (const player of Object.values(created)) {
        if (player === undefined) continue;
        try {
          player.remove();
        } catch {
          // Already released — a native media-services reset can have taken it.
        }
      }
    };
  }, [runTapSounds]);

  /*
   * One voice per **claimed** note, chosen by the note's type.
   *
   * `lastJudgedTiming` is `undefined` after an auto-miss (`session.ts#resolveNote`'s
   * `inputTimeMs` rule), so this effect fires exactly when an input hit a note — which is what
   * "tap sounds" means. It is the same signal the diagnostics effect above reads, so the sound
   * and the timing sample cannot disagree about which note was just played.
   *
   * **`noteVoiceFor(type)` is the change, and the reason for it.** The old line read
   * `players[lastJudgedTiming.noteIndex % players.length]`: the pitch a player heard was a
   * function of how far into the chart the note was, so two taps could sound like two different
   * notes and a tap and a break could sound identical. Now the type decides, every time — a break
   * is the low voice in every run of every song, which is what makes the sound a *hint* rather
   * than decoration. `noteVoiceFor` takes no index, so a rotation cannot be reintroduced here
   * without changing its signature, and `noteVoice.test.ts` pins that.
   *
   * `seekTo(0)` first so a second note restarts the sample rather than finding it already at its
   * end; the promise is caught because a failed note sound must never cost the judgement that
   * caused it. A type whose player failed to create has no entry (`undefined`), and that is a
   * silent note rather than a crash — the same trade as the creation `try/catch` above.
   */
  useEffect(() => {
    if (lastJudgedTiming === undefined) return;
    const player = notePlayers.current[noteVoiceFor(lastJudgedTiming.type)];
    if (player === undefined) return;

    player
      .seekTo(0)
      .then(() => player.play())
      .catch((error: unknown) => {
        console.warn('[lyra] note voice did not play', error);
      });
  }, [lastJudgedTiming]);

  /*
   * The break charge's one-shot — phase 9, milestone 5.
   *
   * `activeBreakWindow` answers "which break, if any, is on screen right now", and it is the same
   * function `EffectsLayer` draws the star from, so the sound and the charge cannot disagree about
   * when a break is approaching. Its `breakAtMs` is a **number that changes once per break**, which
   * is what makes this safe to compute in the render body: the route re-renders every frame, and an
   * effect keyed on `state.songTimeMs` would fire the cue sixty times a second.
   *
   * Three properties, each load-bearing:
   *
   * - **The latch is written before the calibration check.** Ending a 30-second pass over a window
   *   that had already opened would otherwise replay the charge for a break that is long gone.
   * - **`calibrating` silences it.** The pass is the player measuring latency, not playing, and the
   *   run's reducer is not advancing — a charge cue there would be feedback for a break that is not
   *   moving.
   * - **No reset on the way down.** Nothing clears the latch when the window closes: the next window
   *   has a different `breakAtMs`, which is the only thing the comparison needs, and a restart
   *   remounts `GameSession` (keyed on the song pair and the generation), so a fresh run starts with
   *   an empty ref for free.
   *
   * `break-charge` is the one cue `sfx.ts` allows on `/game` — `ui-tick` is refused there, because a
   * menu tick under the song is a second voice under the judgement arithmetic.
   */
  const chargedAtMs = activeBreakWindow(breakTimesMs, state.songTimeMs)?.breakAtMs ?? null;
  const chargedRef = useRef<number | null>(null);
  useEffect(() => {
    if (chargedAtMs === null) return;
    if (chargedRef.current === chargedAtMs) return;
    chargedRef.current = chargedAtMs;
    if (calibrating) return;
    playUiSfx('break-charge');
  }, [chargedAtMs, calibrating]);

  useEffect(() => {
    diagnostics.observeLateMisses(state.lateInputCount);
  }, [diagnostics, state.lateInputCount]);


  /*
   * `clockState` is a render snapshot, so the tick needs the freshest one rather than the
   * closure's. A ref assigned during render is the cheapest correct way to hand it a value that
   * is current as of this render without making the tick effect depend on it (which would
   * restart the rAF loop on every status update).
   */
  const clockStateRef = useRef(clock.clockState);
  clockStateRef.current = clock.clockState;

  /*
   * Publish the run to the module store, from an effect rather than inside the `setState`
   * updater.
   *
   * Updaters must be pure — React may run one twice, and a store write inside one would
   * notify `/pause` mid-render. The store's snapshot is coarse, so this runs on every frame
   * and usually does nothing: `publish` notifies only when the status or the rounded health
   * actually changed.
   */
  useEffect(() => {
    publish(state, pauseReasonRef.current);
  }, [state]);

  /*
   * Forget the run when this screen goes away — but keep the result card.
   *
   * This is the exit that makes "exactly one `player.remove()`" true: leaving the route
   * unmounts this component, `useSongClock`'s cleanup releases the player once, and the
   * store stops advertising a run that no longer exists (so a later `/pause` shows its
   * refusal rather than a stale menu). The card is deliberately *not* cleared:
   * `clearRun` leaves it, because `/results` is about to read it.
   *
   * The card **is** cleared on the way in, and that is the other half of one rule: "exactly one
   * card" is a guarantee about a run, not about an app session. Without it a second song would find
   * the first song's card — and its reward — still in the slot, the handoff below would decline to
   * record, and the player would be left on a finished playfield. The unmount still leaves both
   * alone, for the reason above.
   *
   * `beginRun()` does the clearing and hands back **this run's token**. The token is what the
   * handoff passes to `recordResult`, so the slot is scoped to this run rather than to "whatever
   * arrived first" — the reported "the results screen only shows the first song's results" was a
   * second run whose handoff found the first run's card still in place and was refused as a
   * duplicate. With a token, a stale handoff is refused and this run's is always accepted, and the
   * clearing travels with the minting instead of depending on this effect having run.
   */
  const runTokenRef = useRef<number | null>(null);
  useEffect(() => {
    runTokenRef.current = beginRun();
    return clearRun;
  }, []);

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
        // Phase 9, milestone 7: record the cause so the store agrees with the card. The card
        // itself stays the in-screen `playback-failure` notice phase 3 wrote — there is no audio
        // position to resume from, so a pause menu would promise something the clock cannot
        // deliver — and this only makes the two consistent rather than adding a second surface.
        pauseReasonRef.current = 'playback-failed';
        setPlaybackFailed(true);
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
   * - **paused**: a paused run must not even *read* the clock, let alone advance. `advanceTo`
   *   already refuses a paused state, but the read itself is the hazard: `clock.timeAt`
   *   extrapolates at 1× through a silence and raises its own monotone mark, so a single read
   *   during a thirty-second pause would poison every later answer. The status check comes
   *   from a ref so the loop still does not depend on `state`.
   * - **re-acquiring**: for a moment after resume the anchor is still the pre-pause one, so the
   *   first read would be the pause length stale. `resumedAtRef` records the instant of the
   *   resume, and the tick waits until a status sample arrives *after* it — which is also when
   *   `useSongClock` re-anchors, so the wait is one status interval, not a fixed guess.
   */
  const readSongTimeRef = useRef(clock.readSongTimeMs);
  readSongTimeRef.current = clock.readSongTimeMs;

  /** The `performance.now()` instant of the last resume, or `null` when not re-acquiring. */
  const resumedAtRef = useRef<number | null>(null);
  const statusRef = useRef(state.status);
  statusRef.current = state.status;

  /**
   * Why the run is paused — phase 9, milestone 7.
   *
   * A ref rather than state, because it is not something this screen renders: it is published to
   * `sessionStore` with the coarse view (the publish effect below reads it) and `/pause` draws it.
   * A ref also keeps the effect graph still — a `useState` here would add a render for a value no
   * view on this screen reads.
   *
   * Set by `openPauseMenu` **before** the reducer is paused, so the `[state]`-keyed publish that
   * follows the pause already carries the reason and `/pause` never paints a blank line; cleared
   * by `resumeRun` and by `closeOverlay`, so a resumed run has no cause to give. `clearRun` on
   * unmount drops it with the snapshot, which is what makes a stale reason impossible.
   */
  const pauseReasonRef = useRef<PauseReason | null>(null);

  /*
   * Whether `/game` is the focused route, and a ref of it for the pause path.
   *
   * Declared here rather than beside the command effect that first needed it because
   * `openPauseMenu` (phase 9, milestone 7) needs the *ref*: `openPauseMenu` is a `useCallback` with
   * a stable dependency list, and closing over `isFocused` directly would rebuild it on every focus
   * change and re-run the stall effect that depends on it. The value is what decides whether a push
   * during an app-state transition will land — the whole idempotence story for a double `/pause` —
   * so it is read at call time from the ref.
   */
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;

  /*
   * A latch, because a stall does not end the moment the player resumes.
   *
   * Resuming restarts the audio, but the *anchor* stays as old as the stall until a fresh
   * status sample arrives — up to one status interval later. Without this latch the stall
   * effect below would fire again on the next render and re-open the menu the player just
   * dismissed. So one stall opens the menu once; the latch clears when the stall does, and the
   * next genuine stall re-arms it.
   */
  const stallHandledRef = useRef(false);

  useEffect(() => {
    let frame = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);

      if (statusRef.current === 'paused') return;

      const snapshot = clockStateRef.current;
      if (snapshot.anchor === null) return;

      // Re-acquiring: hold until the anchor's arrival time has passed the resume instant.
      // In `performance.now()`'s domain on both sides, so it is one honest comparison — and
      // it opens on the first sample after the resume, which is also the sample
      // `useSongClock` re-anchored on. `awaitFreshAnchor` holds the renderer's side of the
      // same rule; this holds the judge's.
      const resumedAt = resumedAtRef.current;
      if (resumedAt !== null) {
        if (snapshot.anchor.receivedAtMs <= resumedAt) return;
        resumedAtRef.current = null;
      }

      const nowMs = readSongTimeRef.current();
      setState(previous => advanceTo(previous, nowMs, Date.now()));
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
   * The consequence of pausing (rather than freezing) is that the audio is paused too: a
   * phone call that paused the session would otherwise resume mid-play with the player's
   * position recovered by the re-anchor below. The clock's 250 ms re-acquisition window is
   * what covers the gap, and the pause rule in the file header is what keeps it from being
   * charged to the picture.
   *
   * # It also measures its own lateness, which is the overload fix
   *
   * `setInterval` cannot fire while the JS thread is blocked, so the delay between two
   * heartbeats is exactly how long this process was not running. That number is subtracted from
   * the anchor's age in `isStalled`, because an age produced *by* the JS block is not evidence
   * about the audio — without it, a 1 s stall on a busy thread auto-paused a perfectly good run,
   * which is the watchdog punishing the player for the overload. `jsGapRef` is written here and
   * read in the render below, so the heartbeat that refreshes the age also supplies the
   * correction for it.
   */
  const [, setWatchdog] = useState(0);
  const jsGapRef = useRef(0);
  useEffect(() => {
    let previous = performance.now();
    const handle = setInterval(() => {
      const now = performance.now();
      // How late this beat was, beyond its own period: the JS thread's block, if any.
      jsGapRef.current = Math.max(0, now - previous - STALL_WATCHDOG_MS);
      previous = now;
      setWatchdog(previous => previous + 1);
    }, STALL_WATCHDOG_MS);
    return () => clearInterval(handle);
  }, []);

  const stalled = isStalled({
    anchorAgeMs: clock.clockState.anchorAgeMs,
    status: state.status,
    jsGapMs: jsGapRef.current,
  });

  /**
   * A touch, reduced.
   *
   * Two destinations, and which one depends on what the app is doing:
   *
   * - **A calibration pass**: every `down` is a tap on the beat, timed by the same pipeline that
   *   judges notes (the native timestamp converted by `mapping.ts`). Scoring it here rather
   *   than at a `Pressable` is the point of the whole mode — the offset is a correction to
   *   *judged* notes, so the thing calibrated has to be the path that judges them.
   * - **Otherwise**: the reducer, which is the only thing that decides what a touch means.
   *
   * The reducer is not called while calibrating. It is `paused`, so `input()` would record the
   * trail and judge nothing — but not calling it at all is the stronger statement, and it keeps
   * a calibration tap out of the trails the next real run would inherit.
   */
  const onSample = useCallback(
    (sample: Parameters<typeof input>[1]) => {
      if (calibrating) {
        if (sample.phase === 'down') diagnostics.addCalibrationTap(sample.timeMs);
        return;
      }
      setState(previous => input(previous, sample, Date.now()));
    },
    [calibrating, diagnostics],
  );

  /* ---------------------------------------------------------------------- */
  /* Pause, resume, restart, quit                                            */
  /* ---------------------------------------------------------------------- */

  /**
   * Pause the run: the reducer first, then the audio.
   *
   * That order is deliberate. `pause(state)` is what settles an open hold and puts the run in
   * `paused`, and the tick's gate reads the status — so pausing the *reducer* first means the
   * very next frame already refuses to read the clock, and no frame can read it between the
   * two calls. Pausing the audio second keeps the song where the picture is.
   *
   * `player.pause()` is wrapped because a native media-services reset can leave the player in
   * a state that throws; a thrown pause would take the menu with it, and the reducer is
   * already paused by then, so the run is safe either way.
   */
  const pauseRun = useCallback(() => {
    setState(previous => pause(previous));
    try {
      clock.player.pause();
    } catch (error) {
      console.warn('[lyra] could not pause audio', error);
    }
  }, [clock.player]);

  /**
   * Resume: the mirror, in the opposite order.
   *
   * The audio starts first, then the reducer returns to `playing`, then `awaitFreshAnchor`
   * closes *both* gates — the renderer's (a worklet-held shared value) and the tick's
   * (`resumedAtRef`). Closing them before `play()` would be wrong: the gate's whole job is to
   * wait for a sample that only exists once the audio is running again.
   *
   * `awaitFreshAnchor` is called with the same `performance.now()` the gate will compare
   * against, so "newer than this instant" means exactly what it says.
   */
  const resumeRun = useCallback(() => {
    // Keep the stall latch closed: the anchor is still stale at this instant, and the stall
    // guard must not read its own age as a fresh stall a frame later. It reopens when
    // `stalled` goes false, i.e. when a new status sample lands.
    stallHandledRef.current = true;
    resumedAtRef.current = performance.now();
    // Phase 9, milestone 7: a resumed run has no reason to give, so the card cannot keep saying why
    // the *previous* pause happened if this run is paused again before the next publish.
    pauseReasonRef.current = null;
    try {
      clock.player.play();
    } catch (error) {
      console.warn('[lyra] could not resume audio', error);
    }
    clock.awaitFreshAnchor();
    setState(previous => resume(previous));
  }, [clock]);

  /**
   * Whether the overlay or a calibration pass is what paused the run, so closing resumes only a
   * run this screen froze — never one the player paused deliberately.
   */
  const overlayPausedRunRef = useRef(false);

  /**
   * Close the panel, resuming the run through `resumeRun` — milestone 7's single re-anchoring
   * path, not a second one. That matters more here than anywhere else: the panel can be open for
   * a minute while a report is read, and the naive `player.play()` would leave the run to
   * extrapolate across the whole of it. `resumeRun` is what closes the tick's gate and the
   * renderer's on the first post-resume sample.
   *
   * A run that was already over (`cleared`/`failed`) is not resumed: the panel is reachable then
   * — a person may want to copy the report at the end — but there is nothing to resume.
   */
  const closeOverlay = useCallback(() => {
    setOverlayOpen(false);
    setCalibrating(false);

    const wasPausedByUs = overlayPausedRunRef.current;
    overlayPausedRunRef.current = false;
    if (!wasPausedByUs) return;
    if (statusRef.current !== 'paused') return;
    // Phase 9, milestone 7: closing the panel resumes through `resumeRun`, which clears the reason.
    // Without the clear, a backgrounding *while the panel was open* would leave a reason behind and
    // the next pause would explain itself with the wrong cause.
    resumeRun();
  }, [resumeRun]);

  /**
   * Open or close the overlay — the pause button's long press.
   *
   * Opening **pauses the run and the audio**, so the person can read the panel and set the
   * gesture verdicts while the song is not running on underneath, and so the numbers freeze at
   * the moment they asked to look.
   */
  const toggleOverlay = useCallback(() => {
    if (overlayOpen) {
      closeOverlay();
      return;
    }

    setOverlayOpen(true);
    setCalibrating(false);
    if (statusRef.current === 'playing' || statusRef.current === 'countdown') {
      overlayPausedRunRef.current = true;
      pauseRun();
    }
  }, [overlayOpen, closeOverlay, pauseRun]);

  /**
   * Start a calibration pass: pause the reducer, play the audio, tap on the beat.
   *
   * The reducer stays `paused` and that is the whole trick — `input()` judges nothing while
   * paused and `advanceTo` skips a paused run, so **no chart is needed and no note can be
   * missed** while a pass runs. The audio plays (it is what the person taps along to), and the
   * accumulator scores each tap against the song's own beat grid.
   *
   * The pass starts at the song's current position rather than seeking to 0: the person pressed
   * the button where the song happened to be, and re-seeking would cost the audio session the
   * re-acquisition the clock handles but which there is no reason to incur.
   */
  const startCalibration = useCallback(() => {
    const startSongMs = clock.readSongTimeMs();
    diagnostics.startCalibration({
      beatMs: beatMsFor(song.meta.schema),
      maxDistanceMs: judgementWindowsFor(song.difficulty).bad,
      startSongMs,
    });
    setCalibrating(true);
    setState(current => pause(current));
    overlayPausedRunRef.current = true;
    try {
      clock.player.play();
    } catch (error) {
      console.warn('[lyra] could not start audio for calibration', error);
    }
  }, [clock.player, clock.readSongTimeMs, diagnostics, song.difficulty, song.meta.schema]);

  /**
   * End a pass and fall back into the panel: the measurement is frozen so it can be read and
   * copied, and the audio stops with the run it was playing over. Resuming is the panel's job,
   * through `closeOverlay`.
   */
  const stopCalibration = useCallback(() => {
    diagnostics.stopCalibration(clock.readSongTimeMs());
    setCalibrating(false);
    setOverlayOpen(true);
    try {
      clock.player.pause();
    } catch (error) {
      console.warn('[lyra] could not pause audio after calibration', error);
    }
  }, [clock.player, clock.readSongTimeMs, diagnostics]);

  /**
   * Open the pause menu: pause first, then navigate — with the cause on the card.
   *
   * Pausing the reducer before the push is what makes the menu honest — the run is already
   * frozen when the modal fades in, so there is no frame where the player reads a paused menu
   * over a song still playing.
   *
   * `reason` is required rather than defaulted: every caller knows why it is pausing, and a
   * default would let a new call site reach the push with a blank line on the card. It is recorded
   * **before** `pauseRun`, so the `[state]`-keyed publish that the pause triggers already carries
   * it — the card's first paint has the words, rather than showing an empty line for a frame.
   *
   * # Why this is the only push, and the guard that makes it safe
   *
   * iOS delivers `active → inactive → background`, and React may not have re-rendered between the
   * two events, so `statusRef.current` can still read `'playing'` on the second one. `pause()` is
   * idempotent; `router.push` is not. `isFocusedRef` is the guard: a push that succeeded makes
   * `/game` unfocused, so the second event's push is dropped, and a push dropped because the app
   * was `inactive` leaves `/game` focused so the return-path repair below can make it. One menu,
   * either way.
   */
  const openPauseMenu = useCallback(
    (reason: PauseReason) => {
      // A finished run has nothing to pause: `pause()` is a no-op on it, and the handoff effect is
      // already on its way to `/results`.
      if (statusRef.current === 'cleared' || statusRef.current === 'failed') return;
      pauseReasonRef.current = reason;
      pauseRun();
      if (isFocusedRef.current) router.push('/pause');
    },
    [pauseRun],
  );

  /*
   * The HUD's short press, as a **stable** callback.
   *
   * `Hud` is `memo`ed (it was rebuilt on all ~60 renders a second, and the memo is what stops
   * that), so an inline `() => openPauseMenu('player-pause')` at the call site handed it a fresh
   * function every frame and the memo never once bailed out. This is that same arrow, hoisted and
   * memoised: the behaviour is identical — `openPauseMenu` with the player's reason, which pauses,
   * records the reason and pushes `/pause` — and the identity is now tied to `openPauseMenu`
   * rather than to the render.
   */
  const pauseFromHud = useCallback(() => openPauseMenu('player-pause'), [openPauseMenu]);

  /*
   * The app-state listener — phase 9, milestone 7.
   *
   * The whole hazard is in `interruptions.ts`'s header (a monotone `songTime` extrapolates a
   * backgrounding, and no later sample can undo the jump), so this effect exists to give the
   * decision somewhere to act. It is deliberately thin: `interruptionFor` decides, and this only
   * carries out what it says.
   *
   * # Three details that are each load-bearing
   *
   * - **`previousAppState` is tracked here, not asked of the device.** `AppState`'s change event
   *   delivers only the new status (React Native's handler passes the old one too, but it is
   *   deprecated and `SaveHost.tsx` already ignores it), so the transition has to be remembered.
   *   The ref is seeded from `AppState.currentState`, which is the only way the *first* event after
   *   a mount can be classified — a listener that started at `'active'` would treat the initial
   *   `unknown → active` as a return from somewhere.
   * - **One subscription, removed on cleanup.** React 19's double-invoked effect in development
   *   would otherwise leave two listeners, and two listeners mean two pauses and two pushes on one
   *   call banner. `SaveHost.tsx`'s adapter is the same shape for the same reason.
   * - **`openPauseMenu` pauses through `pauseRun`.** Not `clock.player.pause()` directly: a native
   *   media-services reset can make the call throw, and `pauseRun` already wraps it — a throw in
   *   this listener would take the listener with it and leave the run playing through the call.
   *
   * # `awaitFreshAnchor` here is not redundant with `resumeRun`'s
   *
   * This closes the renderer's gate at the *pause* instant. Without it, the worklet's frames between
   * this transition and the player's Resume tap would each extrapolate from the still-frozen anchor
   * across the whole gap — the exact monotone jump the pause is for — so the gate has to close now,
   * not when the player comes back. `resumeRun` then closes it again with the resume's own instant;
   * both calls are correct and neither replaces the other.
   *
   * # The return-path repair, which is presentation and not a resume
   *
   * A push issued while the app is `inactive` can be dropped by the navigator, which would leave the
   * run paused with no card — the "stray pause" this milestone exists to remove. So on a transition
   * **into `active`**, if the run is paused, has a reason, and this screen is still focused, the push
   * is re-issued. `isFocused` is the whole idempotence story: a push that succeeded made `/game`
   * unfocused, so the repair does nothing; a dropped push left it focused, so the repair lands. The
   * decision table still returns `ignore` for every return (`interruptions.test.ts` pins it) — this
   * opens a card, it never resumes the run.
   */
  const awaitFreshAnchorRef = useRef(clock.awaitFreshAnchor);
  awaitFreshAnchorRef.current = clock.awaitFreshAnchor;

  useEffect(() => {
    let previousAppState: InterruptionAppState = appStateOf(AppState.currentState);

    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      const next: InterruptionAppState = appStateOf(nextAppState);
      const decision = interruptionFor({
        previousAppState,
        nextAppState: next,
        runStatus: statusRef.current,
      });
      previousAppState = next;

      if (decision.action === 'pause') {
        awaitFreshAnchorRef.current();
        openPauseMenu(decision.reason);
        return;
      }

      if (decision.action === 'refuse' || next !== 'active') return;

      // Back in front: re-open the card a dropped push failed to show. See the header above for why
      // this cannot double a successful push and why it is not a resume.
      if (statusRef.current === 'paused' && pauseReasonRef.current !== null && isFocusedRef.current) {
        router.push('/pause');
      }
    });

    return () => subscription.remove();
  }, [openPauseMenu]);

  /*
   * A stall auto-opens the pause menu — phase-3 plan risk 8, and milestone 7's replacement for
   * milestone 6's in-screen notice.
   *
   * Why this is not a line in the watchdog: `stalled` is derived from a render-time snapshot, so
   * the reaction belongs in an effect that can compare the current state to the latch.
   *
   * `isStalled` is only ever true for a `playing` run, so a `cleared`/`failed` run cannot reach
   * this; `openPauseMenu`'s own guard is the belt to that brace.
   */
  useEffect(() => {
    /*
     * The gate that makes the overlay reachable at all — phase-3 plan risk, milestone 8.
     *
     * Opening the overlay pauses the audio, and `useSongClock` stops ingesting while the player
     * is not playing (`status.playing` is false), so `anchorAgeMs` grows past the 1 s threshold
     * and `isStalled` would report a stall. Without this guard, opening the overlay would drop
     * the "PAUSED — AUDIO STALLED" interruption card over the overlay itself, latch the notice,
     * and the panel would be unusable within a second of being opened.
     *
     * `isStalled` itself is not weakened: a real stall while playing is exactly what it is for.
     * It is the *interpretation* of a deliberately paused session that is wrong here, so the
     * suppression lives at the one place that interpretation is made.
     */
    if (overlayOpen || calibrating) {
      stallHandledRef.current = false;
      return;
    }
    if (!stalled) {
      stallHandledRef.current = false;
      return;
    }
    if (stallHandledRef.current) return;
    stallHandledRef.current = true;

    openPauseMenu('audio-stall');
  }, [stalled, openPauseMenu, overlayOpen, calibrating]);

  /**
   * Stop this run's audio — **the one statement every exit uses before it leaves or remounts**.
   *
   * Three exits need it, and the bug-fix pass's report is what happens when one of them does not
   * have it: the in-song **restart** button went straight to `onRestart`, which bumps
   * `Playable`'s generation and remounts `GameSession` — so for the window between that bump and
   * the old mount's cleanup **two `expo-audio` players are live at once**, the old one still
   * playing the song from where it was and the new one starting it again from zero. On iOS two
   * players racing over one `doNotMix` session is an audio-session conflict that surfaces as a
   * native abort, and this route's exits were the only thing that could produce one — which is
   * why the reported "the app crashes whenever a song gets played" pointed here rather than at the
   * reducer (60 seeded play-throughs, holds and pauses included, never throw).
   *
   * Factored rather than repeated because the three call sites previously each wrote their own
   * `try { player.pause() } catch {}`: `leaveToSelect` (quit, and the in-song back), the pause
   * menu's restart, and the in-song restart. Two copies of one statement are two chances to
   * forget it, which is exactly the defect this replaces.
   *
   * A failure is swallowed: the unmount (or the remount) still releases the player, so a pause
   * that throws changes nothing about the outcome — only about how long the old audio lasts. A
   * native media-services reset can leave the player in a state that throws, and a throw here
   * would take a navigation with it.
   */
  const stopAudio = useCallback(() => {
    try {
      clock.player.pause();
    } catch {
      // The unmount (or the remount's cleanup) is what releases the player.
    }
  }, [clock.player]);

  /**
   * Leave for Song Select, stopping the audio first.
   *
   * The in-song **back** control and the playback-failure card both use this, and so does the
   * pause menu's Quit (`quitRun` below). Before the bug-fix pass, back only cleared the priming
   * flag — which re-drew the "tap to start" card and left the old audio running underneath it,
   * the reported "the back button brings you to the screen where it waits for you to tap to
   * start". Song Select is where the run came from and where a player who backs out wants to be.
   *
   * Pausing before the `replace` is the same ordering `quitRun` already uses, and for the same
   * reason: the unmount releases the player, but release is not the same instant as the
   * navigation, and a song still audible over the next screen is exactly the reported defect.
   */
  const leaveToSelect = useCallback(() => {
    stopAudio();
    router.replace('/select');
  }, [stopAudio]);

  /**
   * Restart the run — **the one path both restart controls take**.
   *
   * The pause menu's Restart and the in-song `restart` button used to reach `onRestart` by
   * different routes: the first paused the player, the second did not. That was the whole of the
   * two-live-players window `stopAudio` documents, and it is why this exists rather than the two
   * call sites being left to agree.
   */
  const restartRun = useCallback(() => {
    stopAudio();
    onRestart();
  }, [stopAudio, onRestart]);

  /**
   * Leave the screen entirely — the Quit path.
   *
   * `endSession('quit')` produces no card by rule, so there is nothing to publish; all this
   * needs is to stop the audio and replace the gameplay screen.
   *
   * # Why this is a `replace` and not a `dismissTo`
   *
   * `/pause` is a `transparentModal` *above* `/game`, so a `replace` issued while it is up
   * swaps the **modal** for `/select` and leaves `/game` mounted — with its audio — underneath,
   * which is the one outcome the milestone forbids. `router.dismissTo` is no help either: its
   * documented behaviour when the target is not in the history is to *replace the current
   * screen*, i.e. the modal again.
   *
   * So `/pause` pops **itself** and this replaces `/game` itself, once it has focus — see the
   * command effect below for why the focus gate is what makes that one navigation per screen.
   * `/game` therefore unmounts exactly once, which is what releases the player.
   */
  const quitRun = useCallback(
    (ended: ReturnType<typeof endSession>) => {
      if (ended.next !== 'select') return;
      leaveToSelect();
    },
    [leaveToSelect],
  );

  /**
   * Take the pause menu's command, once, and only once this screen has focus again.
   *
   * `/pause` records the request (`issue`) and pops **itself**; this screen then applies the
   * command. The split is what keeps "no double navigation" true without depending on how two
   * dispatches from different screens interleave inside React Navigation:
   *
   * - **`/pause` pops, this screen navigates.** Each screen performs exactly one navigation per
   *   action, and the only screen that navigates to a destination is the one that owns the run.
   *   A `replace` issued *from* the modal would target the modal and leave `/game` mounted with
   *   its audio alive — the one outcome the milestone forbids. `dismissTo` does not help: when
   *   the target is not in the history its documented behaviour is to replace the current
   *   screen, i.e. the modal again.
   * - **`useIsFocused` is the gate.** Taking the command the instant it is issued could run a
   *   `replace` while the modal is still on top, which is the same bug in a different order. So
   *   the effect returns early until `/game` is focused, which is precisely when the modal has
   *   finished dismissing and `/game` is the screen a `replace` will act on.
   * - **`take()` consumes.** The command runs once and the slot empties, so no latch is needed —
   *   and a later command in the same run still works.
   */
  const pendingCommand = useSyncExternalStore(subscribe, pending, pending);

  useEffect(() => {
    if (!isFocused) return;

    const command = pendingCommand === null ? null : take();
    if (command === null) return;

    if (command === 'resume') {
      resumeRun();
      return;
    }

    if (command === 'restart') {
      const ended = endSession(state, 'restart');
      /*
       * The remount (not a seek) is the restart: a new player seeks to 0 in its start effect,
       * and the old one is released by the *old* mount's cleanup — which is the one
       * `player.remove()` this milestone is allowed. `ended.next` is what says the destination
       * is a remount rather than a route, so that decision stays in `session.ts`.
       *
       * `restartRun` stops the old player **before** the remount, through the same helper the
       * in-song restart uses. Release is not the same instant as the new mount's `play()`, so
       * without that pause there is a window with two live players over one audio session — see
       * `stopAudio`.
       */
      if (ended.next === 'game') restartRun();
      return;
    }

    quitRun(endSession(state, 'quit'));
  }, [isFocused, pendingCommand, state, resumeRun, restartRun, quitRun]);

  /*
   * The results handoff.
   *
   * Two triggers, and both are the milestone's: a `failed` run hands over **immediately**
   * (there is nothing left to watch), and a `cleared` run hands over once the outro window has
   * elapsed — `showOutroCard` is true from the last note to the end of the song, so the card is
   * on screen for the tail and the handoff happens at `outroWindow.endMs`.
   *
   * Exactly once, and that has three guards on purpose. `recordResult` keeps the first card, so a
   * second handoff cannot overwrite what the player is reading; `handoffRef` stops this effect
   * from navigating twice; and `completeRun`'s remembered `finishedAtMs` stops a second *award*
   * if anything ever reaches it from elsewhere. The card slot is cleared at mount, so "already
   * recorded" here can only mean this run.
   *
   * The award lands **before** the navigation, which is what makes the payout unlosable: closing
   * Results, or force-quitting on Rewards, cannot discard coins that are already in the profile,
   * and re-entering `/rewards` reads the recorded reward rather than paying again.
   */
  const handoffRef = useRef(false);
  const outroElapsed =
    state.status === 'cleared' && state.songTimeMs >= song.outroWindow.endMs;

  useEffect(() => {
    if (handoffRef.current) return;
    const ready = state.status === 'failed' || outroElapsed;
    if (!ready) return;

    const ended = endSession(state, 'handoff', Date.now());
    if (ended.result === null) return;

    if (!recordResult(ended.result, runTokenRef.current ?? undefined)) return;
    handoffRef.current = true;
    // The reward is hoisted so the run's own income can be logged beside the award it was paid
    // from: `RunEntry.coins` is `RunReward.coinsFromRun` (the run's own income, not the mission
    // payout), so the array and the event describe one run identically.
    const reward = completeRun(ended.result);
    recordReward(reward);

    /*
     * Full Combo's success notification — phase 9, milestone 6, in the handoff because the stamp
     * only exists once the run has ended.
     *
     * **`allPerfect` earns it too**, and that is a decision the plan left open. `stampFor` returns
     * `allPerfect` whenever every note is Perfect, `fullCombo` for no Miss and no Bad — so an
     * `allPerfect` run *is* a full combo and strictly better, and a success cue that fell silent on
     * the better result is a bug a player would notice on the first one they earned. `clear` and
     * `failed` are silent: the first claims nothing and the second is not a success.
     *
     * The stamp is read here rather than re-derived from the counts, so this cannot disagree with
     * the word Results is about to draw. Placed after `recordReward`, inside the `handoffRef`
     * guard, so one run yields one buzz.
     */
    if (ended.result.stamp === 'fullCombo' || ended.result.stamp === 'allPerfect') {
      fireCue('fullCombo');
    }

    /*
     * Task 1's evidence, and the export's "gameplay results".
     *
     * `recordRun` writes the document's `runs` entry **and** the `run` event in one update, which
     * is why it is this call rather than an `append` of a hand-built event: the two halves cannot
     * disagree about a run that has happened. It sits exactly here — after `recordResult`'s guard,
     * inside the `handoffRef` guard — so one run yields one event, and a re-render or a second
     * handoff attempt cannot log it twice.
     */
    telemetry.recordRun({ result: ended.result, coins: reward.coinsFromRun });
    stopAudio();
    router.replace('/results');
  }, [state, outroElapsed, stopAudio, fireCue]);

  /*
   * The countdown's word, read off the **renderer's** clock rather than the judge's.
   *
   * Two defects are fixed by this being here rather than at render time:
   *
   * 1. **Skipped numerals.** `state.songTimeMs` only moves when the JS tick runs, and the label
   *    used to be derived from it *during render*. A 400 ms catch-up frame therefore moved song
   *    time straight past a 375 ms step and the numeral was never drawn. `clock.songTime` is
   *    written every frame by a `useFrameCallback` worklet on the UI runtime, so it keeps
   *    advancing while the JS thread is stalled, and a reaction on it sees every frame.
   * 2. **A `SONG` that never left.** `countdownWordIndexAt` clamps to the last word for every
   *    instant past the window, so the old unconditional render put a 96 pt `SONG` over the
   *    playfield's centre — the break target — for the whole song. `countdownWordFor` gates it on
   *    the run still counting in.
   *
   * The hop is `runOnJS` only when the *index* changes, so this costs four state updates per run
   * instead of sixty a second. The window's two numbers are captured by value (they are
   * primitives, and the reaction is rebuilt if they ever change) — a worklet cannot read a ref's
   * `.current` reliably, because a captured ref is a copy.
   */
  const countdownStartMs = song.countdownWindow.startMs;
  const countdownEndMs = song.countdownWindow.endMs;
  const [countdownIndex, setCountdownIndex] = useState(-1);

  useAnimatedReaction(
    () => countdownWordIndexAt(clock.songTime.value, countdownStartMs, countdownEndMs),
    (index, previous) => {
      if (index !== previous) runOnJS(setCountdownIndex)(index);
    },
    [countdownStartMs, countdownEndMs],
  );

  /*
   * The card's fade, from the **same** clock as its word — the third defect this block fixes.
   *
   * It used to be `countdownProgress(state.songTimeMs, …)`, read during render from the judge's
   * clock while the word came from the renderer's. Those are two independent timelines that can
   * differ by tens of milliseconds (`clockSync.ts` bounds the difference; it does not remove it),
   * so the card's opacity and its text were computed from different instants — invisible in a
   * still, a shimmer on a device under load. `countdownProgressAt` is a worklet, so this reads the
   * shared value on the UI runtime and never goes through the JS tick at all, exactly as the word's
   * reaction does.
   */
  const countdownFadeStyle = useAnimatedStyle(
    () => ({
      opacity: 1 - countdownProgressAt(clock.songTime.value, countdownStartMs, countdownEndMs) * 0.35,
    }),
    [clock.songTime, countdownStartMs, countdownEndMs],
  );

  /*
   * The pre-roll's overrun — the run that never leaves `countdown`.
   *
   * `countdown` was the one status with no exit the run could force: leaving it happens only inside
   * `advanceTo`, which only the route's tick calls, and the tick returns early when the clock has
   * no anchor. A `play()` that resolves but never produces a status sample lands exactly there, and
   * the consequences are the whole report — `input()` used to discard every tap, expiry never ran
   * (so nothing was charged as a Miss), and the clamped `SONG` stayed up for the whole song.
   *
   * `countdown.ts#isCountdownOverrun` decides; this only acts on it, and the two branches are the
   * two distinct failures:
   *
   * - **The clock has an anchor.** The reducer is merely behind (a starved tick, a long block):
   *   advance it once, which is precisely what a normal tick does and carries no new semantics.
   * - **The clock has no anchor.** This is the playback failure. `seekTo`/`play()` resolved and
   *   then the platform never reported a position, so there is no song time to advance to at all;
   *   the in-screen `AUDIO DID NOT START` notice is the honest card, and it already exists.
   *
   * The wall clock is what makes this measurable: song time is *what is stuck* in this failure, so
   * the elapsed time is read from `performance.now()` and held in a ref, set when the run enters
   * `countdown`. A restart remounts this component, so the ref cannot carry across runs.
   */
  const countdownEnteredAtRef = useRef<number | null>(null);
  if (state.status === 'countdown' && countdownEnteredAtRef.current === null) {
    countdownEnteredAtRef.current = performance.now();
  }

  /**
   * How long the run has been counting in, in wall-clock ms — or `NaN` before it ever did.
   *
   * One reading, used by both the recovery below and the label's gate, so the two cannot disagree
   * about whether the pre-roll has overrun.
   */
  const countdownElapsedMs =
    countdownEnteredAtRef.current === null ? Number.NaN : performance.now() - countdownEnteredAtRef.current;

  const countdownOverrun = isCountdownOverrun({
    status: state.status,
    countdownEndMs,
    elapsedMs: countdownElapsedMs,
  });

  /**
   * One recovery per run: a status that stays stuck after a recovery must not re-fire the effect on
   * every render it causes. Cleared by the component remounting, which is what ends a run.
   */
  const countdownRecoveredRef = useRef(false);
  useEffect(() => {
    if (!countdownOverrun || countdownRecoveredRef.current || playbackFailed) return;
    countdownRecoveredRef.current = true;

    /*
     * The clock is read through refs rather than the closure, for the reason the tick's own comment
     * gives: `useSongClock` returns a fresh object every render, so a `[clock]` dependency would
     * re-run this effect on all ~60 renders a second — the exact cost that comment exists to avoid.
     * `clockStateRef` and `readSongTimeRef` are already kept current for the tick.
     */
    if (clockStateRef.current.anchor === null) {
      console.warn('[lyra] the pre-roll overran with no clock anchor; playback never reported a position');
      pauseReasonRef.current = 'playback-failed';
      setPlaybackFailed(true);
      return;
    }

    // The clock can answer, so the reducer is what fell behind. One ordinary tick, at the clock's
    // own position — the same call the animation frame makes, so this adds no state semantics.
    const nowMs = readSongTimeRef.current();
    setState(previous => advanceTo(previous, nowMs, Date.now()));
  }, [countdownOverrun, playbackFailed]);

  /*
   * A stuck pre-roll draws **no** label, whatever the status says — the second, independent bound.
   *
   * Gating on the status alone cannot stop a `SONG` that is stuck, because the stuck thing *is* the
   * status. Passing the overrun in means a run whose transition never landed shows no word rather
   * than a 96 pt `SONG` over the playfield's centre, which is also where a break is judged.
   */
  const countdownWord = countdownWordFor(state.status, countdownIndex, {
    status: state.status,
    countdownEndMs,
    elapsedMs: countdownElapsedMs,
  });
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
       * The canvas at the stage's exact size — which, because the stage asks for the safe
       * area's own aspect, is now the whole safe area rather than a 16:10 rectangle inside
       * it. One `scale` group maps design px to stage px, and nothing inside the canvas deals
       * in stage coordinates. That is the same trick the probe used, and it is what keeps every
       * number in `geometry.ts` and `layout.ts` a design-px number.
       *
       * The playfield's own rect is `metrics.canvas` — as wide as the device — not
       * `DESIGN_CANVAS`. Using the wireframe canvas here is what would leave a 400 px band of
       * nothing on each side of the art: `fit="cover"` would bleed correctly but the lanes,
       * diamond and targets would still be built for 1600.
       */}
      <Canvas style={{ width: metrics.stageWidth, height: metrics.stageHeight }}>
        <Group transform={[{ scale: metrics.scale }]}>
          <Playfield
            background={BACKGROUNDS[song.songId]}
            brightness={runBrightness}
            layout={layout}
            /*
             * The player's lane **set** and its target states, from the session — not the chart's.
             * These differ exactly when an arc was missed or has not settled yet, and the picture
             * must show the lanes the player actually has, because those are the lanes the judge
             * will test a touch against.
             *
             * A set rather than a count: a lane set is not a prefix of `LANE_ORDER` as soon as one
             * arc closes a lane while another opens one, so a count could only be sliced into a
             * prefix and would draw the wrong lanes. `targets` is the *second* derivation and is
             * drawn over all six lanes, because §4.4 keeps a target alive after its rail is gone.
             *
             * All three come off `picture`, memoised on the signature — see its declaration.
             */
            liveLanes={picture.live}
            fluxLanes={picture.flux}
            targets={picture.targets}
            palette={SONG_PALETTE[song.songId]}
          />
          {/*
           * While calibrating there is no chart, so no notes are drawn. The playfield's
           * background, lanes and corner targets stay — they are the tap target — and a note
           * flying past unjudged would read as a missed note the player was never meant to hit.
           */}
          {calibrating ? null : (
            <>
              {/*
               * The lane-change arcs — phase 4, milestone 5 — **between** the playfield and the
               * notes, which is also the picture's z-order: an arc is playfield furniture and a note
               * flies over it.
               *
               * A sibling of `<Playfield>` rather than a prop into it, for `<EffectsLayer>`'s reason:
               * that file's scope guard forbids a clock read inside the static art. In this branch
               * with the notes for their reason too — a calibration pass has no chart, so there is no
               * arc to draw. `arcs` is the memoised picture's own field, so the layer's `memo` holds
               * across the route's ~60 renders a second; the frame is the atlas's frozen entry for
               * the run's skin (`frameFor` returns the same object every time), which is why the run's
               * skin is not passed here as a second `skin=` — see the layer's header.
               */}
              <LaneChanges
                arcs={picture.arcs}
                image={atlasImage}
                songTime={clock.songTime}
                frame={laneChangeFrame}
                centre={layout.centre}
              />
              <NoteLayer
                song={runSong}
                notes={state.notes}
                image={atlasImage}
                songTime={clock.songTime}
                skin={runSkin}
                heldHolds={heldHolds}
              />
              {/*
               * The hit bursts — phase 9, milestone 2 — **after** the note layer, so a spark draws
               * over the note that made it, and in this branch with the notes for their reason: a
               * calibration pass has no chart, so there is nothing to hit and nothing to burst.
               *
               * A sibling rather than a prop into `Playfield` because that file's scope guard
               * forbids a clock read inside the static art. `scale` is not passed: the layer is
               * inside this `transform` group, so it already works in design px.
               */}
              <EffectsLayer
                songTime={clock.songTime}
                bursts={bursts}
                breakJudgeMs={breakJudgeMs}
                breakTimesMs={breakTimesMs}
                breakAnchor={breakAnchor}
              />
            </>
          )}
        </Group>
      </Canvas>

      {/*
       * The touch surface: full-stage, directly over the canvas and under the HUD, so every
       * touch the player means as a gesture reaches the reducer and nothing in the HUD can
       * intercept one.
       *
       * **Unmounted while paused** — not merely inert. `GameSurface`'s `terminate` synthesises
       * an `up` for every open pointer at `songTimeAt(performance.now())`, and pressing the
       * pause button can plausibly make the responder hand the surface over. That read would
       * extrapolate the pause and raise the clock's monotone mark, which no later sample can
       * undo — the phase's highest-risk item, in its least obvious form. Unmounting removes the
       * possibility rather than relying on `input` dropping the sample afterwards: the reducer
       * would drop it, but the clock would already have been read.
       *
       * The surface holds no state worth preserving — its pointer registry is responder
       * bookkeeping, and a run resumes with no finger down (the reducer settled every open hold
       * at the pause instant, and its trails were dropped with the samples).
       *
       * **Except during a calibration pass**, which is deliberately paused: the pass measures
       * taps through this surface, so unmounting it would leave the mode with nothing to
       * measure. That exception cannot reintroduce the hazard above — `onSample` routes a
       * calibration tap to the accumulator and never to `input`, so the trail is not recorded
       * and the reducer is not consulted at all.
       */}
      {state.status === 'paused' && !calibrating ? null : (
        <GameSurface scale={metrics.scale} songTimeAt={clock.readSongTimeAt} onSample={onSample} />
      )}

      {/*
       * The HUD is RN views over the canvas, positioned in stage px from the wireframe's
       * `bounds_pct` — see `Hud.tsx` for why it is not Skia text.
       *
       * The pause button carries both gestures and each is wired here: the short press is
       * milestone 7's menu (`pauseEnabled` while there is a run to pause, and disabled once the
       * run is over rather than opening a menu with nothing to resume), and the long press is
       * milestone 8's diagnostics overlay. `Hud.tsx` owns why a long press, and suppresses the
       * press that follows one so the two cannot both fire. The HUD is hidden while calibrating
       * so the corner targets stay tappable and visible.
       */}
      {calibrating ? null : (
        <Hud
          {...hud}
          canvas={metrics.canvas}
          scale={metrics.scale}
          // A keyed judgement, not the word: two consecutive `Perfect`s are one string, so only the
          // note index can tell them apart — and only a different key re-plays the pop.
          judgementKey={state.lastJudgedIndex}
          pauseEnabled={state.status === 'countdown' || state.status === 'playing'}
          onPause={pauseFromHud}
          diagnosticsOpen={overlayOpen}
          onToggleDiagnostics={toggleOverlay}
        />
      )}

      {/*
       * The diagnostics overlay, above every card: a person may want to copy the report after the
       * run has cleared or failed, and a panel underneath the SONG CLEAR card would be
       * unreachable exactly then. `DevOverlay` renders a slim top strip while calibrating, so the
       * playfield underneath stays tappable.
       */}
      {overlayOpen || calibrating ? (
        <DevOverlay
          metrics={metrics}
          diagnostics={diagnostics}
          songId={song.songId}
          difficulty={song.difficulty}
          readSongTimeMs={clock.readSongTimeMs}
          badWindowMs={judgementWindowsFor(song.difficulty).bad}
          calibrating={calibrating}
          onStartCalibration={startCalibration}
          onStopCalibration={stopCalibration}
          onClose={closeOverlay}
        />
      ) : null}

      {/* The countdown, over the pre-roll. `pointerEvents="none"` so it never eats a touch. */}
      {countdownWord === null ? null : (
        <View style={styles.centre} pointerEvents="none">
          <Animated.Text style={[styles.countdown, countdownFadeStyle]} testID="countdown">
            {countdownWord}
          </Animated.Text>
        </View>
      )}

      {/*
       * SONG CLEAR over the tail, from the last note's end to the song's end — and then the
       * handoff replaces the screen, so this card is what the player watches while the outro
       * plays. `pointerEvents="none"`: nothing on it is a control, and the game surface
       * underneath still has to see a stray touch.
       */}
      {outro ? (
        <View style={styles.centre} pointerEvents="none">
          <View style={styles.card} testID="outro">
            <Text style={styles.cardTitle}>SONG CLEAR</Text>
            <Text style={styles.cardNote}>
              {formatScore(state.score)} · {state.maxCombo} max combo
            </Text>
            <Text style={styles.cardNote}>Results when the outro ends.</Text>
          </View>
        </View>
      ) : null}

      {/*
       * The failure card.
       *
       * It no longer offers a retry: milestone 7 routes a failure straight to `/results`, so
       * this card exists only for the frame or two before that navigation lands — the reducer
       * sets `failed`, the handoff effect above records the card and replaces the screen. It is
       * drawn rather than omitted so that frame shows `FAILED` instead of a bare playfield.
       * Retry-from-failure is gone by design; Results continues to Song Select, and Restart is
       * one pause away.
       */}
      {state.status === 'failed' ? (
        <View style={styles.centre} pointerEvents="none">
          <View style={styles.card} testID="failed">
            <Text style={[styles.cardTitle, styles.failedTitle]}>FAILED</Text>
            <Text style={styles.cardNote}>
              {formatScore(state.score)} · {state.maxCombo} max combo
            </Text>
            <Text style={styles.cardNote}>Handing over to Results…</Text>
          </View>
        </View>
      ) : null}

      {/*
       * The playback failure notice — the one interruption that is *not* a pause.
       *
       * A player that could not start is not a run the player can resume, so this stays
       * in-screen rather than opening `/pause`: there is no audio position to play from, and a
       * menu offering Resume would promise something the clock cannot deliver. Milestone 7
       * replaced the *stall* half of milestone 6's notice with the real pause menu; this half
       * has no menu to go to.
       */}
      {playbackFailed ? (
        <View style={styles.centre}>
          <View style={styles.card} testID="playback-failure">
            <Text style={styles.cardTitle}>AUDIO DID NOT START</Text>
            <Text style={styles.cardNote}>
              The player could not be started from this screen. The log names the error; the run
              cannot advance without an audio position, so this is a refusal rather than a pause.
            </Text>
            <View style={styles.cardRow}>
              <DebugButton label="back" onPress={leaveToSelect} />
            </View>
          </View>
        </View>
      ) : null}

      {/*
       * The in-song convenience controls, bottom-left, outside the playfield and clear of every
       * hit radius.
       *
       * **`back` leaves for Song Select**, which is where the run came from and where a player
       * backing out of a song wants to be. It used to clear the priming flag, which re-drew the
       * "tap to start" card over the still-running song — the reported "the back button brings you
       * to the screen where it waits for you to tap to start", and half of "the old song keeps
       * playing". It goes through the same `leaveToSelect` the pause menu's Quit uses, so the
       * audio is stopped and exactly one navigation happens.
       *
       * **`restart`** is the pause menu's Restart without the two menu presses, and it goes
       * through `onRestart` so the run is re-keyed and replayed from the top.
       */}
      <View style={styles.debugRow} pointerEvents="box-none">
        <DebugButton label="restart" onPress={restartRun} />
        <DebugButton label="back" onPress={leaveToSelect} />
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
 * The decoded sheet arrives as an `image` **prop**, decoded once by the route — phase 4 milestone 5
 * hoisted the `useNoteSkinImage()` call out of here because the arc layer's head marker draws from
 * the same sheet, and `useImage` starts a decode per call. See the route's comment beside
 * `atlasImage`: one 1280×1024 PNG, one decode, two layers.
 *
 * `songTime` is threaded down from `GameSession`'s single `useSongClock` call rather than read
 * from a second hook. Decision 2 is one anchor and two readers — the worklet-driven renderer and
 * the JS-thread judge — so a second `useSongClock` here would create a second player and a
 * second clock, which is exactly the thing that rule forbids.
 *
 * # A lane change is not here any more
 *
 * Phase 4's D7: a lane change stopped travelling a lane, so it has no sprite to fly. It is drawn by
 * `LaneChanges.tsx` as a stationary arc with a marker at its head target, and this layer skips those
 * notes. The filter keeps `note.index` as the key and the session's order intact — it removes
 * entries, it never renumbers them, because `note.index` is the key a judgement is filed under (a
 * renumbering filter would be a silent scoring bug rather than a picture bug).
 *
 * Every *other* sprite in the chart is mounted and the invisible ones are drawn at opacity 0. That is
 * one per note, so the count is the tier the player chose: Neon Skyline Expert is 199 notes, of which
 * a handful are lane changes, and a few are on screen at any moment (a few notes a second × 1455 ms
 * of travel). Deliberately the simple version — a measured frame-rate number is what would justify
 * Skia's `Atlas` batching, and pooling before there is a measurement would be optimising a guess.
 *
 * # Why this is memoised
 *
 * Milestone 6 re-renders the route every frame: the session's `songTimeMs` changes, so the
 * `GameplayState` is a new object ~60 times a second and the HUD has to redraw. Without the two
 * `memo` wrappers, every one of those renders would walk every `<NoteSprite>` and build a
 * derived value for each — JS-thread work for a picture that is already being animated on the UI
 * runtime from the shared value. `note`, `image` and `song` are stable for the run's life and
 * `songTime` is a shared value's identity, so the memo holds and the sprite tree mounts once.
 */
const NoteLayer = memo(function NoteLayer({
  song,
  notes,
  image,
  songTime,
  skin,
  heldHolds,
}: {
  song: LoadedSong;
  /** The run's folded notes — `state.notes`, not `song.notes`. See the header. */
  notes: readonly NoteInstance[];
  /** The decoded sheet, from the route's one `useNoteSkinImage`. */
  image: SkImage | null;
  songTime: SharedValue<number>;
  /**
   * The atlas row this run draws with — the equipped skin, frozen by `GameSession` at mount.
   *
   * A prop rather than a store read here, so the layer stays a pure function of what it is given
   * and no sprite in the tree can be handed a different skin from its neighbour's.
   */
  skin: SkinId;
  /**
   * The note indices whose hold is open right now — one shared value for the whole layer.
   *
   * Passed as a shared value rather than as a prop per sprite because it changes at input speed:
   * `heldHolds.value` is written from the route's `useEffect` on `state.openHolds`, and each
   * sprite's derived value reads it, so the grey flips without a single React render. Its identity
   * is stable for the run, which is what keeps this layer's memo intact.
   */
  heldHolds: SharedValue<readonly number[]>;
}) {
  /*
   * `notes` is the **session's** list, not `song.notes`, and that is load-bearing since schema v2:
   * a missed row change folds each affected note onto the middle live lane, and the judge tests a
   * touch against `state.notes[i].target`. Drawing `song.notes` would put the sprite in one lane
   * and the hit area in another — a silent mismatch of exactly the kind `game.tsx`'s `runSong`
   * comment warns about, because it looks like art rather than like a bug.
   *
   * The two lists have the same length and order (`rows.ts#notesForRowHistory` re-lanes a note
   * without adding, dropping or renumbering one), so `note.index` is still the key the session
   * files judgements under — which is why the lane changes are **filtered out**, not renumbered.
   */
  return (
    <>
      {notes
        .filter(note => note.type !== 'laneChange')
        .map(note => (
          <MemoNoteSprite
            key={note.index}
            note={note}
            image={image}
            songTime={songTime}
            travelMs={song.travelMs}
            skin={skin}
            heldHolds={heldHolds}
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

/**
 * Score with thousands separators — imported from `@/game/handoff` as of milestone 7.
 *
 * This file had a private copy and so did `Hud.tsx`; `/results` would have made a third. The
 * one definition now lives in the module a Node test can reach.
 */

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

      {/*
       * The playfield, described before the first note — phase 9, milestone 8.
       *
       * The same string the touch surface speaks as its `accessibilityHint`, imported rather than
       * retyped. A hint reaches a screen-reader user when `GameSurface` takes focus, which is after
       * the first touch; a sighted first-timer has no equivalent moment, so the sentence also sits
       * here, on the card with the start button. Two hand-written copies would be two things that
       * can disagree about what four corner rings are.
       */}
      <Text style={styles.note}>{PLAYFIELD_HINT}</Text>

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
      {/*
       * Back to **Song Select**, not to the start screen. A refusal means "that pair has no
       * chart", and Song Select is the screen that lists which pairs do — sending the player to
       * the splash screen would make them press *tap to start* again to get back to the same
       * decision. This was `'/'` while `/` was the harness; it is `/select` now that `/` is a
       * start screen.
       */}
      <DebugButton label="song select" onPress={() => router.replace('/select')} />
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
