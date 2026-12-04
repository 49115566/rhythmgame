# Phase 7 — Verification and the written record

## What this phase is

The approved description's phase 7, in full:

> Run every gate in §11 from a clean tree and paste the reports where the existing documents keep
> them: the `charts:check` report into `chart-format.md`, the tunable table into `gameplay-tuning.md`.
> Write the new on-device checklist section into `lyra/docs/device-testing.md`, every item marked
> **NOT-RUN** with the reason stated. Record in `chart-format.md` whatever the re-authoring measured
> that contradicts what this description predicted — the concurrency numbers especially — as a
> correction rather than as a quiet edit.
>
> *Exit bar:* the §11 table reproduced with its real output; the checklist section present and honest
> about not having run; `git status` showing no generated file that `assets:check` or
> `charts:expand:check` would re-derive differently.

This is a **documentation and verification phase**. It writes no gameplay code, moves no constant, and
re-authors no chart. The one code file it touches is a test, and only because a guard in that test
would otherwise block the section the description orders written.

## State this plan is written against

Verified in this worktree at `47bd3de` ("Build milestone 2 of phase 6: The four §9 documents describe
the app as built…"), `git status --short` **empty**, node **v24.18.0**, tsx **4.23.15**,
`lyra/node_modules` **present**. Nothing this phase does needs a fresh `npm install`; if the build turn
finds `node_modules` absent, `npm install` in `lyra/` fetches 539 packages in ~12 s and leaves
`git status` empty afterwards (`node_modules/` is gitignored; `package-lock.json` does not move).

Documents as they stand, measured: `chart-format.md` **1158 lines** (sections §1–§11), `gameplay-tuning.md`
**1215 lines** (§1–§10), `device-testing.md` **1918 lines** (§1–§13).

### Every §11 gate, run by hand in this worktree

Not assumed. These are the commands, their exit codes and the lines they printed, and they are the
numbers the phase's own record must reproduce:

| Command | Exit | What it printed |
|---|---|---|
| `npm run typecheck` | 0 | nothing — clean |
| `npm test` | 0 | `ℹ tests 2063 · ℹ suites 494 · ℹ pass 2063 · ℹ fail 0 · ℹ skipped 0` |
| `npm run charts:check` | 0 | `charts:check — 16 chart(s) pass every rule`; 784 `· fold` lines; `per tier:` and `per song, tier order:` blocks |
| `npm run charts:check -- --self-test` | 0 | `charts:check --self-test: 24 case(s) — the fixture passes and every rule refuses its violation` |
| `npm run charts:expand:check` | 0 | 16 `✓ … matches its schedule, byte for byte` lines |
| `npm run assets:check` | 0 | `51 step(s) checked, 0 mismatch(es)`; `manifest.json byte-identical` |
| `npm run palette:check` | 0 | `matches tools/artgen/palettes.mjs for 4 songs × glow/wash` |
| `npm run telemetry:check` | 0 | `ok — 109 key paths, 10 kinds, 6 refusals, 4 tasks, 10 SUS items, 7 SEQ points` |
| `npm run deps:check` | 0 | `24 bundled modules checked, 0 mismatch(es)` |
| `npm run bundle:check` | 0 | `5300 KB JS · 8622 KB assets`; `38 expected, 38 present, 0 missing` |
| `npm run doc:check` | **1** | **one finding** — `9: the rung is "not chosen" …` |
| `npm run doc:check -- --self-test` | 0 | 8 of 8 `ok` |

Two things about that table are worth reading rather than skimming:

- **`doc:check` is red for exactly its one pre-existing reason and nothing else.** The description's
  bar (§11) is "the one pre-existing `§9` rung finding, and **no new finding**", and the count is
  **1 finding**. This is the number phase 7 must keep at 1, and the reason any table it writes into
  `gameplay-tuning.md` has to respect `check-tuning-doc.mjs`'s cell rules rather than merely adding
  prose.
- **`doc:check --self-test` is green (8 of 8), where phase 6's plan found it red at four FAILs.** Phase
  6 milestone 1 repaired `GESTURES` and the fixture. Nothing here needs to.

### What phase 6 already did, so this phase does not redo it

The description's §9 says four documents describe the app as built, and phase 6 landed them. Confirmed
in the tree: `gameplay-tuning.md` §7.4 is the gesture rows and already carries the three
`LANE_CHANGE_*` names; `deviceQa.test.ts` already asserts `['flick', 'laneChange']`; the tuning
checker's `GESTURES` is the five. A repo-wide search for `slideFlickShareMax` returns **0**. So phase
7's job on those documents is **verification and the run's record**, not the vocabulary sweep — that
sweep is done.

## Four measurements that shape the work

### 1. `chart-format.md` §10.1 already reproduces byte-for-byte

I extracted the §10.1 fenced block from the committed document (32 lines after dropping the `· fold`
lines), ran `charts:check` myself, dropped the same 784 `· fold` lines from the fresh output, and
diffed: **identical**. Two phases of code change since `d673604` have not moved one character of the
report. So the refresh is a **re-verification with new provenance**, not a rewritten block — and "it
reproduces exactly" is the strongest form of the no-drift claim, worth saying in as many words rather
than pasting a second copy beside the first.

The report carries **two `✗` lines** in `per song, tier order:` (`neon-skyline` and `overclock`, "the
same-lane gap does not fall with the tier"). They are in the committed block already and §10.4
diagnoses them. The fresh run has them too. They are a **recorded measurement of a passing gate**, and
the refreshed section must say so again at the new date so a reader does not read them as this phase's
regression.

### 2. `charts:check --self-test` is 24 cases; `chart-format.md` §10.5 says 18

`chart-format.md:1047` reads "exits **0** with all 18 cases". The measured count is **24**. That is a
stale figure in a document this phase owns, and it is exactly the kind of quiet drift the exit bar is
about — a number nobody re-derived. Correct it in place.

### 3. `maxConcurrent` stayed at 1 on all sixteen charts — and §5.1 already says so

This is the measurement the description flags "especially". Re-derived here by the edge sweep §5.1
documents (interval `[timeMs, timeMs + durationMs]`, an end counted before a start at the same
instant): **peak 1 on every one of the sixteen charts.** The description (§8, "Hold concurrency")
predicted the re-authoring would push it to **2 or 3**, because holds went from one beat to one-to-two
bars and two ringing holds could then overlap.

`chart-format.md` §5.1 lines 411–431 **already record this**, and record it well: the method, the
reason it reads 1, and the explicit judgement that "this is a **confirmation, not a correction**". So
this phase does not get to re-announce it as news, and must not restate the number in a second place —
this document's own rule (`deviceQa.test.ts`'s "§13 cites §12 for the frame rate rather than restating
it") forbids two owners for one measurement. The corrections section **names the contradiction and
cites §5.1**.

### 4. Two contradictions the description predicted that are *not* yet recorded

These are the phase's genuine new findings, and both are arithmetic off the committed JSON:

- **Every hold is exactly one bar — 63 of 63.** The description §7 says holds are re-timed "to half a
  bar to two bars, typically about one bar". Measured distinct `durationMs` per song: **1600** (Bloom
  Theory, 150 BPM), **1428/1429** (Neon Skyline, 168), **1379/1380** (Overclock, 174),
  **1714/1715** (Pixel Heart, 140) — one value per song to within 1 ms, i.e. **1.000 bar everywhere**
  (Pixel Heart's easy/hard overlap at 1714 with its siblings splitting 1714/1715). The band's lower
  half and upper half are unused. The uniformity the re-authoring set out to break (v2: 13 distinct
  values, 200–858 ms, all one beat) has persisted as one value per song at one bar. That is inside
  §4.1's band, so it is not a gate failure — it is a prediction that did not come true, which is
  precisely what §8 exists to record.
- **Hold *count* did not fall: 63 → 63.** §7 says hold count "may fall to stay inside the tier's
  hold-share ceiling". Measured hold shares, printed per chart in the report, are **1–5 %** against
  ceilings of 15/20/25/25 %, so no fall was needed. Total notes **2296** across the sixteen charts
  (v2: 2047 tap / 63 hold / 48 break / 46 slide / 88 flick).

### The measured arc figures, for context rather than correction

Per-chart lane-change durations are 0.50 / 0.75 / 1.00 bars, all inside §4.1's half-to-two-bar band;
head-to-tail spacing minimums run 4.2 bars upward against `LANE_CHANGE_MIN_SPACING_BARS = 4`; the
`per tier:` block reads arcs 1/2/3/4 for easy/normal/hard/expert with spacing ≥ 9.1 / 4.2 / 4.2
bars. Counts are 1/2/3/4 per tier, 40 arcs across the set against the 46 retired slides. §5.2 already
carries all of this. Nothing here is a contradiction.

## The structural constraint that decides the checklist section's shape

`lyra/src/ui/deviceQa.test.ts` reads `docs/device-testing.md` and asserts, at lines 209–220, that
**§13 is the last numbered section**:

```js
const numbers = [...DEVICE_DOC.matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
assert.equal(numbers[numbers.length - 1], 13, `the last numbered section is §${…}; the walk must be the end of the record`);
assert.equal(numbers.filter(number => number === 13).length, 1, '§13 appears more than once');
```

The document's sections are currently `## 1` … `## 13`, where §10 is the *previous* run's phase 7
("Persistence across restarts (phase 7)"), §11 is phase 8's, §12 and §13 are phase 9's. **A new
section cannot be added without failing that assertion.** There are three ways out and the plan takes
the third:

1. **Append §14 and delete the rule** — a guard removed to make room for the thing it guarded against.
2. **Insert as §13 and renumber the playthrough to §14** — the walk stops being last, contradicting the
   rule's own rationale, and it rewrites 70 internal `§13.` cross-references (measured: 70 occurrences
   of `§13.` inside the file) that other sections depend on.
3. **Append §14 and change the rule to admit exactly one deliberate append**, keeping its intent: §13
   is present exactly once, and whatever follows it must be *this run's* checklist, dated, and every
   verdict `NOT-RUN`. §10, §11 and §12 were each added this way, after what was then the last section;
   the rule was written by phase 9 when the document looked finished.

Note also that §13's no-empty-cell rule and its "NOT MEASURED" vocabulary check are scoped to
`SECTION`, the §13 slice (`section13Of`, lines 104–112). Appending §14 keeps those reading the walk,
which is what they were written for; the new section carries its own equivalent rule in the same test
file.

**And a naming hazard.** `device-testing.md` §10 is titled "Persistence across restarts (phase 7)" —
the *previous* run's phase 7. This run's phase 7 is a different thing entirely. The new heading must
not say a bare "phase 7"; the milestone below disambiguates it.

## Where each paste goes, precisely

| Artefact | Home | Why there |
|---|---|---|
| The `charts:check` report, re-run | `chart-format.md` §10.1 | §10 is already "The report, as run at phase close", ruled by "a pasted report with no provenance is a number nobody can reproduce" |
| The §11 gate table with its real output | `chart-format.md`, a new **§10.6** | §10 owns the run and its provenance; §9 is the same document's accounting habit across phases. §10's own intro paragraph gains this run's provenance |
| The corrections | `chart-format.md`, a new **§8.4** | §8 is literally "Where the plan's numbers and the measurement differ" (§8.1–§8.3); a fourth entry belongs there and nowhere else |
| The tunable table, verified | `gameplay-tuning.md` §7 | §7 is "Tunables", with the Current/Tuned columns and the four-cell vocabulary for an unmeasured value |
| The on-device checklist | `device-testing.md`, a new **§14** | The description says so, and §10–§13 established the pattern of one appended section per phase |

`chart-format.md`'s freshness is guarded by **nothing** — no test reads it, and `vocabulary.test.ts`
only mentions it in a comment. Its protection is provenance plus reproducibility, which is why §10
states command, exit code and date for every block. The new §8.4 and §10.6 inherit that rule.

## Milestones

One. **`**Tier:** none`** because **this repository declares no check tiers** — there is no
`.agent/checks.json`, so `run_checks` would refuse every call. Every gate here is a command from
`lyra/`, run by hand in the terminal and pasted into the record, and the milestone's proof is those
commands' exit codes plus `git status`. If you would rather the harness gated this phase, create
`.agent/checks.json` with tiers for `typecheck`, `test`, `charts:check`, `charts:expand:check`,
`assets:check` and `doc:check` before the build starts (see open question 1); the plan works either
way.

### 1. Run every §11 gate, then land all four documents' records and the exit bar in one commit

Run the twelve commands of the §11 table from a clean tree and write what they actually printed into
`chart-format.md` §10.6; refresh §10.1 with this run's provenance and record the four corrections as a
new §8.4; verify `gameplay-tuning.md` §7's Current column against `src/game/tuning.ts` and record the
verification; append `device-testing.md` §14 — the seven-item on-device checklist, every verdict
`NOT-RUN` with its reason — and amend the `deviceQa.test.ts` guard in the same edit; then re-run the
gates against the finished tree and confirm `git status` shows nothing a generator would re-derive.
This is one milestone because the exit bar is a statement about the finished tree: a tree holding three
of the four records cannot be judged against it, and splitting the documents across milestones would
mean running the whole §11 table twice for a phase that wrote no code.

**Ordered work inside the milestone:**

1. **Establish the clean baseline.** `git status --short` empty before anything; `npm install` in
   `lyra/` only if `node_modules` is absent. Record commit, date (UTC), node and tsx versions for the
   §10 provenance paragraph.
2. **Run all twelve commands once** and capture each exit code and its own summary line verbatim — the
   ten gates plus `charts:check -- --self-test` and `doc:check -- --self-test`.
3. **Write `chart-format.md` §10.6** — "The §11 gate table, as run at phase close": one row per
   command, its exit code, its summary line. Add this run's provenance to §10's intro paragraph
   (lines 812–817) alongside phase 5's, which stays.
4. **Refresh `chart-format.md` §10.1** with the new date and a sentence saying the block **reproduces
   byte-for-byte** from `d673604` — the same sixteen `✓` lines, the same `per tier:` counts (arcs
   1/2/3/4, spacing ≥ 9.1 / 4.2 / 4.2 bars), the same two `✗` lines in `per song, tier order:`, the
   same `16 chart(s) pass every rule`. Do not paste a second copy beside the first.
5. **Write `chart-format.md` §8.4**, "What this run's re-authoring contradicted", in §8's existing
   shape — a named prediction, the measurement, and what it means: (a) `maxConcurrent` predicted 2 or
   3, measured **1 on every chart** — **cite §5.1**, do not restate the number or re-derive the
   method, because §5.1 owns both and calls it "confirmation, not a correction"; (b) every hold is
   exactly one bar, **63 of 63**, with the per-song figures above; (c) hold count did not fall, **63 →
   63**, because measured hold shares of 1–5 % sit far under every tier's ceiling, total notes 2292 →
   2296; (d) the self-test's case count. Correct §10.5's stale "18 cases" to **24** in the same edit.
   Also confirm in §10.4 that the two `✗` lines persist at this date.
6. **Verify `gameplay-tuning.md` §7 against `tuning.ts`.** Check every row's **Current** cell against
   the module (a throwaway `tsx` import that prints the exported constants is enough) and add a dated
   line to §7 recording that the Current column was re-derived at this commit, with the count of
   values checked and **0 mismatches**. Two hard constraints, both from `check-tuning-doc.mjs`, both
   easy to break while "just adding a line": **no data cell may be `TBD`, `not recorded` or empty**
   (the checker reads table data cells across the whole document, not just §7), and **the Tuned column
   stays `unchanged — not exercised (Route B not run, §8)`** — no device session ran, and `unchanged`
   would assert a measurement that does not exist. §7's four-cell vocabulary says exactly this.
7. **Append `device-testing.md` §14**, in the shape §10–§13 established: a heading that names the run, a
   short "What this proves, and what it does not" paragraph, a prerequisites line, a checklist table,
   and a recording block. Proposed heading: `## 14. The lane mechanic on a phone (this run's phase 7)`,
   with one sentence in the intro saying §10 is the other, earlier phase 7. The seven items, one row
   each, taken from the description's own list: the hold's progress fill visible and reaching the tail
   exactly when the note is satisfied; the lane-change arc readable against the lane targets it
   connects; the ghost endpoint saying where a new lane will be, solidifying at the release; a lane
   opening and closing at the right beat — the authored end, not the player's release; deliberately
   missing an arc folding the following notes onto a live lane, with the run continuing; haptics on
   both a hit and a miss, distinguishable; no frame drops from the extra arc drawing. **Every verdict
   is `NOT-RUN` with the reason stated in the same row** — no device in this environment, no session
   held — using the description's word, and add one sentence reconciling it with §12's `NOT MEASURED`.
   No cell empty, no `TBD`, no invented frame rate or "looks right".
8. **Amend `deviceQa.test.ts` in the same edit as step 7**, or `npm test` goes red: replace the
   "§13 is the last numbered section" assertion at lines 209–220 with the intent it was written for
   (§13 present exactly once; the section that now follows it is this run's checklist — dated, every
   verdict `NOT-RUN`), update the file header's rule 2 (lines 25–28) to match in the words it already
   uses, and update `device-testing.md`'s own header at lines 15–19, which enumerates which sections
   belong to which phase and currently stops at §13.
9. **Re-run the whole §11 table from the finished tree** — the doc edits cannot move a chart or an
   asset, but `npm test` reads `device-testing.md` and the test file changed, so the suite is the real
   risk and this is where it is caught. Record the outcome in §10.6 as one closing paragraph: the
   re-run, the date, and whether any line moved. `npm test`'s count must be stated **as measured** —
   2063 is this commit's figure, and step 8 changes a test file.
10. **Confirm the exit bar's third clause**, which is the one real assertion rather than a paste:
    `git status --short` lists only the three documents and the one test, `lyra/charts/` and
    `lyra/assets/` are untouched, `charts:expand:check` is byte-identical on all 16, `assets:check`
    reports `0 mismatch(es)`, and `doc:check` still exits **1** with **exactly one** finding (the
    pre-existing §9 rung).

Three details the build must not discover the hard way:

- **`npm run` prefixes a `notice` preamble** (`npm notice run lyra@0.1.0 …`). §10 already rules on
  this: npm's preamble is stripped because it is npm echoing the script line, not the tool printing.
  Strip it the same way the existing blocks did, and say so if the stripping changes.
- **`telemetry:check` emits a `MODULE_TYPELESS_PACKAGE_JSON` warning** to stderr about
  `src/telemetry/record.ts`. It is node's, it is pre-existing, and it is not a finding. Record the
  exit code and the `ok — …` line, and mention the warning in one sentence rather than pasting it as
  output or hiding it.
- **`charts:check` prints 784 `· fold` lines.** §10.1 summarises them in §5.3 and §10.6 must do the
  same — a table of one summary line per command, not a 900-line paste. The count belongs in the prose.

`--audio` is **not** in §11's table and must not be added to it. §10.2's record from phase 5 stands as
it is; if the build wants to confirm it still reproduces, that is a bonus observation, not a gate.

**Files:** lyra/docs/chart-format.md, lyra/docs/gameplay-tuning.md, lyra/docs/device-testing.md, lyra/src/ui/deviceQa.test.ts
**Tier:** none

## Tests and verification

No new test is written for the report pastes — nothing reads `chart-format.md` or `gameplay-tuning.md`
as a contract, and their protection is provenance plus reproducibility, which is what §10 already says
of itself. The one test that *is* touched is `deviceQa.test.ts`, and the section and the guard land in
one commit so there is no red state between them.

The proof, in order:

| Step | Proof |
|---|---|
| Baseline and gate runs | All twelve commands run from a clean tree; their exit codes are the ones recorded in §10.6 |
| §10.1 | `diff` of the committed fenced block against a fresh run with `· fold` lines removed is empty (it is empty today: 32 lines, zero differences) |
| §8.4 | The four figures re-derive from the committed JSON: 63 holds, one distinct duration per song (1600 / 1428–1429 / 1379–1380 / 1714–1715), 2296 notes; §10.5 says 24 |
| §7 | Every Current cell equals its `tuning.ts` export; `doc:check` exits 1 with **1** finding |
| §14 | `npm test` green with the amended guard; every checklist cell non-empty and `NOT-RUN`; the heading says which phase 7 it is |
| Exit bar | `git status --short` lists only the three documents and the one test; `charts:expand:check` and `assets:check` both exit 0; `npm test` green; `doc:check` 1 finding |

## Risks and edge cases

1. **`deviceQa.test.ts`'s "last numbered section" rule is the phase's one real trap.** Appending §14
   fails it; inserting §13 and renumbering rewrites 70 internal cross-references and contradicts the
   rule's rationale. The change is to the rule's *intent* (exactly one §13, and the append is dated
   and all-`NOT-RUN`), in the same commit as the section, rather than a deletion.
2. **Two "phase 7"s in one document.** §10 records the previous run's phase 7. A bare "phase 7" in the
   new heading will be read as that one. Disambiguate in the heading and the first sentence.
3. **`doc:check`'s cell rules punish a careless table.** A new §7 table with an empty cell, a `TBD`, or
   a `Tuned` cell reading `unchanged` where no measurement exists turns a passing gate red. The
   checker reads data cells across the whole document, not just §7.
4. **Two owners for one measurement.** `maxConcurrent` lives in §5.1. If §8.4 restates it, the two will
   drift; §8.4 must cite §5.1. The same rule applies to the frame rate (§12 owns it) and to the charts
   report (§10.1 owns it).
5. **A paste with no provenance is a number nobody can reproduce.** Every block this phase writes
   carries its command, exit code and date. §10 says so; §8.4 and §10.6 inherit it.
6. **`npm install` must not dirty the tree.** `node_modules` is present here, so it should not run at
   all; if it does and `package-lock.json` moves, that is a finding to record, not to commit silently.
7. **`assets:check` needs ffmpeg, librsvg and ImageMagick** (README). It ran here — 51 steps, 0
   mismatches — but on a machine without them the gate fails for a tooling reason. Record which it was
   rather than reporting the failure as drift.
8. **The two `✗` lines in `per song, tier order:` are pre-existing.** They must be explained again at
   the new date or a reader of the refreshed §10.1 block will report them as this phase's regression.
9. **`--audio` is not a §11 gate and exits 1 by design** (`overclock.easy` at 71 % recall, §10.3). Do
   not add it to §10.6's table; that would put a red row in a phase whose bar is "every gate passes".
10. **The final `npm test` count must be measured, not carried.** 2063 is this commit's figure; step 8
    changes a test file, so the number after it is whatever the suite prints.
11. **One milestone is a wide write set** — three documents and one test in a single commit. That is
    deliberate (the exit bar judges the finished tree once), but it means a reviewer reads four diffs
    together; the ordered steps above are the review order.

## Open questions that need a decision

1. **Does `.agent/checks.json` get created?** There is none, so the milestone is `**Tier:** none` and
   all verification is a hand-run command. The description offers it explicitly ("If you want them
   wired, create `.agent/checks.json`…"). Creating it before the build would let the harness hold
   `typecheck`, `test`, `charts:check`, `charts:expand:check`, `assets:check` and `doc:check` — but
   `doc:check` exits 1 by design, so it would have to be a tier that tolerates that, or be left out.
2. **§14 appended versus §13 inserted with the walk renumbered.** This plan recommends appending and
   amending the guard, on the grounds that §10–§12 were each appended the same way. The alternative is
   chosen if you want the playthrough to remain literally last — at the cost of rewriting 70 `§13.x`
   cross-references in a 1918-line document and touching every `§13` reference in prose.
3. **Does the §11 table belong in `chart-format.md` at all?** This plan puts it in §10.6, because §10
   is the run's record and carries the provenance rule. A `typecheck`/`test` row is not chart format,
   though; the alternative is the root `README.md`, whose "Everyday commands" table (lines 142–158)
   already lists most of these commands with expected results — note it still says "~1,900 tests" and
   "49 generation steps", both of which this run measured differently. Adopting the README as the home
   means owning that drift too; that is why I did not choose it.
4. **Should `tuning.ts` ↔ `gameplay-tuning.md` `Current` comparison become a test?** Step 6 verifies
   it once, by hand, and records the date. A test would stop it drifting again — but it is new tooling
   in a phase the description scopes as verification, and `doc:check`'s remit is completeness, not
   freshness. Recommended: no, record the check and leave the tooling question open for a later run.
5. **Does this run's record need its own section in `README.md`?** The README's gate table says
   `doc:check` "**fails by design** — see below", which stays true, so nothing there is wrong. If you
   want the new checklist discoverable from the front door, README's row for `device-testing.md` ("Run
   instructions for the device sessions and the record of the ones held") already covers it.
   Recommended: no README edit.
