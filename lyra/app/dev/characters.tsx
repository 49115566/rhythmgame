/**
 * `/dev/characters` — all four characters, at the sizes their hosts will draw them. Phase 6,
 * milestones 4 and 5.
 *
 * **One file beyond this milestone's declared list**, and the reason is that the milestone's
 * claim is a *moving* picture. `pose.test.ts` proves the amplitudes, the periods, the blink
 * window and the four seeds, and `typecheck` proves the Skia props are well formed — neither
 * can tell you whether the arm swings from the shoulder or from the middle of the chest, whether
 * the hair pivots at the skull, or whether Partner One reads as the pet wearing leaves. Rotation
 * pivots and silhouettes are exactly the failures that are invisible in a still frame and
 * invisible to arithmetic: a group rotating about the origin swings off the body, and every
 * assertion in `pose.test.ts` still passes.
 *
 * So this route exists to be *looked at*. It is on `app/dev/clock.tsx`'s precedent (phase 3
 * milestone 2's measurement screen, which is also a route that is not part of any shipped
 * flow), and it draws nothing the components do not already draw: it composes them at the
 * wireframe's own boxes, on one clock, inside one canvas — which is the composition milestone 6
 * will build, done once here so it can fail early.
 *
 * # Milestone 5 added the partners, and the registry is now exercised
 *
 * The milestone-4 version of this route drew the mascot and the pet. Milestone 5's two partners
 * are otherwise **invisible until Home exists**: nothing in the app draws them yet, so without
 * this route the claim "Pip is worth 10,000 coins" rests on a device pass nobody has a screen
 * for. So the equipped character in Home's own mascot slot is now resolved **through
 * `CHARACTERS`** — the registry's first consumer, which is also what proves it resolves at all —
 * and the two Shop/Customization previews are drawn at their card size underneath.
 *
 * `partner-two` is drawn `muted`, because `muted` is the prop it is actually drawn with: it is
 * SOLD, so every host is a locked or sold-out preview. The toggle flips that so the live
 * palette can be inspected too; milestone 8 owns what the real SOLD card does.
 *
 * # One consequence of the registry's shared props, made visible here
 *
 * `CharacterProps` deliberately has no `pose` (see `registry.ts`'s header — two of the three
 * components would implement it by ignoring it). So this harness reaches `Mascot` **directly**
 * for the pose toggle, and the registry for everything else. That is exactly the shape phase 7's
 * Results will take, and having it here means the consequence is a line of code rather than a
 * paragraph of intent.
 *
 * # Why it is reached by typing the path
 *
 * `app/index.tsx`'s diagnostics strip lists `/dev/clock` and `/spike`, and it belongs to
 * milestone 6 (the plan moves that strip to `/home`). Adding a link there would be editing
 * another milestone's file for this milestone's convenience, so this route is reached at
 * `/dev/characters` and milestone 6 can list it when it owns the strip.
 *
 * # The controls are the props
 *
 * `muted` and the equipped partner are decision 7's props and the catalogue's ids with no other
 * consumer yet, so the toggles are what prove they *work* rather than merely typecheck. A toggle
 * is React state in a dev route on purpose: the characters themselves take no state, which is the
 * claim `pose.test.ts` scans for.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, useClock } from '@shopify/react-native-skia';

import { pctRectToCanvas } from '@/game/geometry';
import { CUSTOMIZATION_LAYOUT } from '@/ui/menuLayout';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts } from '@/ui/theme';
import {
  COSMETIC_PARTNER_IDS,
  CUSTOMIZATION_PARTNER_ORDER,
  titleFor,
  type CosmeticPartnerId,
} from '@/state/cosmetics';
import { Mascot } from '@/render/characters/Mascot';
import { Pet } from '@/render/characters/Pet';
import { PartnerTwo } from '@/render/characters/PartnerTwo';
import { CHARACTERS } from '@/render/characters/registry';
import {
  MASCOT_BOX_PCT,
  PARTNER_ONE_BOX,
  PARTNER_TWO_BOX,
  PET_BOX_PCT,
  characterFit,
  type CharacterPose,
} from '@/render/characters/pose';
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

/** One step round the catalogue's partners, so the third press comes back to the mascot. */
function nextPartner(current: CosmeticPartnerId): CosmeticPartnerId {
  const index = CUSTOMIZATION_PARTNER_ORDER.indexOf(current);
  return CUSTOMIZATION_PARTNER_ORDER[(index + 1) % CUSTOMIZATION_PARTNER_ORDER.length];
}

/**
 * The characters, drawn where their hosts put them.
 *
 * One canvas, one clock — the same shape Home needs, which is what makes this a harness for the
 * *composition* and not just for four components. Home's two rects are the wireframe's own
 * percentages through `pctRectToCanvas`, then the stage's scale, so the picture is the picture at
 * whatever device this runs on. The partner previews use `CUSTOMIZATION_LAYOUT`'s own card rect —
 * the one invented-free place a partner is drawn at a fixed size today.
 */
function CharacterStage({ metrics }: { metrics: StageMetrics }) {
  const [pose, setPose] = useState<CharacterPose>('idle');
  const [muted, setMuted] = useState(false);
  const [equipped, setEquipped] = useState<CosmeticPartnerId>('mascot');

  /*
   * Skia's own frame clock, in ms — the menu clock milestone 6 will pass. One value drives every
   * character, which is why none of them registers a `useFrameCallback` of its own.
   */
  const clock = useClock();

  const mascotRect = scaleRect(pctRectToCanvas(MASCOT_BOX_PCT), metrics.scale);
  const petRect = scaleRect(pctRectToCanvas(PET_BOX_PCT), metrics.scale);

  // The two card previews, side by side along the bottom of the stage, at Customization's own
  // preview size (168 × 170 design px at the reference canvas).
  const cardRect = scaleRect(pctRectToCanvas(CUSTOMIZATION_LAYOUT.partnerOne), metrics.scale);
  const previewGap = cardRect.width * 0.12;
  const previewY = 820 * metrics.scale;
  const previewLeftX = 1180 * metrics.scale;
  const previewRightX = previewLeftX + cardRect.width + previewGap;

  /*
   * The registry's own resolution — the line milestones 6, 9 and 10 will write. `CHARACTERS` is
   * `Readonly<Record<CosmeticPartnerId, CharacterComponent>>`, so this cannot be `undefined` and
   * needs no fallback: that is the whole point of the total map.
   */
  const Equipped = CHARACTERS[equipped];
  /** Bound to locals because JSX tag names cannot be bracket expressions. */
  const PartnerOneCard = CHARACTERS['partner-one'];

  return (
    <>
      <Canvas style={StyleSheet.absoluteFill}>
        {/*
         * The pet first, then the partner: the wireframe's pet overlaps the mascot's lower legs,
         * and the ink order that reads as "at its feet" is the pet in front.
         */}
        <Group transform={[{ translateX: petRect.x }, { translateY: petRect.y }]}>
          <Pet width={petRect.width} height={petRect.height} clock={clock} muted={muted} />
        </Group>

        {/*
         * The equipped character in Home's slot. The mascot is drawn **directly** so the pose
         * toggle has something to toggle — `CharacterProps` has no `pose`, by design; every other
         * partner goes through the registry.
         */}
        <Group transform={[{ translateX: mascotRect.x }, { translateY: mascotRect.y }]}>
          {equipped === 'mascot' ? (
            <Mascot
              width={mascotRect.width}
              height={mascotRect.height}
              clock={clock}
              songPalette={SONG_PALETTE['neon-skyline']}
              pose={pose}
              muted={muted}
            />
          ) : (
            <Equipped
              width={mascotRect.width}
              height={mascotRect.height}
              clock={clock}
              songPalette={SONG_PALETTE['neon-skyline']}
              muted={muted}
            />
          )}
        </Group>

        {/* Partner One at Customization's card size, live: the purchasable one, drawn as it will be. */}
        <Group transform={[{ translateX: previewLeftX }, { translateY: previewY }]}>
          <PartnerOneCard width={cardRect.width} height={cardRect.height} clock={clock} />
        </Group>

        {/*
         * Vesper at the same card size, and `muted` — the treatment it is actually drawn with,
         * since it is SOLD and every host is a locked preview. Note the *height* binds the fit:
         * its box is 460 × 400, so a 168 × 170 card draws it at 0.365 with 84 px of side margin,
         * which is the widest margin of any host and worth seeing.
         */}
        <Group transform={[{ translateX: previewRightX }, { translateY: previewY }]}>
          <PartnerTwo width={cardRect.width} height={cardRect.height} clock={clock} muted />
        </Group>
      </Canvas>

      <View style={styles.toggles}>
        <Toggle
          label={`pose: ${pose}`}
          onPress={() => setPose(current => (current === 'idle' ? 'thumbs-up' : 'idle'))}
        />
        <Toggle label={muted ? 'muted: on' : 'muted: off'} onPress={() => setMuted(current => !current)} />
        <Toggle label={`equipped: ${titleFor(equipped)}`} onPress={() => setEquipped(nextPartner)} />
      </View>
    </>
  );
}

/** The numbers, so the harness can be read as well as watched. */
function CharacterPanel({ metrics }: { metrics: StageMetrics }) {
  const mascotRect = scaleRect(pctRectToCanvas(MASCOT_BOX_PCT), metrics.scale);
  const petRect = scaleRect(pctRectToCanvas(PET_BOX_PCT), metrics.scale);
  const cardRect = scaleRect(pctRectToCanvas(CUSTOMIZATION_LAYOUT.partnerOne), metrics.scale);

  const mascotFit = characterFit(pctRectToCanvas(MASCOT_BOX_PCT), mascotRect.width, mascotRect.height);
  const pipFit = characterFit(PARTNER_ONE_BOX, cardRect.width, cardRect.height);
  const vesperFit = characterFit(PARTNER_TWO_BOX, cardRect.width, cardRect.height);

  return (
    <>
      <Text style={styles.title}>Characters</Text>
      <Text style={styles.subtitle}>
        phase 6 · milestones 4 and 5 · stage {Math.round(metrics.stageWidth)} × {Math.round(metrics.stageHeight)} · scale{' '}
        {metrics.scale.toFixed(3)}
      </Text>
      <Text style={styles.readout}>mascot  pct 47,22,24,53 → {fmtRect(mascotRect)} stage px</Text>
      <Text style={styles.readout}>pet     pct 48,68,24,12 → {fmtRect(petRect)} stage px</Text>
      <Text style={styles.readout}>mascot fit scale {mascotFit.scale.toFixed(3)} (uniform, centred)</Text>
      <Text style={styles.readout}>
        pip     384×530 in a {Math.round(cardRect.width)}×{Math.round(cardRect.height)} card → fit {pipFit.scale.toFixed(3)}
      </Text>
      <Text style={styles.readout}>
        vesper  460×400 in the same card → fit {vesperFit.scale.toFixed(3)}
      </Text>
      <Text style={styles.readout}>registry keys: {COSMETIC_PARTNER_IDS.join(', ')}</Text>
      <Text style={styles.note}>
        Bob, sway, blink and the tuft and wing rotations come from `pose.ts` on a caller-supplied clock; none of it
        is React state. The equipped character is resolved through `CHARACTERS`, so the registry is exercised here
        before Home exists. Watch the leaf tufts at the crown and the raised hand at the wrist — a pivot in the
        wrong place swings the whole group off the body, and that is the one thing no test here can see.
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
  controls: { position: 'absolute', left: 16, bottom: 16, maxWidth: 460 },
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
