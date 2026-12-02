/**
 * `/pause` — the pause menu. Phase 3, milestone 7.
 *
 * A `transparentModal` route (registered in `app/_layout.tsx`), which is the whole point:
 * the gameplay screen stays **mounted underneath**, so the player's audio position, the
 * clock's anchor and the session reducer all survive the menu. Nothing here re-creates a
 * run, reads route params, or touches the player — `/game` owns all of that, and this
 * screen only says what the player asked for.
 *
 * # It reads the module store, not route params
 *
 * A modal route cannot receive another screen's `GameplayState` as a param, and passing it
 * would be wrong anyway: params are a snapshot serialised at navigation time, so a
 * `status` in a param could not change while the menu is up. `sessionStore` is the shared
 * place, and the snapshot it publishes is deliberately coarse (`song`, tier, `status`,
 * whole-number health) so a 60 Hz publish does not re-render this screen over a frozen
 * playfield.
 *
 * # Why the root is not `DesignStage`
 *
 * Every other screen in the app is a `DesignStage`, and this one cannot be: `DesignStage`'s
 * root is an **opaque** `colors.letterbox`, so a stage-sized pause screen would hide the
 * frozen game it is drawn over — the exact opposite of what a transparent modal is for. So
 * the card floats over a scrim on a full-window `View`, and its own panel carries the
 * stage's surface colour. The card is `PauseCard`, exported, so the documented fallback —
 * an in-screen overlay in `game.tsx` if the transparent modal misbehaves in Expo Go — is a
 * three-line change there rather than a rewrite. **This build uses the modal route**; that
 * is the choice milestone 9's device session confirms.
 *
 * # Every button goes through one command slot
 *
 * This screen does not navigate to `/game`, `/select` or `/results` itself, except to
 * dismiss the modal. It `issue()`s a command — `resume`, `restart` or `quit` — and `/game`
 * consumes it with `take()`. That is what makes milestone 7's "one `endSession()` path"
 * true: Restart and Quit both reach the reducer in the same place, on the screen that owns
 * the run, so there is exactly one navigation and exactly one `player.remove()` (the
 * remount's cleanup). A command is consumed once, so a double tap cannot restart twice.
 *
 * # A run that is over offers no Resume
 *
 * `cleared` and `failed` have nothing to resume, so the button is absent rather than
 * inert. And a store with no run — a deep link, or a reload while the modal route is the
 * entry — gets a named refusal rather than an empty card, the convention
 * `MissingChartError` set in milestone 3.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { formatLevel } from '@/game/handoff';
import { pauseReasonMessage } from '@/game/interruptions';
import { chartFor } from '@/game/playable';
import { issue, snapshot, subscribe, type SessionCommand, type SessionSnapshot } from '@/game/sessionStore';
import { colors, fonts, type as typography } from '@/ui/theme';

export default function PauseRoute() {
  // `useSyncExternalStore` rather than a `useState` + `useEffect` subscription: it is the
  // React-blessed shape for a module store, it re-reads the snapshot on every render (so
  // no update can be missed between the subscribe and the first paint), and it needs no
  // server snapshot because this route never renders on the server.
  const session = useSyncExternalStore(subscribe, snapshot, snapshot);

  const choose = useCallback((command: SessionCommand) => {
    issue(command);
    // Record the request, then dismiss **this** modal and nothing else. `/game` is directly
    // beneath it in the stack, so `back()` hands focus straight back to the screen that owns
    // the run, and that screen takes the command in its focus effect. One navigator per
    // action: this screen pops itself, `/game` chooses the destination. A `replace` from here
    // would act on the modal and leave the gameplay screen mounted with its audio alive.
    router.back();
  }, []);

  return (
    <View style={styles.scrim}>
      <PauseCard session={session} onChoose={choose} />
    </View>
  );
}

/**
 * The menu itself, exported for the fallback.
 *
 * `session === null` renders the refusal, so this component is honest as a standalone
 * overlay too — an in-screen fallback in `game.tsx` would pass its own snapshot rather
 * than `null`, and that is the only difference between the two placements.
 */
export function PauseCard({
  session,
  onChoose,
}: {
  session: SessionSnapshot | null;
  onChoose: (command: SessionCommand) => void;
}) {
  if (session === null) {
    return (
      <View style={styles.card} testID="pause-refusal">
        <Text style={styles.title}>no run in progress</Text>
        <Text style={styles.note}>
          This menu belongs to a song that is playing. It reads the live session from the module store,
          and there is none — so there is nothing to resume, restart or quit. Open a song from Song
          Select and pause it from the HUD.
        </Text>
        <View style={styles.row}>
          <MenuButton label="song select" onPress={() => router.replace('/select')} primary />
        </View>
      </View>
    );
  }

  const over = session.status === 'cleared' || session.status === 'failed';

  // The level is the chart's own header, not §3.3's table: the medallion on Song Select and
  // the number here are the same fact, read from the same file. `undefined` means this run's
  // pair somehow has no chart — impossible from a screen that would not have started it — so
  // the segment is omitted rather than filled with a fabricated number.
  const chart = chartFor(session.songId, session.difficulty);

  return (
    <View style={styles.card} testID="pause-card">
      <Text style={styles.eyebrow}>paused</Text>
      <Text style={styles.title}>{session.songId.replace('-', ' ')}</Text>
      <Text style={styles.subtitle}>
        {session.difficulty}
        {chart === undefined ? '' : ` · level ${formatLevel(chart.level, chart.levelSuffix)}`} ·
        health {session.health}
      </Text>

      {/*
       * Why the run stopped — phase 9, milestone 7.
       *
       * Read from the snapshot (`session.reason`, published with the run by `/game`) and worded by
       * `pauseReasonMessage`, so the card cannot carry a local constant and cannot spell the cause a
       * second way. Rendered for **every** non-null reason, including a HUD pause: a reason the app
       * can publish but never draws would be a dead string, and "you tapped pause" is honest where
       * the wireframe's bare card merely says "paused" twice.
       *
       * The `testID` is what milestone 10's §13 looks for when it walks the backgrounding and
       * interruption steps; without it the device row has nothing to point at.
       */}
      {session.reason === null ? null : (
        <Text style={styles.reason} testID="pause-reason">
          {pauseReasonMessage(session.reason)}
        </Text>
      )}

      <View style={styles.row}>
        {/*
         * Resume is absent, not disabled, once the run is over: a finished run has no
         * position to return to, and a greyed button invites a press that cannot work.
         */}
        {over ? null : (
          <MenuButton label="resume" onPress={() => onChoose('resume')} primary />
        )}
        <MenuButton label="restart" onPress={() => onChoose('restart')} />
        <MenuButton label="quit" onPress={() => onChoose('quit')} />
      </View>

      <Text style={styles.note}>
        Restart returns to the countdown with the same chart. Quit leaves the run and goes to Song
        Select. Neither is recoverable: the attempt in progress is discarded.
      </Text>
    </View>
  );
}

/**
 * One menu button.
 *
 * A `Pressable` with an accessible role and a hit area rather than `TouchableOpacity`:
 * this phase uses the responder system and `Pressable` everywhere else, and a pause menu
 * pressed with a thumb mid-song wants a generous target.
 */
function MenuButton({
  label,
  onPress,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : null,
        pressed ? styles.buttonPressed : null,
      ]}>
      <Text style={[styles.buttonLabel, primary ? styles.buttonLabelPrimary : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /**
   * The scrim. `absoluteFill` over the whole window rather than the stage: the modal sits
   * above the gameplay screen's own stage, and a stage-sized scrim would leave the
   * letterbox margins bright while the middle dimmed. `rgba` rather than an opaque colour
   * so the frozen playfield is visible through it — that is what tells the player the run
   * is still there.
   */
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 11, 18, 0.82)',
    padding: 24,
  },
  card: {
    minWidth: 320,
    maxWidth: 520,
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.surface,
  },
  eyebrow: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  title: {
    ...typography.title,
    fontSize: 22,
    textTransform: 'capitalize',
  },
  subtitle: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.textSecondary,
  },
  /**
   * The one line that says why the run stopped. A step brighter than the subtitle and a step
   * quieter than the title: it is the sentence the player came to this card to read, and the
   * monospace readout above it is the run's facts rather than its cause.
   */
  reason: {
    ...typography.readout,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  button: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  buttonPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonLabel: {
    ...typography.label,
    fontSize: 13,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.textPrimary,
  },
  buttonLabelPrimary: {
    color: colors.background,
  },
  note: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 15,
    color: colors.textSecondary,
  },
});
