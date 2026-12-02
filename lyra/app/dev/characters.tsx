/**
 * `/dev/characters` — the mascot and the pet, at the size Home will draw them. Phase 6,
 * milestone 4.
 *
 * **One file beyond this milestone's declared list**, and the reason is that the milestone's
 * claim is a *moving* picture. `pose.test.ts` proves the amplitudes, the periods, the blink
 * window and the two seeds, and `typecheck` proves the Skia props are well formed — neither
 * can tell you whether the arm swings from the shoulder or from the middle of the chest, or
 * whether the hair pivots at the skull. Rotation pivots are exactly the failure that is
 * invisible in a still frame and invisible to arithmetic: a group rotating about the origin
 * swings off the body, and every assertion in `pose.test.ts` still passes.
 *
 * So this route exists to be *looked at*. It is on `app/dev/clock.tsx`'s precedent (phase 3
 * milestone 2's measurement screen, which is also a route that is not part of any shipped
 * flow), and it draws nothing the milestone's components do not already draw: it composes
 * them at `05_home_menu.json`'s own boxes, on one clock, inside one canvas — which is the
 * composition milestone 6 will build, done once here so it can fail early.
 *
 * # Why it is reached by typing the path
 *
 * `app/index.tsx`'s diagnostics strip lists `/dev/clock` and `/spike`, and it belongs to
 * milestone 6 (the plan moves that strip to `/home`). Adding a third link there would be
 * editing another milestone's file for this milestone's convenience, so this route is
 * reached at `/dev/characters` and milestone 6 can list it when it owns the strip. That is
 * the same trade `/spike` made in phase 3 — and, unlike `/dev/clock`'s missing default
 * export in phase 3, the default export below is the thing that makes the route exist at all.
 *
 * # The controls are the props
 *
 * `pose` and `muted` are decision 7's props with no consumer until Results and the Shop's
 * previews, so the two toggles are what prove they *work* rather than merely typecheck. A
 * toggle is React state in a dev route on purpose: the characters themselves take no state,
 * which is the claim `pose.test.ts` scans for.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, useClock } from '@shopify/react-native-skia';

import { pctRectToCanvas } from '@/game/geometry';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts } from '@/ui/theme';
import { Mascot } from '@/render/characters/Mascot';
import { Pet } from '@/render/characters/Pet';
import { MASCOT_BOX_PCT, PET_BOX_PCT, characterFit } from '@/render/characters/pose';
import { SONG_PALETTE } from '@/render/songPalette';

/** The route. `DesignStage` must be a screen's root, so the panel is a child of it. */
export default function CharactersRoute() {
  return (
    <DesignStage>
      {metrics => (
        <View style={styles.route}>
          <CharacterStage metrics={metrics} />
          <View style={styles.controls}>
            <CharacterPanel metrics={metrics} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the start screen"
            onPress={() => router.replace('/')}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <Text style={styles.backText}>‹ start</Text>
          </Pressable>
        </View>
      )}
    </DesignStage>
  );
}

/**
 * The two characters, drawn where `05_home_menu.json` puts them.
 *
 * One canvas, one clock — the same shape Home needs, which is what makes this a harness for
 * the *composition* and not just for two components. The rects are the wireframe's own
 * percentages through `pctRectToCanvas`, then the stage's scale, so the picture is the
 * picture at whatever device this runs on: the mascot 384 × 530 design px, the pet 384 × 120
 * at its feet, overlapping as the wireframe draws them.
 */
function CharacterStage({ metrics }: { metrics: StageMetrics }) {
  const [pose, setPose] = useState<'idle' | 'thumbs-up'>('idle');
  const [muted, setMuted] = useState(false);

  /*
   * Skia's own frame clock, in ms — the menu clock milestone 6 will pass. One value drives
   * both characters, which is why neither registers a `useFrameCallback` of its own.
   */
  const clock = useClock();

  const mascotRect = scaleRect(pctRectToCanvas(MASCOT_BOX_PCT), metrics.scale);
  const petRect = scaleRect(pctRectToCanvas(PET_BOX_PCT), metrics.scale);

  return (
    <>
      <Canvas style={StyleSheet.absoluteFill}>
        {/*
         * The pet first, then the mascot: the wireframe's pet overlaps the mascot's lower
         * legs, and the ink order that reads as "at its feet" is the pet in front.
         */}
        <Group transform={[{ translateX: petRect.x }, { translateY: petRect.y }]}>
          <Pet width={petRect.width} height={petRect.height} clock={clock} muted={muted} />
        </Group>
        <Group transform={[{ translateX: mascotRect.x }, { translateY: mascotRect.y }]}>
          <Mascot
            width={mascotRect.width}
            height={mascotRect.height}
            clock={clock}
            songPalette={SONG_PALETTE['neon-skyline']}
            pose={pose}
            muted={muted}
          />
        </Group>
      </Canvas>

      <View style={styles.toggles}>
        <Toggle
          label={`pose: ${pose}`}
          onPress={() => setPose(current => (current === 'idle' ? 'thumbs-up' : 'idle'))}
        />
        <Toggle label={muted ? 'muted: on' : 'muted: off'} onPress={() => setMuted(current => !current)} />
      </View>
    </>
  );
}

/** The numbers, so the harness can be read as well as watched. */
function CharacterPanel({ metrics }: { metrics: StageMetrics }) {
  const mascotRect = scaleRect(pctRectToCanvas(MASCOT_BOX_PCT), metrics.scale);
  const petRect = scaleRect(pctRectToCanvas(PET_BOX_PCT), metrics.scale);
  const mascotFit = characterFit(pctRectToCanvas(MASCOT_BOX_PCT), mascotRect.width, mascotRect.height);

  return (
    <>
      <Text style={styles.title}>Characters</Text>
      <Text style={styles.subtitle}>
        phase 6 · milestone 4 · stage {Math.round(metrics.stageWidth)} × {Math.round(metrics.stageHeight)} · scale{' '}
        {metrics.scale.toFixed(3)}
      </Text>
      <Text style={styles.readout}>mascot  pct 47,22,24,53 → {fmtRect(mascotRect)} stage px</Text>
      <Text style={styles.readout}>pet     pct 48,68,24,12 → {fmtRect(petRect)} stage px</Text>
      <Text style={styles.readout}>mascot fit scale {mascotFit.scale.toFixed(3)} (uniform, centred)</Text>
      <Text style={styles.note}>
        Bob, sway, wave and blink come from `pose.ts` on a caller-supplied clock; none of the four is React
        state. Watch the hair at the top of the skull and the raised hand at the wrist — a pivot in the wrong place
        swings the whole limb off the body, and that is the one thing no test here can see.
      </Text>
    </>
  );
}

/** A design-px rect on the stage's own px. */
function scaleRect(rect: { x: number; y: number; width: number; height: number }, scale: number) {
  return { x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale };
}

function fmtRect(rect: { x: number; y: number; width: number; height: number }): string {
  return `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}×${Math.round(rect.height)}`;
}

function Toggle({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
      <Text style={styles.toggleText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  route: { flex: 1 },
  controls: { position: 'absolute', left: 16, bottom: 16, maxWidth: 420 },
  toggles: { position: 'absolute', left: 16, top: 16, flexDirection: 'row', gap: 8 },
  title: { color: colors.textPrimary, fontSize: 22, letterSpacing: 1, marginBottom: 4 },
  subtitle: { color: colors.textSecondary, fontSize: 12, marginBottom: 10 },
  readout: { color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 12, marginBottom: 2 },
  note: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 10 },
  toggle: {
    borderColor: colors.stageBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  toggleText: { color: colors.textPrimary, fontSize: 13 },
  pressed: { backgroundColor: colors.background },
  back: {
    position: 'absolute',
    right: 16,
    top: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderColor: colors.stageBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  backText: { color: colors.textPrimary, fontSize: 13 },
});
