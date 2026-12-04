/**
 * `/settings` — the Settings screen. Phase 6, milestone 11: `wireframes/09_settings.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * Two rounded cards (`game_settings_card` `{24, 10, 52, 36}` and `app_settings_card`
 * `{24, 52, 52, 38}`, both `corner_radius_px: 22`), each with a close button in its top-right
 * corner; a `settings_tab` flag over the first card's top-left; two headings; four Game Settings
 * rows and three App Settings rows; a `scroll_hint` in the gap between the cards; then
 * `profile_settings_label` and `delete_account_button`. Every rect here is `SETTINGS_LAYOUT`'s,
 * converted through `menuRect` — the one conversion `menuLayout.ts` owns — and **no number in
 * this file re-states a wireframe percentage**. All 36 of the table's rects are placed, which
 * `settingsScreen.test.ts` asserts key by key.
 *
 * # The interactive kit draws in *stage* space, so the cards and the controls are siblings
 *
 * `Stepper`, `ToggleRow` and `VolumeSlider` position themselves absolutely from the rects they
 * are given (each is `StyleSheet.absoluteFill` plus `left`/`top`, re-origining only its own inner
 * boxes). A `MenuCard` is also `position: absolute`, so a control placed *inside* a card with its
 * stage `left`/`top` would land double-offset — `customization.tsx#local` records that trap for
 * tabs. So the ScrollView's stage-sized child holds, in order:
 *
 * 1. both `MenuCard`s (their children re-origined through `local()` — the tab, the two closers,
 *    the headings, the profile label, Delete account and the two account entries);
 * 2. every label and every interactive control, in **stage space**, drawn over the cards;
 * 3. the `scroll_hint`, which sits in the gap between the two cards and therefore belongs to
 *    neither.
 *
 * That is a layout consequence rather than a style, and it is why the JSX does not nest a row's
 * label inside the row's control: the two are in different coordinate spaces.
 *
 * # Six invented rects, and why they are not in `menuLayout.ts`
 *
 * Decision 1's rule is that the table holds wireframe-derived rects only, and seven things this
 * milestone must draw have **no** rect in `09_settings.json`. All of them live here or in
 * `src/ui/TestKitPanel.tsx` as local constants, and all are owed to `docs/wireframe-mapping.md`,
 * which milestone 8 writes — **owed, not written**: that document is not this milestone's file:
 *
 * 1. **Export save data** (`exportSaveEntry`) and 2. **Clear local cache**
 *    (`clearCacheEntry`). §3.5's annotation says "transfer account + clear cache" and asks for
 *    them "implemented honestly as *export save data* / *clear local cache*"; the sketch draws
 *    neither. The plan's prose places them "under `profile_settings_label`, above Delete
 *    account" — **the spec's own rects do not allow that**: the sliders end at 78,
 *    `profile_settings_label` occupies 79.5–83.5 and `delete_account_button` 84–89, so there is no
 *    vertical room between them. What *is* empty is the card's lower right, `x: 52…76`, so the two
 *    entries go there as a 2 × 2 block with the label and Delete account: "Profile Settings:
 *    [label] [Export]" over "[Delete account] [Clear cache]". Both are `PillButton variant="ghost"`
 *    — neither is destructive and neither is the primary action.
 * 3. **The Haptics row** (`hapticsRow` and `hapticsRowValueBox`). §3.6 adds a master haptics
 *    toggle "not in the sketch, but a tester will want it", and §3.5 repeats it. The App card runs
 *    to `y: 90` and is full, so the row is a band just below it — inside the stage, reachable at
 *    zero scroll, and it is also what gives the scroll hint and the tab jump something to travel.
 * 4. **The three-step delete dialog** is drawn in fractions of the stage (`DIALOG_*` below)
 *    rather than at rects, because it is a modal the sketch only annotates ("prompt MULTIPLE
 *    TIMES to make sure") and never draws.
 * 5. **The Test Kit band** — phase 8, milestone 5. §3.7 asks for a panel with four tasks and a
 *    *Start task* control, and the sketch draws no such thing. Its rects are
 *    `src/ui/TestKitPanel.tsx`'s own (`TEST_KIT_PANEL` and the four boxes inside it), because the
 *    panel is a component with its own store read — `settingsScreen.test.ts`'s "exactly one store
 *    read" is a claim about *this* file. What stays here is the ScrollView's height, which is this
 *    file's: the band below Haptics is what the content grows by.
 * 6. **Export session data** (`EXPORT_SESSION_ENTRY`) — phase 8, milestone 7. §3.7's deliverable is
 *    "single-file JSON export through the iOS share sheet", and the sketch's own two entries are
 *    phase 6's clipboard copies of *different* documents. The two must not merge: "Export save
 *    data" copies the player's profile as text and "Export session data" writes the telemetry log as
 *    a file, so one label over both would be a lie. Its band is `y 91.5–96`, whose right half is the
 *    Haptics row; `x 5–27` is empty beside it, below both cards (which end at `y 90`), and inside
 *    the stage — so it needs **no** change to `contentHeight`.
 *
 * # All eight rows are live, and each writes through the store
 *
 * `state/settings.ts` owns every range, step, clamp, rounding rule and display string; this screen
 * decides none of it. A stepper calls `bumpSettingValue(key, ±1)` (the row's own step is the
 * store's), a toggle calls `setSetting(key, !value)`, and a slider calls
 * `setSetting('bgmVolume' | 'sfxVolume', n)`. Nothing here writes `settings` directly, which is
 * the single-writer rule every phase-6 screen follows.
 *
 * What each row does downstream, because "functional" is the milestone's whole claim:
 *
 * - **Note Speed** → `travelMsFor(settings.noteSpeed)` in `app/game.tsx`, read once per run.
 * - **Offset** → `resolveSong`'s `playerOffsetMs`, summed once with the chart's author offset and
 *   carried on `PlayableSong.offsetMs` so the run's row timeline shifts with the notes.
 * - **Background Brightness** → `Playfield`'s `brightness`, frozen at run mount.
 * - **Tap Sounds** and **SFX Volume** → the five note-voice players `app/game.tsx` owns. The note
 *   type selects the voice (`audio/noteVoice.ts`), so a break and a hold are audibly different.
 * - **Mascot** → Home's character.
 * - **BGM Volume** → the menu loop's gain, live (`MenuBgmHost` subscribes, so dragging is audible).
 * - **Haptics** → the equip tick in `customization.tsx`.
 *
 * # Export save data, and what "clear local cache" can honestly mean in phase 6
 *
 * Export is `JSON.stringify(saveData())` onto the clipboard through `expo-clipboard`, whose
 * `setStringAsync` resolves a **boolean**: `false` means the block did not reach the clipboard, and
 * `app/dev/clock.tsx` and `SpikeReport.tsx` both treat that as a failure rather than assuming
 * success. The toast reports the payload's `length` in **characters**, which is what a `length` is;
 * the plan's prose says "bytes", and for a JSON string of ASCII keys and numbers the two agree but
 * only one of them is true of the value being printed.
 *
 * **Export session data** is the other document, and milestone 7's. It calls
 * `@/telemetry/shareExport#shareSessionExport`, which writes the telemetry export as one JSON file and
 * opens the iOS share sheet; this screen never imports `expo-file-system` or `expo-sharing` itself,
 * because `telemetryScreens.test.ts` forbids `expo-file-system` in any top-level `app/` file and the
 * whole point of the split is that the device import lives in exactly one module. The two exports stay
 * two entries with two labels: this one copies the *player's profile* as text, that one writes the
 * *researcher's session log* as a file, and merging them would make one label a lie.
 *
 * Two properties of that entry are load-bearing rather than incidental:
 *
 * - **It is a press.** iOS will not present a share sheet without a gesture, so this is a
 *   `PillButton`'s `onPress` and never an effect — the same constraint `MenuBgmHost`'s header records
 *   for audio, and the reason the export is a control rather than a mount behaviour.
 * - **One stamp, two uses.** `telemetryStamp()` is read once and used both for the `export` event's
 *   clocks and for the document's `exportedAtMs`, so the log and the file cannot disagree about when
 *   the export happened. `Date.now()` stays in `store.ts#stamp`; nothing here reads a clock.
 *
 * Every failure is words on the toast, never a throw: `shareSessionExport` returns
 * `'unavailable' | 'write-failed' | 'share-failed'` and this screen maps each to a sentence, because a
 * refused share that said nothing would be indistinguishable from a button that does not work.
 *
 * **Clear local cache** clears derived run data, and this file says so rather than pretending. The
 * profile *is* persisted since phase 7 — `src/persistence/SaveHost.tsx` writes it through
 * `src/persistence/save.ts` on every store notification — but this button deliberately clears only
 * `@/game/sessionStore`'s `clear()`: the stale run snapshot, the unconsumed pause command and the
 * recorded result card, all of which are genuinely derived and all of which a `resetToFirstLaunch()`
 * deliberately leaves alone. It never touches `SAVE_KEY`, and that is a rule rather than an
 * oversight: wiring the two together would delete a tester's purchases from a button labelled
 * "cache". The toast names exactly what it clears, so the button does what it says and no more, and
 * `save.test.ts` pins both the session-level and screen-level halves of that promise.
 *
 * # The three-step delete chain, as in-screen overlays
 *
 * One piece of screen state — `DeleteStep` — so no route has to carry a step number and
 * `_layout.tsx` is untouched. The plan chose overlays over three `transparentModal` routes for
 * exactly that reason; a swipe-dismissed route would also break "cancel changes nothing".
 *
 * 1. **"Delete account?"** with the consequence in plain words, Cancel as the default-weight
 *    action and Delete as `variant="danger"`.
 * 2. **"This erases your level, coins, purchases and equipped cosmetics. Continue?"** — wording
 *    that names what is lost, because two identical dialogs are two reflex taps.
 * 3. **A typed confirmation** requiring `DELETE` before the destructive press arms. This is the
 *    phase's only keyboard interaction, and a real Expo Go risk: in landscape the keyboard covers
 *    roughly the lower half of the stage, which is why the dialog is placed in the **upper** half
 *    (`DIALOG_TOP`) rather than centred — a centred-low dialog would be behind it.
 *
 * The scrim cancels at every step, and Cancel is always present: a dialog that cannot be dismissed
 * is a dead end (`home.tsx#ProfileSheet`'s scrim rule). Nothing is written until step 3 completes,
 * at which point `resetToFirstLaunch()` runs, a toast is shown, and the route is replaced with `/`
 * after ~900 ms so the toast is actually seen. The screen re-rendering at first-launch values under
 * that toast is a second confirmation.
 *
 * One accepted limitation: Android's hardware back leaves `/settings` entirely rather than
 * cancelling a step, because these overlays are not routes. This phase's target is iPhone in Expo
 * Go, and it is recorded rather than half-fixed.
 *
 * # Scroll, and why it exists at all
 *
 * Both cards fit inside the wireframe's canvas, so a content height of exactly one canvas would
 * rubber-band and the `scroll_hint` and the `settings_tab` would point at a gesture that moves
 * nothing. This screen takes the Shop's and Customization's documented compromise: the content is
 * drawn as the wireframe composes it and made taller by the App card's own top edge, so the maximum
 * scroll puts that card at the viewport's top. The tabs jump; the active section follows the scroll
 * **only when it changes**, so a drag does not re-render the cards at 60 Hz.
 *
 * # What this file does not do
 *
 * No transitions, press depth or light sweep (milestone 12). No haptics of its own — the rows
 * *gate* haptics another screen fires, and firing one from a settings toggle would be a second
 * owner. No audio: `src/audio/menuBgm.ts` already allowlists `/settings`, so the loop plays here
 * from `MenuBgmHost` and a player in this file would fight it. No `AsyncStorage` **import** and no
 * storage call: persistence is `src/persistence/`'s, and a screen that named `SAVE_KEY` would be a
 * second place that could delete a save. `resetToFirstLaunch()` is how the wipe below reaches the
 * disk — one notification, and the writer's own subscription turns it into a write.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Canvas, Group, Path } from '@shopify/react-native-skia';

import { WASHES } from '@/assets/registry';
import { clear as clearSessionStore } from '@/game/sessionStore';
import {
  BRIGHTNESS_MAX,
  BRIGHTNESS_MIN,
  NOTE_SPEED_MAX,
  NOTE_SPEED_MIN,
  OFFSET_MAX_MS,
  OFFSET_MIN_MS,
  type SettingKey,
  type Settings,
} from '@/state/settings';
import {
  bumpSettingValue as bumpStoredSetting,
  resetToFirstLaunch,
  saveData,
  setSetting as writeStoredSetting,
  settingText,
  snapshot,
  subscribe,
} from '@/state/store';
// Telemetry's writes, aliased: this screen already imports `snapshot`/`subscribe` from the profile
// store, and `store.ts`'s header documents the collision as this shape. `snapshot` is aliased too, as
// of milestone 7: the export needs the record *itself*, not just the two write calls, because the
// document's four arrays are the ones the log holds.
import {
  append as appendTelemetryEvent,
  snapshot as telemetrySnapshot,
  stamp as telemetryStamp,
} from '@/telemetry/store';
// The export's device half. The two native modules it imports stay inside it — this file must not
// reach `expo-file-system`, which `telemetryScreens.test.ts` forbids in every top-level `app/` file.
import { shareSessionExport, type ShareExportFailure } from '@/telemetry/shareExport';
import { IconButton, MenuCard, PillButton, SectionTab, Stepper, Toast, ToggleRow, VolumeSlider } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { SETTINGS_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { TestKitPanel, TEST_KIT_PANEL } from '@/ui/TestKitPanel';
import { colors, fonts, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The screen's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The two headings' and the rows' type sizes, in design px — `font_size_px` / `label_font_px` from
 * the spec, one per element because the wireframe really does vary them (24 for the headings, 23
 * for the first two rows, 21 for the brightness and the two slider rows, 22 for the rest).
 */
const HEADING_FONT_PX = 24;
const ROW_FONT_PX = 22;
const NOTE_SPEED_FONT_PX = 23;
const OFFSET_FONT_PX = 23;
const BRIGHTNESS_FONT_PX = 21;
const SLIDER_FONT_PX = 21;

/**
 * How much a stepper's touch target may grow, in dp.
 *
 * The pair is the smallest control in the game: the buttons are 2.3 % of a 1000 px canvas tall —
 * ≈9 dp at a landscape phone's `scale ≈ 0.39` — and they are separated by 0.5 % (≈2 dp). Enlarging
 * both vertically makes them overlap, and the overlapping band resolves to whichever view is on
 * top, so the *wrong* button wins. 1 dp is therefore the most that is free.
 *
 * `Stepper.tsx` hands this decision to this milestone explicitly and says the real fix, if 9 dp
 * proves unusable on the phone, is a **drawn** change (a taller pair, recorded in
 * `wireframe-mapping.md`) rather than a touch-area fiction. That is phase 9's QA call; this
 * milestone keeps the spec's rects and says so.
 */
const STEPPER_HIT_SLOP_DP = 1;

/** The two cards' and the closers' accessible names. The spec draws `X`. */
const CLOSE_LABEL = 'Close settings';

/**
 * The two account entries, the Haptics row **and the session export** — invented, in percent of the
 * canvas.
 *
 * See the header for why each exists and why none of them may be a key in `menuLayout.ts`. The two
 * entries share the App card's empty lower right with the profile label and Delete account, so the
 * section reads as a 2 × 2 block; the Haptics band sits just below the card, inside the stage; and
 * milestone 7's session export takes the empty half of that same band, to the left of Haptics.
 */
const EXPORT_SAVE_ENTRY = { x: 52.5, y: 79.5, w: 23, h: 4 } as const;
const CLEAR_CACHE_ENTRY = { x: 52.5, y: 84.5, w: 23, h: 4 } as const;
const HAPTICS_ROW = { x: 28, y: 91.5, w: 43, h: 4.5 } as const;
const HAPTICS_VALUE_BOX = { x: 48, y: 91.5, w: 10, h: 4.5 } as const;
/**
 * Phase 8's session export, in the band the Haptics row already invents.
 *
 * `y 91.5–96` is that band, and Haptics takes `x 28–71` of it; `x 5–27` is empty, below both cards
 * (which end at `y 90`) and inside the stage, so this rect adds no scroll height — `contentHeight`
 * below stays `stageHeight + appTop + TEST_KIT_PANEL.height`, which `testKitScreen.test.ts` pins.
 */
const EXPORT_SESSION_ENTRY = { x: 5, y: 91.5, w: 22, h: 4.5 } as const;

/**
 * The delete dialog's panel, in fractions of the **stage** — invented; the sketch only annotates.
 *
 * Upper-middle on purpose: the third step raises a landscape keyboard sized to roughly the lower
 * half of the stage, so a centred-low dialog would be behind it (see the header). The scrim behind
 * it is full-stage, and a press on the scrim cancels.
 */
const DIALOG_LEFT = 0.2;
const DIALOG_TOP = 0.07;
const DIALOG_WIDTH = 0.6;
const DIALOG_HEIGHT = 0.5;

/** How long the "Account deleted." toast is seen before the route is replaced. */
const DELETE_EXIT_MS = 900;

/** The word the third step requires, and the comparison is case- and whitespace-insensitive. */
const DELETE_WORD = 'DELETE';

/**
 * The three steps of the delete chain, then closed.
 *
 * One state, so the steps cannot overlap: a `{first, second, typed}` triple of booleans would admit
 * "first and third open at once", and the chain's whole point is that each step follows the last.
 */
type DeleteStep = 'closed' | 'first' | 'second' | 'typed';

/** Which of the two cards is in view. Drives the one tab's active state. */
type Section = 'game' | 'app';

/* -------------------------------------------------------------------------- */
/* The settingChange seam                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Log one settings move, with both sides of it.
 *
 * `from` and `to` are read **from the store**, never computed: `bumpSettingValue` returns `void`
 * and a slider's value is clamped by `store.ts`, so a `to` this file calculated could disagree
 * with the value that was actually written. Reading after the write is what makes the event agree
 * with the screen by construction.
 *
 * A move that did not move — a stepper clamped at either end, a slider released on the value it
 * already had — appends nothing. That is `store.ts`'s own no-op rule carried to the log: there was
 * no change, so there is no `settingChange`, and task 2's "set the note speed to 12.0" cannot be
 * satisfied by a press that changed nothing.
 */
function noteSettingChange(
  key: SettingKey,
  from: Settings[SettingKey],
  to: Settings[SettingKey],
): void {
  if (from === to) return;
  appendTelemetryEvent({ ...telemetryStamp(), kind: 'settingChange', key, from, to });
}

/**
 * The screen's two writers: the store's own call, bracketed by one read on each side.
 *
 * These shadow `state/store.ts`'s names on purpose, and the imports above are aliased so the two
 * can coexist. Every row's call site stays `bumpSettingValue('noteSpeed', 1)` or
 * `setSetting('bgmVolume', next)` — the wording `settingsScreen.test.ts` pins, and the wording a
 * reader of the JSX expects — while the write and the `settingChange` event become one act. A
 * call site that went straight to the store would be the one place a settings move could happen
 * silently, which is exactly the gap this milestone exists to close.
 *
 * Read-before/write/read-after rather than computing `to`: `bumpSettingValue` returns `void` and
 * `setSetting` clamps, so the store's answer is the only `to` that cannot disagree with the screen.
 */
function setSetting(key: SettingKey, value: Settings[SettingKey]): void {
  const from = snapshot().settings[key];
  writeStoredSetting(key, value);
  noteSettingChange(key, from, snapshot().settings[key]);
}

function bumpSettingValue(key: SettingKey, direction: 1 | -1): void {
  const from = snapshot().settings[key];
  bumpStoredSetting(key, direction);
  noteSettingChange(key, from, snapshot().settings[key]);
}

/* -------------------------------------------------------------------------- */
/* The export's refusals, as words                                            */
/* -------------------------------------------------------------------------- */

/**
 * Why an export did not happen, in a sentence a tester standing at the phone can act on.
 *
 * A `switch` with no `default` and a `never` check at the foot, so a fourth reason added to
 * `shareExport.ts` fails **`typecheck`** here rather than pushing `undefined` onto the toast. A
 * module-level function rather than a `Record` inside the component: a fresh object per render would
 * be a new dependency of the `useCallback` below on every frame, which is the mistake that makes a
 * handler rebuild for no reason.
 *
 * Each sentence says what *did* happen, because the three states differ in what a retry can fix:
 * `unavailable` is the platform's answer, a failed write left nothing behind, and a failed share left
 * a file on the phone that a second press can hand off.
 */
function shareFailureText(reason: ShareExportFailure): string {
  switch (reason) {
    case 'unavailable':
      return 'This device has no share sheet, so the session could not be shared.';
    case 'write-failed':
      return 'Export failed: the file could not be written.';
    case 'share-failed':
      return 'Export failed: the share sheet refused the file. The file is still on this phone.';
    default: {
      // Unreachable while the union is exhausted; `never` makes adding a reason a compile error.
      const exhaustive: never = reason;
      return `Export failed: ${String(exhaustive)}.`;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function SettingsRoute() {
  return (
    <DesignStage shell={{ layout: SETTINGS_LAYOUT, keys: SHELL_KEYS.settings }}>
      {metrics => <SettingsScreen metrics={metrics} />}
    </DesignStage>
  );
}

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function SettingsScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;

  /*
   * The profile store, read once. The `(subscribe, snapshot, snapshot)` triple is the shape
   * `store.ts` documents — the same single read `shop.tsx`, `customization.tsx` and `shop-item.tsx`
   * each have, so a settings change repaints this screen and nothing else.
   */
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);

  const [section, setSection] = useState<Section>('game');
  /** The toast's line, or `null` for none. `Toast` unmounts on `null`. */
  const [toast, setToast] = useState<string | null>(null);

  /** Which confirmation is up. `'closed'` is the normal state. */
  const [deleteStep, setDeleteStep] = useState<DeleteStep>('closed');
  /** What has been typed into the third step's field. Cleared on cancel and on completion. */
  const [typed, setTyped] = useState('');
  /** Whether the wipe has run, so the dialog's controls cannot fire a second time. */
  const [deleting, setDeleting] = useState(false);
  /**
   * Whether an export is in flight.
   *
   * Two jobs, and both matter. It disables the pill, so a second press while the share sheet is up
   * cannot raise a second sheet or overwrite the file the first one is handing off; and it is the
   * early-return guard inside `shareSession`, because a press that lands between the `await` and the
   * re-render would otherwise slip past `disabled`.
   */
  const [sharing, setSharing] = useState(false);

  /*
   * The scroll view's handle, for the tab's jump. The instance type is named rather than inferred
   * because this React Native version types the `ScrollView` value as a component, so
   * `useRef<ScrollView>` would be a ref to the component rather than to the mounted view
   * (`customization.tsx` documents the same detail).
   */
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  /** The route-replacement timer, so an unmount before it fires does not navigate for a dead screen. */
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (exitTimer.current !== null) clearTimeout(exitTimer.current);
    },
    [],
  );

  /**
   * Every wireframe rect, converted once per stage size.
   *
   * Card children are re-origined through `local()`; the row labels and every interactive control
   * stay in **stage space** (see the header). All 36 keys of `SETTINGS_LAYOUT` are placed here.
   */
  const boxes = useMemo(() => {
    const gameCard = menuRect(SETTINGS_LAYOUT.gameSettingsCard, canvas, scale);
    const appCard = menuRect(SETTINGS_LAYOUT.appSettingsCard, canvas, scale);

    const mascotRow = menuRect(SETTINGS_LAYOUT.mascotRow, canvas, scale);
    const mascotValue = menuRect(SETTINGS_LAYOUT.mascotRowValueBox, canvas, scale);

    return {
      gameCard,
      appCard,

      /* --- the Game Settings card's own children --------------------------- */
      settingsTab: local(menuRect(SETTINGS_LAYOUT.settingsTab, canvas, scale), gameCard),
      gameSettingsClose: local(menuRect(SETTINGS_LAYOUT.gameSettingsClose, canvas, scale), gameCard),
      gameSettingsHeading: local(menuRect(SETTINGS_LAYOUT.gameSettingsHeading, canvas, scale), gameCard),

      /* --- the App Settings card's own children ---------------------------- */
      appSettingsClose: local(menuRect(SETTINGS_LAYOUT.appSettingsClose, canvas, scale), appCard),
      appSettingsHeading: local(menuRect(SETTINGS_LAYOUT.appSettingsHeading, canvas, scale), appCard),
      profileSettingsLabel: local(menuRect(SETTINGS_LAYOUT.profileSettingsLabel, canvas, scale), appCard),
      deleteAccount: local(menuRect(SETTINGS_LAYOUT.deleteAccountButton, canvas, scale), appCard),
      exportSave: local(menuRect(EXPORT_SAVE_ENTRY, canvas, scale), appCard),
      clearCache: local(menuRect(CLEAR_CACHE_ENTRY, canvas, scale), appCard),

      /* --- Game Settings rows: labels in stage space, controls too --------- */
      noteSpeedRow: menuRect(SETTINGS_LAYOUT.noteSpeedRow, canvas, scale),
      noteSpeedValue: menuRect(SETTINGS_LAYOUT.noteSpeedRowValueBox, canvas, scale),
      noteSpeedIncrement: menuRect(SETTINGS_LAYOUT.noteSpeedRowIncrement, canvas, scale),
      noteSpeedDecrement: menuRect(SETTINGS_LAYOUT.noteSpeedRowDecrement, canvas, scale),

      offsetRow: menuRect(SETTINGS_LAYOUT.offsetRow, canvas, scale),
      offsetValue: menuRect(SETTINGS_LAYOUT.offsetRowValueBox, canvas, scale),
      offsetIncrement: menuRect(SETTINGS_LAYOUT.offsetRowIncrement, canvas, scale),
      offsetDecrement: menuRect(SETTINGS_LAYOUT.offsetRowDecrement, canvas, scale),

      brightnessRow: menuRect(SETTINGS_LAYOUT.backgroundBrightnessRow, canvas, scale),
      brightnessValue: menuRect(SETTINGS_LAYOUT.backgroundBrightnessRowValueBox, canvas, scale),
      brightnessIncrement: menuRect(SETTINGS_LAYOUT.backgroundBrightnessRowIncrement, canvas, scale),
      brightnessDecrement: menuRect(SETTINGS_LAYOUT.backgroundBrightnessRowDecrement, canvas, scale),

      tapSoundsRow: menuRect(SETTINGS_LAYOUT.tapSoundsRow, canvas, scale),
      tapSoundsValue: menuRect(SETTINGS_LAYOUT.tapSoundsRowValueBox, canvas, scale),

      /* --- App Settings rows ---------------------------------------------- */
      mascotRow,
      mascotValue,
      bgmRow: menuRect(SETTINGS_LAYOUT.bgmVolumeRow, canvas, scale),
      bgmTrack: menuRect(SETTINGS_LAYOUT.bgmVolumeRowTrack, canvas, scale),
      bgmScaleLabels: [
        menuRect(SETTINGS_LAYOUT.bgmVolumeRowScaleLabel0, canvas, scale),
        menuRect(SETTINGS_LAYOUT.bgmVolumeRowScaleLabel1, canvas, scale),
        menuRect(SETTINGS_LAYOUT.bgmVolumeRowScaleLabel2, canvas, scale),
      ] as const,
      sfxRow: menuRect(SETTINGS_LAYOUT.sfxVolumeRow, canvas, scale),
      sfxTrack: menuRect(SETTINGS_LAYOUT.sfxVolumeRowTrack, canvas, scale),
      sfxScaleLabels: [
        menuRect(SETTINGS_LAYOUT.sfxVolumeRowScaleLabel0, canvas, scale),
        menuRect(SETTINGS_LAYOUT.sfxVolumeRowScaleLabel1, canvas, scale),
        menuRect(SETTINGS_LAYOUT.sfxVolumeRowScaleLabel2, canvas, scale),
      ] as const,

      /* --- the invented Haptics band, and the hint between the cards ------- */
      hapticsRow: menuRect(HAPTICS_ROW, canvas, scale),
      hapticsValue: menuRect(HAPTICS_VALUE_BOX, canvas, scale),
      /* --- phase 8's session export, in the empty half of that same band --- */
      exportSession: menuRect(EXPORT_SESSION_ENTRY, canvas, scale),
      scrollHint: menuRect(SETTINGS_LAYOUT.scrollHint, canvas, scale),

      /** The App card's stage top: the tab's jump target and the extra scroll travel. */
      appTop: appCard.top,
    } as const;
  }, [canvas, scale]);

  /*
   * The content is the wireframe's composition plus enough below it for the App card's top edge to
   * reach the viewport's top — see the header — **plus the Test Kit band**, which phase 8 adds below
   * the Haptics row and which therefore has to be scrollable-to. That extra travel is what makes
   * `scroll_hint` and the tab's jump do something visible; the band's own height comes from the
   * panel, so the scroll length and what is drawn cannot disagree.
   */
  const contentHeight =
    metrics.stageHeight + boxes.appTop + menuRect(TEST_KIT_PANEL, canvas, scale).height;

  /**
   * Follow the scroll into the active tab, and only when the section actually changed.
   *
   * A listener that called `setSection` every frame would re-render both cards and every control at
   * 60 Hz while a thumb is down. The functional update returns the previous value when the derived
   * section is unchanged, so React bails out — `shop.tsx`'s and `customization.tsx`'s mechanism.
   */
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next: Section = event.nativeEvent.contentOffset.y > boxes.appTop / 2 ? 'app' : 'game';
    setSection(previous => (previous === next ? previous : next));
  }

  function jumpTo(target: Section) {
    scrollRef.current?.scrollTo({ y: target === 'app' ? boxes.appTop : 0, animated: true });
  }

  const dismissToast = useCallback(() => setToast(null), []);

  /** Close Settings, back to whichever screen opened it. */
  const close = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    // A deep link straight to `/settings` has nothing to pop; Home is the menu it belongs to.
    router.replace('/home');
  }, []);

  /* ------------------------------------------------------------------------ */
  /* The two account entries                                                   */
  /* ------------------------------------------------------------------------ */

  /**
   * Copy the save to the clipboard, and say whether it landed.
   *
   * `setStringAsync` resolves a boolean and `false` means the block did not reach the clipboard —
   * treating that as success would cost the player the only copy of their data they asked for. The
   * length is reported in **characters**, which is what `.length` counts.
   */
  const exportSave = useCallback(async () => {
    const text = JSON.stringify(saveData());
    try {
      const ok = await Clipboard.setStringAsync(text);
      setToast(
        ok
          ? `Save data copied to the clipboard — ${text.length} chars.`
          : 'Export failed: the clipboard refused the text.',
      );
    } catch (error: unknown) {
      setToast(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, []);

  /**
   * Drop the run-time data this app actually holds.
   *
   * The profile is persisted (since phase 7, by `src/persistence/SaveHost.tsx`), but that is not
   * this button: "clear local cache" is `sessionStore.clear()` — the stale run snapshot, the
   * unconsumed pause command and the recorded result card. The profile, the settings and the save
   * file are **not** touched; that is what Delete account is for, and the toast names the
   * difference. Nothing here reaches `SAVE_KEY` or a storage API, deliberately: a "cache" button
   * that deleted a tester's purchases would be the worst bug in this screen.
   */
  const clearCache = useCallback(() => {
    clearSessionStore();
    setToast('Local cache cleared: the run snapshot, pending command and result card.');
  }, []);

  /* ------------------------------------------------------------------------ */
  /* Export session data — phase 8, milestone 7                                */
  /* ------------------------------------------------------------------------ */

  /**
   * Write the telemetry log to one JSON file and open the share sheet for it.
   *
   * **This is a press, not an effect**, because iOS will not present a share sheet without a gesture —
   * the constraint `MenuBgmHost`'s header records for audio, applied to a modal.
   *
   * The stamp is read **once** and used twice: the document's `exportedAtMs` and the `export` event's
   * two clocks. Two reads would let the file and the log disagree about when the export happened by
   * however long the write took, which is the sort of disagreement a researcher would have no way to
   * see. `Date.now()` itself stays in `store.ts#stamp`; nothing here reads a clock.
   *
   * `telemetrySnapshot()` is `null` for the first few milliseconds of every cold launch — before the
   * recorder's read resolves — and reachable by a tester who opens Settings and presses immediately.
   * The early return is required rather than defensive: exporting `null` would be a document with no
   * session, and silently doing nothing would look like a dead control.
   *
   * The `export` event is appended **after** the share succeeds: an event claiming an export that
   * never happened would be a worse record than one with no event at all.
   */
  const shareSession = useCallback(async () => {
    if (sharing) return;

    const record = telemetrySnapshot();
    if (record === null) {
      setToast('The recording is still starting. Try again in a moment.');
      return;
    }

    const at = telemetryStamp();
    setSharing(true);
    try {
      const result = await shareSessionExport({ record, exportedAtMs: at.wallMs });
      if (!result.ok) {
        setToast(shareFailureText(result.reason));
        return;
      }
      appendTelemetryEvent({
        ...at,
        kind: 'export',
        fileName: result.fileName,
        characters: result.characters,
        itemCount: result.itemCount,
      });
      setToast(
        `${result.fileName} — ${result.characters} chars, ${result.itemCount} events.`,
      );
    } finally {
      setSharing(false);
    }
  }, [sharing]);

  /* ------------------------------------------------------------------------ */
  /* The delete chain                                                          */
  /* ------------------------------------------------------------------------ */

  /** Cancel from any step: nothing has been written, so closing is the whole of it. */
  const cancelDelete = useCallback(() => {
    if (deleting) return;
    setDeleteStep('closed');
    setTyped('');
  }, [deleting]);

  /**
   * Complete the chain: wipe to first launch, say so, and leave for the Start screen.
   *
   * `resetToFirstLaunch()` is the store's single "wipe my data" call, and it notifies once. Since
   * phase 7 that notification is also what makes the wipe **persist**: the save writer subscribes
   * to the store, so the first-launch state is written to `SAVE_KEY` and the next launch reads it
   * back. No screen and no `removeItem` is involved — the file is replaced, not deleted, which is
   * why a relaunch shows first launch rather than a missing save.
   *
   * The route is *replaced* rather than pushed, so Back cannot return to a Settings screen that was
   * just deleted, and the delay is what lets the toast be read. `DELETE_EXIT_MS` (900 ms) is also
   * comfortably longer than `SAVE_DEBOUNCE_MS` (400 ms), so the ordinary path's write has landed
   * before navigation; a hard kill inside that 400 ms window is the one case that is lost, and it is
   * documented rather than fixed (a flush seam here would need a session singleton this screen
   * should not know about).
   */
  const completeDelete = useCallback(() => {
    if (deleting) return;
    setDeleting(true);
    resetToFirstLaunch();
    setToast('Account deleted. Everything is back to first launch.');
    exitTimer.current = setTimeout(() => {
      exitTimer.current = null;
      router.replace('/');
    }, DELETE_EXIT_MS);
  }, [deleting]);

  /* The typed gate: whitespace and case are forgiven, spelling is not. */
  const typedOk = typed.trim().toUpperCase() === DELETE_WORD;

  return (
    <View style={styles.root}>
      {/* The cards wash, as on Shop and Customization: the menu-card art family, never eating a press. */}
      <Image source={WASHES.cards} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <ScrollView
        ref={scrollRef}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ height: contentHeight, width: metrics.stageWidth }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="settings-scroll">
        {/*
          * One child holding the cards **and** the stage-space controls, so the two share an origin.
          * Nesting the controls inside a card would double-offset them; see the header.
          *
          * It is `contentHeight` tall rather than one stage tall — phase 8's change. The Test Kit
          * band sits *below* the stage's own composition (`y: 97`), so a stage-sized child would
          * leave the panel drawn outside the content box: React Native renders an overflowing child
          * but does not reliably route touches to it, and a panel whose *Start task* pills did not
          * respond would be a worse bug than the extra scroll it costs.
          */}
        <View
          style={{ width: metrics.stageWidth, height: contentHeight }}
          pointerEvents="box-none"
          testID="settings-content">
          {/* ---------------------------------------------------------------- */}
          {/* The Game Settings card                                            */}
          {/* ---------------------------------------------------------------- */}
          <MenuCard
            rect={boxes.gameCard}
            cornerRadius={radii.settings * scale}
            texture="grain"
            testID="settings-card-game">
            <SectionTab
              rect={boxes.settingsTab}
              label="Settings"
              active={section === 'game'}
              onPress={() => jumpTo('game')}
              testID="settings-tab"
            />

            <IconButton
              glyph="x"
              rect={boxes.gameSettingsClose}
              onPress={close}
              accessibilityLabel={CLOSE_LABEL}
              /* The drawn circle is 3 % × 4 % of the canvas — ≈13 dp — so it needs the slop. */
              hitSlop={16}
              testID="settings-close-game"
            />

            <Heading box={boxes.gameSettingsHeading} text="Game Settings:" scale={scale} />
          </MenuCard>

          {/* ---------------------------------------------------------------- */}
          {/* The App Settings card                                            */}
          {/* ---------------------------------------------------------------- */}
          <MenuCard
            rect={boxes.appCard}
            cornerRadius={radii.settings * scale}
            texture="grain"
            testID="settings-card-app">
            <IconButton
              glyph="x"
              rect={boxes.appSettingsClose}
              onPress={close}
              accessibilityLabel={CLOSE_LABEL}
              hitSlop={16}
              testID="settings-close-app"
            />

            {/* The spec's own words, inconsistent capitalisation and all — "App settings:". */}
            <Heading box={boxes.appSettingsHeading} text="App settings:" scale={scale} />

            <Label
              box={boxes.profileSettingsLabel}
              text="Profile Settings:"
              fontSize={ROW_FONT_PX * scale}
            />

            <PillButton
              label="Export save data"
              variant="ghost"
              rect={boxes.exportSave}
              scale={scale}
              onPress={() => {
                void exportSave();
              }}
              testID="settings-export"
            />

            <PillButton
              label="Clear local cache"
              variant="ghost"
              rect={boxes.clearCache}
              scale={scale}
              onPress={clearCache}
              testID="settings-clearCache"
            />

            <PillButton
              label="Delete account"
              variant="danger"
              rect={boxes.deleteAccount}
              scale={scale}
              onPress={() => setDeleteStep('first')}
              testID="settings-deleteAccount"
            />
          </MenuCard>

          {/* ---------------------------------------------------------------- */}
          {/* Game Settings: four rows, all in stage space                      */}
          {/* ---------------------------------------------------------------- */}
          <Label
            box={clipLabel(boxes.noteSpeedRow, boxes.noteSpeedValue)}
            text="Note Speed:"
            fontSize={NOTE_SPEED_FONT_PX * scale}
          />
          <Stepper
            valueRect={boxes.noteSpeedValue}
            incrementRect={boxes.noteSpeedIncrement}
            decrementRect={boxes.noteSpeedDecrement}
            value={settingText('noteSpeed')}
            onIncrement={() => bumpSettingValue('noteSpeed', 1)}
            onDecrement={() => bumpSettingValue('noteSpeed', -1)}
            incrementDisabled={app.settings.noteSpeed >= NOTE_SPEED_MAX}
            decrementDisabled={app.settings.noteSpeed <= NOTE_SPEED_MIN}
            hitSlop={STEPPER_HIT_SLOP_DP}
            accessibilityLabel="Note Speed"
            testID="settings-noteSpeed"
          />

          <Label
            box={clipLabel(boxes.offsetRow, boxes.offsetValue)}
            text="Offset:"
            fontSize={OFFSET_FONT_PX * scale}
          />
          <Stepper
            valueRect={boxes.offsetValue}
            incrementRect={boxes.offsetIncrement}
            decrementRect={boxes.offsetDecrement}
            value={settingText('offsetMs')}
            onIncrement={() => bumpSettingValue('offsetMs', 1)}
            onDecrement={() => bumpSettingValue('offsetMs', -1)}
            incrementDisabled={app.settings.offsetMs >= OFFSET_MAX_MS}
            decrementDisabled={app.settings.offsetMs <= OFFSET_MIN_MS}
            hitSlop={STEPPER_HIT_SLOP_DP}
            accessibilityLabel="Offset"
            testID="settings-offset"
          />

          {/* The spec draws this label on two lines — `label_lines: 2`. */}
          <Label
            box={clipLabel(boxes.brightnessRow, boxes.brightnessValue)}
            text="Background Brightness:"
            fontSize={BRIGHTNESS_FONT_PX * scale}
            lines={2}
          />
          <Stepper
            valueRect={boxes.brightnessValue}
            incrementRect={boxes.brightnessIncrement}
            decrementRect={boxes.brightnessDecrement}
            value={settingText('brightness')}
            onIncrement={() => bumpSettingValue('brightness', 1)}
            onDecrement={() => bumpSettingValue('brightness', -1)}
            incrementDisabled={app.settings.brightness >= BRIGHTNESS_MAX}
            decrementDisabled={app.settings.brightness <= BRIGHTNESS_MIN}
            hitSlop={STEPPER_HIT_SLOP_DP}
            accessibilityLabel="Background Brightness"
            testID="settings-brightness"
          />

          <Label
            box={clipLabel(boxes.tapSoundsRow, boxes.tapSoundsValue)}
            text="Tap Sounds:"
            fontSize={ROW_FONT_PX * scale}
          />
          <ToggleRow
            rowRect={boxes.tapSoundsRow}
            valueRect={boxes.tapSoundsValue}
            label="Tap Sounds"
            value={app.settings.tapSounds}
            onToggle={() => setSetting('tapSounds', !app.settings.tapSounds)}
            testID="settings-tapSounds"
          />

          {/* ---------------------------------------------------------------- */}
          {/* App Settings rows                                                 */}
          {/* ---------------------------------------------------------------- */}
          <Label
            box={clipLabel(boxes.mascotRow, boxes.mascotValue)}
            text="Mascot:"
            fontSize={ROW_FONT_PX * scale}
          />
          <ToggleRow
            rowRect={boxes.mascotRow}
            valueRect={boxes.mascotValue}
            label="Mascot"
            value={app.settings.mascot}
            onToggle={() => setSetting('mascot', !app.settings.mascot)}
            testID="settings-mascot"
          />

          <Label
            box={clipLabel(boxes.bgmRow, boxes.bgmTrack)}
            text="BGM Volume:"
            fontSize={SLIDER_FONT_PX * scale}
          />
          {/* The three scale labels are the spec's own rects, not 0/75/100 arithmetic. */}
          <VolumeSlider
            rowRect={boxes.bgmRow}
            trackRect={boxes.bgmTrack}
            scaleLabelRects={boxes.bgmScaleLabels}
            value={app.settings.bgmVolume}
            onChange={next => setSetting('bgmVolume', next)}
            accessibilityLabel="BGM Volume"
            testID="settings-bgmVolume"
          />

          <Label
            box={clipLabel(boxes.sfxRow, boxes.sfxTrack)}
            text="SFX Volume:"
            fontSize={SLIDER_FONT_PX * scale}
          />
          <VolumeSlider
            rowRect={boxes.sfxRow}
            trackRect={boxes.sfxTrack}
            scaleLabelRects={boxes.sfxScaleLabels}
            value={app.settings.sfxVolume}
            onChange={next => setSetting('sfxVolume', next)}
            accessibilityLabel="SFX Volume"
            testID="settings-sfxVolume"
          />

          {/* §3.6's row, which the sketch does not draw — the invented band below the App card. */}
          <Label
            box={clipLabel(boxes.hapticsRow, boxes.hapticsValue)}
            text="Haptics:"
            fontSize={ROW_FONT_PX * scale}
          />
          <ToggleRow
            rowRect={boxes.hapticsRow}
            valueRect={boxes.hapticsValue}
            label="Haptics"
            value={app.settings.haptics}
            onToggle={() => setSetting('haptics', !app.settings.haptics)}
            testID="settings-haptics"
          />

          {/*
            * Phase 8's session export — §3.7's "single-file JSON export through the iOS share sheet",
            * in the empty left half of the invented Haptics band. A **press**, not an effect: iOS
            * refuses to present a share sheet without a gesture. `disabled` while one is in flight, so
            * a double-tap cannot raise a second sheet or overwrite the file the first is handing off —
            * the `deleteAccount` pill's `disabled` shape, for the same class of reason.
            *
            * The label distinguishes it from "Export save data" above: that one copies the player's
            * profile as text, this one writes the researcher's session log as a file.
            */}
          <PillButton
            label="Export session data"
            variant="ghost"
            rect={boxes.exportSession}
            scale={scale}
            disabled={sharing}
            onPress={() => {
              void shareSession();
            }}
            testID="settings-exportSession"
          />

          {/*
            * Phase 8's Test Kit panel, in the invented band below the Haptics row — §3.7's four
            * tasks, *Start task*, the last timings and the SUS entry. It is a component rather than
            * JSX here because it reads the recorder store, and this screen's "exactly one store
            * read" (`settingsScreen.test.ts`) is a claim about this file. Absolutely positioned
            * like every other invented rect, so it is a sibling of the cards rather than a child.
            */}
          <TestKitPanel metrics={metrics} />

          {/* In the gap between the two cards, so it belongs to neither. */}
          <ScrollHint box={boxes.scrollHint} onPress={() => jumpTo('app')} />
        </View>
      </ScrollView>

      {/*
        * The delete chain, as an overlay above the scroll view — so a scrolled screen still shows
        * the dialog in place, and the steps do not move with the cards.
        */}
      {deleteStep === 'closed' ? null : (
        <DeleteDialog
          step={deleteStep}
          scale={scale}
          stageWidth={metrics.stageWidth}
          stageHeight={metrics.stageHeight}
          typed={typed}
          typedOk={typedOk}
          busy={deleting}
          onTypedChange={setTyped}
          onAdvance={() => setDeleteStep(previous => (previous === 'first' ? 'second' : 'typed'))}
          onConfirm={completeDelete}
          onCancel={cancelDelete}
        />
      )}

      {/* Bottom-centre inside the stage, so it sits above the letterbox rather than over it. */}
      <Toast message={toast} onDismiss={dismissToast} scale={scale} testID="settings-toast" />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The placed rects                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A stage rect expressed **inside** an absolutely-positioned parent.
 *
 * `MenuCard`, `SectionTab`, `IconButton` and `PillButton` are all `position: 'absolute'`, and React
 * Native measures an absolute child from its parent's own box — so a control placed with its
 * *stage* `left`/`top` inside a card lands double-offset. `customization.tsx#local` is the same
 * helper for the same reason; the size is unchanged, only the origin moves.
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
 * A row label's box: the spec's row rect, stopped short of the value box.
 *
 * `09_settings.json` gives a row its own rect (`{28, 22, 43, 5}`) *and* the value box inside it
 * (`{48, 22, 10, 5}`), so the label's declared box runs under the value box. A left-aligned label
 * does not collide for the short labels, but `Background Brightness:` on two lines would; clipping
 * the *drawing* box at the value box's left edge keeps the spec's rect as the row's identity while
 * never letting a label print over a number. The gap is a fifth of the row's height — a drawing
 * choice, not a wireframe number.
 */
function clipLabel(row: StageBox, valueBox: StageBox): StageBox {
  const gap = row.height * 0.2;
  return {
    left: row.left,
    top: row.top,
    width: Math.max(0, valueBox.left - row.left - gap),
    height: row.height,
  };
}

/* -------------------------------------------------------------------------- */
/* Small pieces                                                               */
/* -------------------------------------------------------------------------- */

/** A heading at its own rect. The spec's text, verbatim — including "App settings:". */
function Heading({ box, text, scale }: { box: StageBox; text: string; scale: number }) {
  return (
    <Text
      numberOfLines={1}
      style={[
        styles.heading,
        {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          fontSize: Math.max(9, HEADING_FONT_PX * scale),
        },
      ]}>
      {text}
    </Text>
  );
}

/**
 * A row's label. `pointerEvents="none"` because the row's own control covers the whole row: the
 * `ToggleRow` is the switch and the label is drawn inside the switch's target, so the label must
 * not become a second target that does nothing.
 */
function Label({
  box,
  text,
  fontSize,
  lines = 1,
}: {
  box: StageBox;
  text: string;
  fontSize: number;
  lines?: number;
}) {
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        styles.labelBox,
        { left: box.left, top: box.top, width: box.width, height: box.height },
      ]}>
      <Text numberOfLines={lines} style={[styles.label, { fontSize }]}>
        {text}
      </Text>
    </View>
  );
}

/**
 * `scroll_hint`: a down arrow with the label "Scroll".
 *
 * The spec draws it as a `gesture_hint` with an `A_SCROLL` annotation and gives it no interaction.
 * `shop.tsx#ScrollDownHint` draws the same arrow locally as a Skia path — `GLYPH_NAMES` has no
 * down-chevron, and adding one would mean editing milestone 1's `IconButton.tsx` from this
 * milestone. Unlike Shop's, this one **is** pressable: it points at the App card, and a hint that
 * does nothing when it is the only affordance for a scroll is a dead control.
 */
function ScrollHint({ box, onPress }: { box: StageBox; onPress: () => void }) {
  const arrow = Math.min(box.width * 0.6, box.height * 0.45);
  const arrowScale = arrow / 24;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Scroll to the App settings"
      onPress={onPress}
      testID="settings-scrollHint"
      style={[styles.hint, { left: box.left, top: box.top, width: box.width, height: box.height }]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group
          transform={[
            { translateX: (box.width - arrow) / 2 },
            { translateY: box.height * 0.05 },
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
        style={[styles.hintLabel, { top: box.height * 0.58, fontSize: Math.max(8, box.height * 0.13) }]}>
        Scroll
      </Text>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* The delete chain                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The three confirmations, one panel.
 *
 * Each step's *words* are the friction §3.5 asks for ("prompt MULTIPLE TIMES to make sure"), and
 * they escalate: the first asks, the second names exactly what is lost, and the third requires the
 * word `DELETE` because a third identically-shaped dialog is a third reflex tap.
 *
 * Cancel is at every step and the scrim cancels too — `home.tsx#ProfileSheet`'s rule that a scrim
 * which cannot be dismissed is a dead end. Nothing here touches the store until `onConfirm`, which
 * only the third step's armed button calls.
 */
function DeleteDialog({
  step,
  scale,
  stageWidth,
  stageHeight,
  typed,
  typedOk,
  busy,
  onTypedChange,
  onAdvance,
  onConfirm,
  onCancel,
}: {
  step: Exclude<DeleteStep, 'closed'>;
  scale: number;
  stageWidth: number;
  stageHeight: number;
  typed: string;
  typedOk: boolean;
  busy: boolean;
  onTypedChange: (value: string) => void;
  onAdvance: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const panel: StageBox = {
    left: stageWidth * DIALOG_LEFT,
    top: stageHeight * DIALOG_TOP,
    width: stageWidth * DIALOG_WIDTH,
    height: stageHeight * DIALOG_HEIGHT,
  };

  /*
   * The buttons, in stage space, inside the panel: two side by side at its foot. Their size is in
   * fractions of the panel rather than of the canvas — the panel is invented, so everything inside
   * it is too, and this is the one place in the file where that is the honest thing to say.
   */
  const buttonHeight = panel.height * 0.17;
  const buttonGap = panel.width * 0.04;
  const buttonWidth = (panel.width * 0.76 - buttonGap) / 2;
  const buttonTop = panel.top + panel.height - buttonHeight - panel.height * 0.09;
  const buttonsLeft = panel.left + panel.width * 0.12;

  const cancelRect: StageBox = { left: buttonsLeft, top: buttonTop, width: buttonWidth, height: buttonHeight };
  const confirmRect: StageBox = {
    left: buttonsLeft + buttonWidth + buttonGap,
    top: buttonTop,
    width: buttonWidth,
    height: buttonHeight,
  };

  const title = step === 'first' ? 'Delete account?' : step === 'second' ? 'Are you sure?' : 'Type DELETE to confirm';

  const body =
    step === 'first'
      ? 'This resets Lyra to its first-launch state: your level, coins, purchases and equipped cosmetics all go.'
      : step === 'second'
        ? 'This erases your level, coins, purchases and equipped cosmetics. Continue?'
        : 'Type DELETE below. This is the last step — there is no undo.';

  return (
    <View style={StyleSheet.absoluteFill} testID="settings-deleteDialog">
      {/*
       * The scrim. A press cancels, so the dialog can never become a dead end.
       *
       * `accessibilityState` was the one genuine state gap of phase 9's milestone 8: the scrim is
       * `disabled` while the wipe is in flight, and without the state a screen reader would offer a
       * cancel that cannot cancel. The audit in `src/ui/accessibilityAudit.test.ts` is what now
       * keeps a `disabled` control from losing its state again.
       */}
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: neon.scrim }]}
        accessibilityRole="button"
        accessibilityLabel="Cancel deleting the account"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onCancel}
        testID="settings-delete-scrim"
      />

      <MenuCard
        rect={panel}
        cornerRadius={radii.modal * scale}
        texture="grain"
        borderColor={neon.danger}
        testID="settings-deleteCard">
        <View style={[styles.dialogBody, { padding: panel.height * 0.08 }]}>
          <Text style={[styles.dialogTitle, { fontSize: Math.max(11, 26 * scale) }]}>{title}</Text>
          <Text style={[styles.dialogText, { fontSize: Math.max(9, 18 * scale) }]}>{body}</Text>

          {step === 'typed' ? (
            /*
             * The phase's only keyboard interaction: `autoFocus` so the field is ready, characters
             * capitalised because the word is, and no autocorrect — a corrected `DELETE` would be
             * a different word than the one being asked for.
             */
            <TextInput
              value={typed}
              onChangeText={onTypedChange}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              editable={!busy}
              returnKeyType="done"
              // `editable` is the field's `disabled`: while the wipe is in flight the field will
              // not take a keystroke, and a reader that offered one would be lying.
              accessibilityState={{ disabled: busy }}
              placeholder={DELETE_WORD}
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Type DELETE to confirm"
              testID="settings-deleteInput"
              style={[
                styles.dialogInput,
                {
                  left: panel.width * 0.12,
                  width: panel.width * 0.76,
                  top: panel.height * 0.56,
                  height: panel.height * 0.14,
                  fontSize: Math.max(10, 20 * scale),
                },
              ]}
            />
          ) : null}
        </View>

        <PillButton
          label="Cancel"
          variant="ghost"
          rect={cancelRect}
          scale={scale}
          disabled={busy}
          onPress={onCancel}
          testID="settings-deleteCancel"
        />

        {/* The destructive press is the third step's, and it is inert until the word matches. */}
        {step === 'typed' ? (
          <PillButton
            label="Delete account"
            variant="danger"
            rect={confirmRect}
            scale={scale}
            disabled={!typedOk || busy}
            onPress={onConfirm}
            testID="settings-deleteConfirm"
          />
        ) : (
          <PillButton
            label="Delete"
            variant="danger"
            rect={confirmRect}
            scale={scale}
            disabled={busy}
            onPress={onAdvance}
            testID="settings-deleteNext"
          />
        )}
      </MenuCard>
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
  heading: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  labelBox: {
    position: 'absolute',
    justifyContent: 'center',
  },
  label: {
    color: colors.textPrimary,
    letterSpacing: 0.4,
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
  dialogBody: {
    flex: 1,
  },
  dialogTitle: {
    color: colors.textPrimary,
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  dialogText: {
    marginTop: 8,
    color: colors.textSecondary,
    lineHeight: 22,
    includeFontPadding: false,
  },
  dialogInput: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: neon.danger,
    borderRadius: 6,
    backgroundColor: neon.card,
    color: colors.textPrimary,
    fontFamily: fonts.mono,
    letterSpacing: 2,
    paddingHorizontal: 10,
    includeFontPadding: false,
  },
});
