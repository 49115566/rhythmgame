# Wireframe mapping

`wireframes/*.json` are the **layout contract** and are read-only input: `project-description.md`
§5.2 says the wireframe files "stay exactly as they are and act as the layout contract; a short
`lyra/docs/wireframe-mapping.md` records which screen implements which spec file and where the
implementation deviates, and why."

This is that record. One row per screen: which spec file it implements, and every place the built
screen deliberately departs from it, with the reason. A screen with no deviations still gets a row,
because "this one matches" is information the next phase needs.

**A deviation listed here is a decision, not a to-do.** Anything not listed is either implemented
as specified or not built yet — the second is what the phase plans track, and it does not belong in
this table.

---

## The canvas, and why a deviation is possible at all

The specs describe a **1600 × 1000 (16:10) landscape canvas** and express positions as
`bounds_pct`, percentages of that canvas (`project-description.md` §3.8). Three things follow, and
they are what make the rows below readable:

- A `bounds_pct` value is a **percentage**, so it survives a canvas of any width. What does *not*
  survive is converting it through the fixed 1600 — a percentage of 2027 is a different number of
  pixels. Phase 4's milestone 2 fixed the HUD's conversion to take the canvas it is a percentage of
  (`Hud.tsx#stageStyle`), so every `bounds_pct` still lands where the spec put it, *relative to the
  canvas*.
- The menus keep the wireframe's 16:10 stage (`DesignStage`'s default `aspect`), so their rows will
  have little to record. Gameplay is the exception: phase 4 makes its canvas a device fact.
- A "deviation" below is therefore about **the canvas and the geometry drawn on it**, not about the
  HUD's percentages — those are unchanged everywhere.

---

## Screens

| Screen | Route | Spec file | Deviations |
|---|---|---|---|
| Gameplay | `/game` | `wireframes/01_gameplay_screen.json` | One: the playfield's horizontal extent. See below. |

### Gameplay — `/game` → `wireframes/01_gameplay_screen.json`

**The playfield's horizontal inset moves from `{x: 27, w: 46}` to a device-width playfield.**

The spec places the playfield at `bounds_pct {x: 27, y: 14, w: 46, h: 68}` — 27 % in from the left
edge, 46 % of the canvas wide. The build instead draws it at

```
inset      = clamp(round(PLAYFIELD_INSET_FRAC × canvasWidth), PLAYFIELD_INSET_MIN_PX, PLAYFIELD_INSET_MAX_PX)
playfield  = { x: inset, y: 140, w: canvasWidth − 2·inset, h: 680 }
```

with `PLAYFIELD_INSET_FRAC = 0.03` and the clamp at 40–120 design px (`src/game/geometry.ts`). At
the 2027-wide canvas a measured phone implies, that is a 61 px inset and a 1905-wide playfield:
**94 % of the canvas**, against the spec's 46 %.

**Why.** This is the phase's own instruction rather than a rendering preference: phase 4 exists to
"resolv[e] failing phase 3 exit gate / Makes gameplay space span phone width rather than be square".
On the measured device the spec's 46 % produced a 272 × 252 pt playfield — 36 % of the available
width and square to within 8 %, so a third of the screen was playfield, a fifth was letterbox, and
the rest was unused. Keeping `x: 27, w: 46` on a device-width canvas would preserve the *number* and
lose the *point*: two thirds of a 19.5:9 phone would still be empty. Decision 1 of
`phase-4-implementation-plan.md` makes gameplay's canvas "1000 design units tall and as wide as the
device" for exactly this reason, and `geometry.ts` is where that arithmetic lives.

**What is preserved**, field by field, so a reader can check the deviation is confined to `x`:

- **The vertical extent.** The playfield is still `y = 140`, `h = 680` → `y = 820` in a 1000-tall
  canvas. The spec's `bounds_pct.y = 14` and `h = 68` are those numbers exactly. Widening moves `x`
  only.
- **The vanishing point's role.** `vanishing_point_pct {x: 50, y: 48}` is read canvas-relative, and
  the build keeps it so: the vanishing point *is* the playfield centre, `(canvasWidth / 2, 480)`,
  which is 48 % of the canvas height at any width. The four lane rays still radiate from it to the
  playfield's four corners, which is the spec's own description of the perspective. `geometry.ts`
  computes `centre` and `vanishingPoint` as two separate expressions from the same inputs so their
  equality is a free assertion, and `geometry.test.ts` asserts it at every tested width.
- **The four corner targets.** Still four, still at the playfield's corners — but inset inward along
  their lanes by `layout.targetInset` (195 design px at the reference width, 238 on a measured
  phone, 299 on a wide tablet). The spec says only that "targets sit at the playfield corners"; a
  target drawn *at* the corner puts half its ring outside the playfield, and since phase 4's
  milestone 4 the ring *is* the 80 px touch radius, so it would draw off the canvas entirely.
  Along-lane inset changes no angle (the inset point is on the `from → corner` segment) and no
  timing (judgement is time-based), so it is visual only. The inset is **derived** rather than
  pinned — `max(120, ceil(radius / min(|ux|, |uy|)))` — because the axis-aligned clearance a lane
  buys per unit of inset shrinks as the canvas widens, so no single constant clears the ring at
  every width.
- **Every HUD `bounds_pct`.** `HUD_PCT` in `src/render/Hud.tsx` is copied verbatim from
  `01_gameplay_screen.json`: score label `{31,10,10,5}`, score value `{30,14,14,6}`, combo label
  `{49,13,9,5}`, combo value `{50,17,7,5}`, judgement `{48,21,12,5}`, pause `{60,11,4,6}`, health bar
  `{38,83,24,4}`. Not one value changed. They are now converted through `StageMetrics.canvas` rather
  than the fixed 1600, so each box sits at the same fraction of whatever canvas it is a percentage
  of.

**Recorded consequence — the composition does move, and this phase does not fix it.** Preserving
every percentage is not the same as preserving the picture. The spec's HUD was laid out *around* a
46 %-wide playfield: the score label at 31–41 % and the pause button at 60–64 % sit near its edges,
and the combo and judgement sit over its upper middle. On a 94 %-wide playfield those boxes now float
over open background — the corner targets have moved out to 8.6 % and 91.4 % (measured at 2027) — so
the screen reads as a HUD in the right *places* but not yet as a composed screen. Phase 5 (the
playfield's production art, including the wireframe's playfield rectangle, rails and corner brackets)
and phase 6 (menus and their layout pass) own that; recording it here is what keeps it a known state
rather than a surprise.

**Recorded limitation — a narrow stage reverses the deviation.** `gameplayLayout`'s inset has a
40 px floor, which binds below `40 / 0.03 ≈ 1333` design px wide. A stage narrower than about 4:3
would therefore keep a fixed 40 px inset while the canvas shrank, so the playfield would stop
spanning — the opposite regression. It is not reachable on a landscape phone (the narrowest
supported aspect is 16:10 at 1600, where the fraction and the floor meet), so this is a documented
edge rather than a code path; a future portrait or split-screen mode would have to revisit the clamp.

---

## Adding a row

When a later phase deviates, add the row to the table and a section under it with the same four
parts: **what moved** (the spec's value and the build's), **why** (the decision that authorised it,
by phase and number), **what is preserved** (field by field), and any **recorded consequence** the
deviation creates that this phase is not fixing. The point of the file is that a reader can tell a
deliberate departure from a bug without reading the diff.
