# Wireframe Notes and Annotations

This file preserves the handwritten notes, labels, and design intent from the four low-fidelity wireframe sketch sheets. The machine-readable screen layouts are in `wireframes/`. Bracketed text (for example, `[NAME]`) marks a placeholder that was written that way in the sketch.

## Source Overview

| Sheet | Sheet title | Screens on sheet | JSON output |
|---|---|---|---|
| 1 | Gameplay and Results | Gameplay, Results, Rewards | `01_gameplay_screen.json`, `02_results_screen.json`, `03_rewards_screen.json` |
| 2 | Song Select and Home Menu | Start, Song Select, Home Menu | `06_start_screen.json`, `04_song_select.json`, `05_home_menu.json` |
| 3 | Shop, Settings, and Customization | Shop, Skin Detail Pop-up, Game/App Settings | `07_shop.json`, `08_skin_detail_popup.json`, `09_settings.json` |
| 4 | Customization Menu | Customization | `10_customization_menu.json` |

The sketch pages are numbered by hand in circles: 1, 2, 3, and 4.

---

## Sheet 1: Gameplay and Results

### Gameplay Screen

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Pause button | “Pause (make sure it's far enough away so that people don't press it on accident)” |
| Bottom-center bar | “Health Bar” |
| Blank center of playfield | “Background can play the song's mv (if applicable) or a less distracting bg image (can be toggled)” |
| Central star | “Break (center of screen). Faint white star appears, center star expands to fill the outer rim.” |
| Results/grade area | “(grading is SS,S,A,B,C,D,F)” |
| Note-design legend | “Default skin; more can be unlocked” |

Visible UI copy: `Score`, `1234000`, `Combo`, `34`, `Perfect!!`, `Pause` (pause-bars icon), and the health-bar label.

#### Note Designs Legend

The legend is drawn outside the gameplay screen on the right-hand side of Sheet 1. It defines the default skin.

| Note | Sketch description | Handwritten note |
|---|---|---|
| Tap | Concentric red-and-white ring/donut. | — |
| Flick Inward | Teal/cyan ring with a small white arrow pointing inward. | — |
| Slide Up/Down | Vertical chain of gold/amber chevrons ending in a gold star. | “Points in direction of slide” and “Signifies start of slide” |
| Hold Note | Purple filled capsule with a white star at its right end. | — |
| Break | Large outlined star at screen center with a small rainbow star inside. | “Faint white star appears, center star expands to fill the outer rim.” |

Color is used only in this note legend and the difficulty legend on Sheet 2; the screen wireframes themselves are otherwise graphite pencil.

> **Revised after the sketch.** The legend was drawn as "Flick Outward" — a teal ring with an arrow pointing outward/right, flicked toward the screen edge. It is now canonically **Flick Inward**: the arrow points inward and the player flicks toward the screen centre. The direction was flipped after review; `lyra/docs/wireframe-mapping.md` records it as a deviation from what the pencil drew, and the art, the judgement rule and the on-device check all moved together.

### Results Screen

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Grade/stamp area | “Stamp that shows Clear, Full Combo (FC) or All Perfect (AP)” |
| Mascot/partner illustration | “Mascot/Partner (can be toggled off) — if off, slot will show image of song disk jacket” |
| Arrow to next screen | “→ Rewards Screen” |
| Above card | “(grading is SS,S,A,B,C,D,F)” |

Visible UI copy: `RESULTS`, `Song ~~~`, `Difficulty EXPERT`, `Perfect 152`, `Good 27`, `Bad 15`, `Miss 30`, `Combo 125`, `GRADE A`, `CLEAR`, `Great Work!!`.

### Rewards Screen

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Top progress bar | “Level Progress bar” |
| Coin panel | “also reflects coins earned from missions” |
| Left of card | “Rewards Screen” |
| Bottom navigation | “to home menu” and “to Song Select” |

Visible UI copy: `+125`, `LV 21`, `Coins + 10`, `Owned: 10,123`, `Shop`, `Daily Missions`, `(2/4)`, `to home menu`, `to Song Select`.

---

## Sheet 2: Song Select and Home Menu

### Start Screen

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Top-right hamburger/settings button | “Settings menu; should have options to transfer account + clear cache” |
| Left of splash panel | “Start Screen” |

Visible UI copy: `[LOGO]`, `Tap  to  start`.

### Song Select

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Home icon | “home menu” |
| Left carousel edge | “looks like a DJ Disk” |
| Difficulty-color key | “Difficulty Colors — Easy (purple), Normal (teal/blue), Hard (orange/brown), Expert (red/pink)” |
| Difficulty scale | “Difficulty is on 1→16+ scale; each difficulty has a + ver. eg (1, 1+, 2, 2+ ... 15, 15+)” |
| Left of screen card | “Song Select” |

Visible UI copy: `SONG NAME`, `ARTIST`, `Begin`, four song rows with difficulty numbers, and four difficulty-color circles.

The difficulty medallions use the same four colors as the key: purple, teal/blue, orange/brown, and red/pink.

### Home Menu

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Mascot illustration | “Mascot/Partner” |
| Bottom-left home glyph | “Return to Start Screen” |
| Left of screen card | “Home menu” |

Visible UI copy: `Rhythm Game`, `Customization`, `Profile`, `Settings`, `Shop`.

---

## Sheet 3: Shop, Settings, and Customization

### Shop

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Skins grid | “When tapped, puts a pop-up” |
| Between Skins and Partner | “Swipe down” beside a downward arrow |
| Partner grid | “Also has a pop-up like the skins” |
| Below Partner card | “[can also buy special SFX for rhythm gameplay]” |
| Left of screens | “Shop” |

Visible UI copy: `Skins`, `Partner`, coin balances `10,123`, skin names `Pastel`, `Tropical`, `Primary`, prices `5000`, and `SOLD`. Both the third skin and the second partner are crossed out/sold out.

### Skin Detail Pop-up

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Modal | “When tapped, puts a pop-up” |
| Circular preview button | “Button shows a preview of the skin” |

Visible UI copy: `Tropical`, `[Flavor text]`, `5000`, and an `X` close control.

### Settings

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Left of the two cards | “Settings” |
| Gap between cards, by down arrow | “Scroll” |
| Delete account button | “prompt MULTIPLE TIMES to make sure” |

Visible UI copy and values:

- `Settings` tab.
- `Game Settings:`
  - `Note Speed: [11.0] +0.1 / -0.1`
  - `Offset: [0] +0.1 / -0.1`
  - `Background Brightness: [50] +10 / -10`
  - `Tap Sounds: [On]`
- `App settings:`
  - `Mascot: [On]`
  - `BGM Volume:` slider marked `0`, `75`, `100`, knob at `75`.
  - `SFX Volume:` slider marked `0`, `73`, `100`, knob at `73`.
  - `Profile Settings:`
  - `Delete account` button.
- Each card has a circled `X` close control in its top-right corner.

The `73` on the SFX slider is a small hand-written value; `75` is written above the BGM slider.

---

## Sheet 4: Customization Menu

### Customization Menu

Handwritten notes and callouts:

| Anchor | Note |
|---|---|
| Default skin card | “Tap to show selection” |
| To Shop button | “button to go to Shop” |
| Pastel/Tropical cards | “Greyed out” |
| Right edge, by downward arrow | “Scroll” |
| Whole card | “looks very similar to Shop screen” |
| Left of card | “Customization menu” |

Visible UI copy:

- `Skins` tab.
- `to Shop` button.
- Skins: `Default`, `Primary`, `Pastel (Not Owned)`, `Tropical (Not Owned)`.
- `Partner` tab.
- Two partner cards with no visible name labels.
- Pastel, Tropical, and the second partner are hatched and crossed out.

The screen deliberately mirrors the Shop layout, but its job is selection/equipping rather than purchasing. The exact selected-state treatment is not drawn; the annotation states that tapping should show selection.

---

## Cross-Screen Flows Recorded in the Sketches

- Start → Home menu.
- Start → Settings via hamburger/settings button.
- Home → Rhythm Game/Song Select, Customization, Profile, Settings, Shop.
- Song Select → Gameplay via Begin.
- Gameplay → Results when the song ends or health is depleted.
- Results → Rewards via the right arrow.
- Rewards → Home menu, Song Select, or Shop.
- Shop → Skin Detail Pop-up via any item.
- Shop ↔ Customization via the shared Shop/Customization layout and buttons.
- Customization → Shop via “to Shop”.
- Settings → previous screen via X, and Delete account → confirmation prompts.

## Design Notes Captured Across Multiple Screens

- The game uses a landscape mobile layout with rounded screen cards.
- Default note skin uses color-coded note types; more skins can be unlocked.
- Grade scale is `SS, S, A, B, C, D, F`.
- Difficulty uses a `1` to `16+` scale, with a `+` version of each difficulty.
- Difficulty colors are Easy = purple, Normal = teal/blue, Hard = orange/brown, Expert = red/pink.
- The mascot/partner can be turned off; when off, the results slot should show the song disk jacket instead.
- Sold-out shop items are crossed out; unowned customization items are greyed out and hatched.
- Delete account is intentionally high-friction: prompt multiple times to make sure.
