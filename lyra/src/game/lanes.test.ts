/**
 * The live-lane model: the fold, the three states, the kinds and the refold — as arithmetic.
 *
 * Every test here is one clause of `project-description.md` §3–§4. The claims that need pinning, in
 * order of how much damage their absence would do:
 *
 * 1. **The fold is geometric, total, idempotent and layout-stable**, and it stays on the authored
 *    lane's side unless that side has no open lane at all (§3.3, D1).
 * 2. **A lane is open, closed or in flux**, the in-flux window runs from spawn to the *authored*
 *    end, and a missed arc reverts by adding and removing nothing (§4.4).
 * 3. **A change's kind is derived, never authored**, and the refold repairs an arc whose endpoints
 *    a missed earlier arc invalidated — for **every** reachable open set, not for a few samples
 *    (§4.1, §4.6).
 * 4. **Two players who miss the same changes hold byte-identical notes**, asserted as
 *    `JSON.stringify` equality over resolved arrays (the quote's actual requirement).
 *
 * Nothing here imports `@/game/rows`: this module is a leaf. The interim swipe's tests went with the
 * swipe itself (phase 3's §4.2 deletion), so this file now pins only the lane model.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  LANES,
  LANE_ORDER,
  PLAYFIELD_CENTRE,
  gameplayLayout,
  hitTargetCentre,
  laneById,
  type Lane,
  type LaneId,
} from '@/game/geometry';
import {
  LANES_PER_SIDE_MAX,
  LANES_PER_SIDE_MIN,
  LANE_SET_SIZES,
  LANE_SIDES,
  assertLaneInvariants,
  foldLane,
  isLaneCount,
  laneChangeKind,
  laneInvariantFindings,
  laneModelFrom,
  laneSetForCount,
  laneSetHistoryOf,
  laneSetOf,
  laneStateAt,
  laneStatesAt,
  lanesAt,
  markPerformed,
  nearestOn,
  notesForLaneHistory,
  refoldChange,
  resolveSpawnLanes,
  routableLanesAt,
  type LaneChangeKind,
  type LaneCountChange,
  type LaneModel,
  type LaneSet,
  type LaneSetChange,
  type LaneSide,
  type PlannedLaneChange,
  type RelaneableNote,
} from '@/game/lanes';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** A lane set from ids, normalised — the only way this test file builds one. */
function set(...ids: LaneId[]): LaneSet {
  return laneSetOf(ids);
}

/** A planned change, performed by default. */
function arc(
  lane: LaneId,
  toLane: LaneId,
  timeMs = 10000,
  durationMs = 2000,
  performed = true,
): PlannedLaneChange {
  return { spec: { lane, toLane, timeMs, durationMs }, performed };
}

/** A model: an opening set and the chart's changes. */
function modelOf(opening: readonly LaneId[], changes: readonly PlannedLaneChange[] = []): LaneModel {
  return { opening: laneSetOf(opening), changes };
}

/** The distance between two lanes' hit targets — computed here, never copied from the module. */
function targetDistance(from: LaneId, to: LaneId, lanes: readonly Lane[] = LANES): number {
  const a = hitTargetCentre(lanes.find(lane => lane.id === from) as Lane);
  const b = hitTargetCentre(lanes.find(lane => lane.id === to) as Lane);
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** The three lanes of a side, in `LANE_ORDER` order. */
function sideLanes(side: LaneSide): LaneId[] {
  return LANE_ORDER.filter(id => LANE_SIDES[id] === side);
}

/**
 * Every lane set a validated chart can be in: at least one lane per side, 2–6 lanes.
 *
 * Generated as subsets of `LANE_ORDER` rather than as the prefixes v2 happens to produce, because
 * the model's claim is about *sets* — `laneSetOf` and the fold must not care that the bridge only
 * ever hands them prefixes.
 */
function validSets(): LaneSet[] {
  const sets: LaneSet[] = [];
  for (let mask = 0; mask < 1 << LANE_ORDER.length; mask += 1) {
    const ids = LANE_ORDER.filter((_, index) => (mask & (1 << index)) !== 0);
    if (ids.length === 0) continue;
    if (!['left', 'right'].every(side => ids.some(id => LANE_SIDES[id] === side))) continue;
    sets.push(laneSetOf(ids));
  }
  return sets;
}

/** Every non-empty subset of one side's three lanes. */
function openSubsetsOf(side: LaneSide): LaneId[][] {
  const lanes = sideLanes(side);
  const subsets: LaneId[][] = [];
  for (let mask = 1; mask < 1 << lanes.length; mask += 1) {
    subsets.push(lanes.filter((_, index) => (mask & (1 << index)) !== 0));
  }
  return subsets;
}

/* -------------------------------------------------------------------------- */
/* Sides and lane sets (D2)                                                   */
/* -------------------------------------------------------------------------- */

describe('sides are a table pinned by the ids (§3.1, D2)', () => {
  test('the table is the document’s own, lane for lane', () => {
    // `project-description.md` §3.1's table, written out here rather than imported, so a change to
    // the table in the module has to confront the document.
    assert.deepEqual(LANE_SIDES, {
      upperLeft: 'left',
      lowerLeft: 'left',
      left: 'left',
      upperRight: 'right',
      lowerRight: 'right',
      right: 'right',
    } satisfies Record<LaneId, LaneSide>);
  });

  test('the table agrees with the geometry: three lanes a side, on the side the centre says', () => {
    // The assertion at the foot of `lanes.ts` checks this at import, per lane. Asserted here as a
    // property as well, because an import-time throw is only observable as "no tests ran".
    const centre = gameplayLayout(1600).centre.x;
    for (const id of LANE_ORDER) {
      const anchor = laneById(id).anchor;
      assert.equal(
        anchor.x < centre,
        LANE_SIDES[id] === 'left',
        `${id} is on the ${LANE_SIDES[id]} side but its anchor is at x = ${anchor.x}`,
      );
    }
    assert.equal(sideLanes('left').length, 3);
    assert.equal(sideLanes('right').length, 3);
    assert.equal(LANES_PER_SIDE_MIN, 1);
    assert.equal(LANES_PER_SIDE_MAX, 3);
  });

  test('the supported set sizes are 2–6, derived from the layout', () => {
    assert.deepEqual([...LANE_SET_SIZES], [2, 3, 4, 5, 6]);
    assert.equal(LANE_SET_SIZES[LANE_SET_SIZES.length - 1], LANE_ORDER.length);
    for (const count of LANE_SET_SIZES) assert.equal(isLaneCount(count), true);
    for (const bad of [0, 1, 7, 2.5, NaN, Infinity, -Infinity, '3', null, undefined, {}]) {
      assert.equal(isLaneCount(bad), false, `${String(bad)} must not be a lane count`);
    }
  });

  test('a lane set is deduplicated and normalised into LANE_ORDER order', () => {
    // The canonical form every set operation and the determinism claim rest on: `JSON.stringify`
    // equality is only meaningful if two sets built in a different order are the same value.
    assert.deepEqual(set('left', 'upperLeft', 'left'), ['upperLeft', 'left']);
    assert.deepEqual(set('right'), ['right']);
    assert.deepEqual(set(), []);
    // Not a `LaneSet` member is dropped rather than thrown on — the same defensive posture the
    // fold takes for a hand-built model.
    assert.deepEqual(laneSetOf(['upperLeft', 'notALane' as LaneId]), ['upperLeft']);
  });
});

/* -------------------------------------------------------------------------- */
/* The fold (D1)                                                              */
/* -------------------------------------------------------------------------- */

describe('foldLane — geometric, same side first (§3.3)', () => {
  test('a live lane is the identity', () => {
    // The branch that makes the fold idempotent, so it is asserted before anything else.
    for (const id of LANE_ORDER) {
      assert.equal(foldLane(id, set(...LANE_ORDER), LANES), id);
      assert.equal(foldLane(id, set(id, id === 'left' ? 'right' : 'left'), LANES), id);
    }
  });

  test('folds to the nearest open lane on the same side, where nearest is not the lowest index', () => {
    // `upperLeft` is authored, and its side's open lanes are `lowerLeft` (index 2) and `left`
    // (index 4). The live targets are at (225.7, 739.7) and (168.0, 480.0); the authored target is
    // at (225.7, 220.3). The distances are computed here, not copied, and the nearest is `left` —
    // so a "first open lane on the side" shortcut answers `lowerLeft` and fails.
    const live = set('lowerLeft', 'left');
    const candidates: LaneId[] = ['lowerLeft', 'left'];
    const nearest = candidates.sort(
      (a, b) => targetDistance('upperLeft', a) - targetDistance('upperLeft', b),
    )[0];

    assert.equal(nearest, 'left');
    assert.ok(
      targetDistance('upperLeft', 'left') < targetDistance('upperLeft', 'lowerLeft'),
      'this test has no teeth unless the nearest same-side lane is the higher-indexed one',
    );
    assert.equal(foldLane('upperLeft', live, LANES), nearest);
  });

  test('every lane folds to a lane whose target really is the nearest on its side', () => {
    // The property form of the rule above: for every lane and every valid set where the authored
    // lane is closed and its side has an open lane, the answer is the argmin over the same side,
    // and the argmin is computed independently here.
    for (const live of validSets()) {
      for (const authored of LANE_ORDER) {
        if (live.includes(authored)) continue;
        const sameSide = live.filter(id => LANE_SIDES[id] === LANE_SIDES[authored]);
        if (sameSide.length === 0) continue;

        const folded = foldLane(authored, live, LANES);
        const best = Math.min(...sameSide.map(id => targetDistance(authored, id)));

        assert.ok(sameSide.includes(folded), `${authored} folded to ${folded}, which is not on its side`);
        assert.ok(
          Math.abs(targetDistance(authored, folded) - best) < 1e-9,
          `${authored} folded to ${folded}, which is not the nearest of ${JSON.stringify(sameSide)}`,
        );
      }
    }
  });

  test('an exact tie goes to LANE_ORDER order — a rule, not a discovery', () => {
    // Folding `left` onto the two corners that remain is an exact tie at every width: the corner
    // targets mirror about `centre.y` and `left`'s target is on that axis. `upperLeft` precedes
    // `lowerLeft` in `LANE_ORDER` and wins, with no epsilon anywhere.
    assert.equal(targetDistance('left', 'upperLeft'), targetDistance('left', 'lowerLeft'));
    assert.equal(foldLane('left', set('upperLeft', 'lowerLeft'), LANES), 'upperLeft');
    // The same tie at a different width, so the tie-break is not a reference-layout accident.
    for (const width of [2027, 2600]) {
      const lanes = gameplayLayout(width).lanes;
      assert.equal(foldLane('left', set('upperLeft', 'lowerLeft'), lanes), 'upperLeft');
    }
  });

  test('the cross-side branch is total: a side with no open lane folds across the centre', () => {
    // Unreachable for a validated chart (§4.3 forbids emptying a side), and asserted anyway: a
    // total function needs an answer here, and the answer is the nearest lane on the other side —
    // `upperRight` at 1148.6 px, not the further `right` at 1233.9 px.
    const live = set('upperRight', 'right');
    assert.ok(
      live.every(id => LANE_SIDES[id] === 'right'),
      'this test has no teeth unless the left side really is empty',
    );
    assert.equal(foldLane('upperLeft', live, LANES), 'upperRight');
    assert.ok(targetDistance('upperLeft', 'upperRight') < targetDistance('upperLeft', 'right'));
  });

  test('an empty live set answers LANE_ORDER[0] rather than undefined', () => {
    // The total-function fallback, the same posture `compressLane` takes for a negative index.
    for (const id of LANE_ORDER) {
      assert.equal(foldLane(id, set(), LANES), LANE_ORDER[0]);
    }
    assert.equal(nearestOn('upperLeft', [], LANES), null);
  });

  test('totality: every lane × every valid set × the empty set answers a lane', () => {
    for (const live of [...validSets(), set()]) {
      for (const authored of LANE_ORDER) {
        const folded = foldLane(authored, live, LANES);
        assert.ok((LANE_ORDER as readonly string[]).includes(folded), `${folded} is not a lane id`);
        if (live.length > 0) {
          assert.ok(live.includes(folded), `${authored} folded to ${folded}, which is not live`);
        }
      }
    }
  });

  test('idempotence: fold(fold(l, L), L) === fold(l, L) for every lane and every set', () => {
    // What makes a re-resolve, a replayed frame or a restarted run a no-op on the picture.
    for (const live of [...validSets(), set()]) {
      for (const authored of LANE_ORDER) {
        const once = foldLane(authored, live, LANES);
        assert.equal(foldLane(once, live, LANES), once, `${authored} moved twice at ${JSON.stringify(live)}`);
      }
    }
  });

  test('purity: the same pair answers the same lane every time', () => {
    // No randomness anywhere — the quote's consistency requirement, at the level of the primitive.
    for (let attempt = 0; attempt < 50; attempt += 1) {
      assert.equal(foldLane('right', set('upperLeft', 'lowerLeft'), LANES), foldLane('right', set('upperLeft', 'lowerLeft'), LANES));
    }
  });

  test('width stability: every (lane, set) folds the same at 1600, 2027 and 2600', () => {
    // D1's risk, decided rather than argued. The fold measures between *drawn* targets, so a
    // narrower or wider playfield could in principle fold differently. It does not: the nearest
    // lane and the tie-break are width-independent, so a fold computed on a device agrees with the
    // reference layout's.
    const reference = gameplayLayout(1600).lanes;
    for (const width of [2027, 2600]) {
      const lanes = gameplayLayout(width).lanes;
      for (const live of [...validSets(), set()]) {
        for (const authored of LANE_ORDER) {
          assert.equal(
            foldLane(authored, live, lanes),
            foldLane(authored, live, reference),
            `folding ${authored} onto ${JSON.stringify(live)} differs at ${width} px`,
          );
        }
      }
    }
  });

  // `foldLaneIndex` lived here. It was the v2 bridge's `LaneIndex` → `LaneId` step, and schema v3
  // authors an id directly, so there is no index left to bridge. Phase 2, milestone 2 deleted the
  // function and phase 2, milestone 3 deleted its test with it; the fold itself is above, unchanged.
});

/* -------------------------------------------------------------------------- */
/* States, kinds and the in-flux window (D3)                                  */
/* -------------------------------------------------------------------------- */

describe('laneChangeKind — derived from the state at the head (§4.1)', () => {
  const spec = (lane: LaneId, toLane: LaneId) => ({ lane, toLane, timeMs: 10000, durationMs: 2000 });

  test('opening: the start is open and the end is closed', () => {
    assert.equal(laneChangeKind(spec('upperLeft', 'lowerLeft'), set('upperLeft', 'upperRight')), 'opening');
  });

  test('closing: both endpoints are open', () => {
    assert.equal(
      laneChangeKind(spec('upperLeft', 'lowerLeft'), set('upperLeft', 'lowerLeft', 'upperRight')),
      'closing',
    );
  });

  test('null: an arc from a lane to itself is not a change', () => {
    assert.equal(laneChangeKind(spec('upperLeft', 'upperLeft'), set('upperLeft', 'upperRight')), null);
  });

  test('null: a closed start — an arc traces away from a live lane', () => {
    assert.equal(laneChangeKind(spec('lowerLeft', 'left'), set('upperLeft', 'upperRight')), null);
  });

  test('the truth table over every (start, end) state pair', () => {
    // The plan's four `null` rejections collapse into this table. A "closing arc that ends on a
    // closed lane" is not a separate row, because a closing arc's end lane is open **by the
    // derivation** — that case arrives as an `opening` (start open) or a `null` (start closed). The
    // assertion after the table is what pins §4.3.3 as a consequence rather than a branch.
    const table: Array<{
      readonly open: LaneId[];
      readonly from: LaneId;
      readonly to: LaneId;
      readonly expected: LaneChangeKind | null;
      readonly why: string;
    }> = [
      { open: [], from: 'upperLeft', to: 'lowerLeft', expected: null, why: 'both closed' },
      { open: ['lowerLeft'], from: 'upperLeft', to: 'lowerLeft', expected: null, why: 'closed start' },
      { open: ['upperLeft'], from: 'upperLeft', to: 'lowerLeft', expected: 'opening', why: 'open → closed' },
      {
        open: ['upperLeft', 'lowerLeft'],
        from: 'upperLeft',
        to: 'lowerLeft',
        expected: 'closing',
        why: 'open → open',
      },
    ];

    for (const row of table) {
      const open = set(...row.open);
      assert.equal(laneChangeKind(spec(row.from, row.to), open), row.expected, row.why);
    }

    // §4.3.3, stated as the consequence of the table: a `closing` kind always has both endpoints
    // open, so a closing arc can never end on a closed lane.
    for (const row of table) {
      const open = set(...row.open);
      if (laneChangeKind(spec(row.from, row.to), open) !== 'closing') continue;
      assert.ok(open.includes(row.to), 'a closing arc cannot end on a closed lane');
    }
  });

  test('null: no arc crosses the centre (§4.3.1)', () => {
    assert.equal(
      laneChangeKind(spec('upperLeft', 'upperRight'), set('upperLeft', 'upperRight')),
      null,
      'a left→right arc is rejected even though both endpoints are open',
    );
    assert.equal(laneChangeKind(spec('left', 'lowerRight'), set('left', 'lowerRight')), null);
  });
});

describe('laneModelFrom — the model is the chart, plus one boolean per arc (D3, D4)', () => {
  const spec = (lane: LaneId, toLane: LaneId, timeMs: number, durationMs: number) => ({
    lane,
    toLane,
    timeMs,
    durationMs,
  });

  test('the opening set is normalised and every change is planned as not yet performed', () => {
    // Written in an order no reader should depend on, because the determinism claim is asserted as
    // `JSON.stringify` equality and that needs `LANE_ORDER` order to mean anything.
    const model = laneModelFrom(
      ['left', 'upperLeft', 'upperLeft'] as LaneId[],
      [spec('upperLeft', 'lowerLeft', 10000, 2000), spec('upperLeft', 'left', 14000, 2000)],
    );

    assert.deepEqual(model.opening, set('upperLeft', 'left'));
    assert.deepEqual(
      model.changes.map(change => change.spec.toLane),
      ['lowerLeft', 'left'],
      'chart order in, chart order out',
    );
    assert.deepEqual(
      model.changes.map(change => change.performed),
      [false, false],
      'a run opens with nothing performed — D3’s opening state, not a default to fill in',
    );
  });

  test('a chart with no arcs plans nothing', () => {
    const model = laneModelFrom([...LANE_ORDER], []);
    assert.deepEqual(model.opening, set(...LANE_ORDER));
    assert.deepEqual(model.changes, []);
  });

  test('the model it builds drives the state queries: in flux from spawn to the authored end', () => {
    // The model a test builds is the model the run uses, so this pins the seam rather than the
    // builder: the second arc's lane is closed to spawns a `travelMs` before its head and does not
    // exist at all until its authored end.
    const TRAVEL_MS = 1500;
    const model = laneModelFrom(
      ['upperLeft', 'upperRight'],
      [spec('upperLeft', 'lowerLeft', 10000, 2000), spec('upperLeft', 'left', 14000, 2000)],
    );

    // Before anything spawns, the first arc's lane does not exist and is not in flux.
    assert.equal(laneStateAt(model, 'lowerLeft', 8000, TRAVEL_MS), 'closed');
    assert.deepEqual(routableLanesAt(model, 8000, TRAVEL_MS), set('upperLeft', 'upperRight'));

    // Between spawn (10000 − 1500) and the authored end, it is in flux: drawn, not routable. The
    // second arc's lane is not in flux yet — its spawn is 12500.
    assert.equal(laneStateAt(model, 'lowerLeft', 9000, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(model, 'left', 9000, TRAVEL_MS), 'closed');

    // At 13500 the second arc has spawned (14000 − 1500 = 12500) and the first has settled
    // (12000), so exactly one lane is in flux and nothing has opened: neither arc was performed.
    assert.equal(laneStateAt(model, 'lowerLeft', 13500, TRAVEL_MS), 'closed');
    assert.equal(laneStateAt(model, 'left', 13500, TRAVEL_MS), 'inFlux');
    assert.deepEqual(routableLanesAt(model, 13500, TRAVEL_MS), set('upperLeft', 'upperRight'));

    // A planned arc is not performed, so neither lane ever opens: a missed arc adds nothing.
    assert.equal(laneStateAt(model, 'lowerLeft', 20000, TRAVEL_MS), 'closed');
    assert.equal(laneStateAt(model, 'left', 20000, TRAVEL_MS), 'closed');
  });

  test('a valid model built through it holds §4.3', () => {
    const model = laneModelFrom(
      ['upperLeft', 'lowerLeft', 'upperRight'],
      [
        spec('upperLeft', 'left', 4000, 1000),
        spec('lowerLeft', 'upperLeft', 8000, 1000),
      ],
    );
    assert.deepEqual(laneInvariantFindings(model, LANES), []);
    assertLaneInvariants(model, LANES);
  });

  test('two calls with equal input are deep-equal, and the input is not mutated', () => {
    const changes = [spec('upperLeft', 'lowerLeft', 10000, 2000)];
    const before = JSON.stringify(changes);

    const first = laneModelFrom(['upperLeft', 'upperRight'], changes);
    const second = laneModelFrom(['upperLeft', 'upperRight'], changes);

    assert.deepEqual(first, second);
    assert.equal(JSON.stringify(first), JSON.stringify(second));
    assert.equal(JSON.stringify(changes), before, 'the authored specs are the caller’s, untouched');
  });
});

describe('markPerformed — the one write the session makes to the model (D3)', () => {
  const spec = (lane: LaneId, toLane: LaneId, timeMs: number, durationMs: number) => ({
    lane,
    toLane,
    timeMs,
    durationMs,
  });

  const model = () =>
    laneModelFrom(
      ['upperLeft', 'upperRight'],
      [spec('upperLeft', 'lowerLeft', 10000, 2000), spec('upperLeft', 'left', 16000, 2000)],
    );

  test('it flips exactly one flag, and only that one', () => {
    const marked = markPerformed(model(), 1);

    assert.deepEqual(
      marked.changes.map(change => change.performed),
      [false, true],
      'the second arc, and nothing else',
    );
    assert.deepEqual(
      marked.changes.map(change => change.spec),
      model().changes.map(change => change.spec),
      'the specs stay authored — a refold lives on the resolved note, never here',
    );
    assert.deepEqual(marked.opening, model().opening);
  });

  test('it is immutable: the model it was given is untouched', () => {
    const before = model();
    const marked = markPerformed(before, 0);

    assert.notEqual(marked, before);
    assert.notEqual(marked.changes, before.changes);
    assert.equal(before.changes[0].performed, false, 'the earlier model still says not performed');
    assert.equal(marked.changes[0].performed, true);
  });

  test('it is idempotent: re-marking a performed change returns the identical model', () => {
    // Load-bearing rather than tidy: a replayed release must not allocate a second model, and the
    // identity is what a caller can check without diffing.
    const once = markPerformed(model(), 0);
    const twice = markPerformed(once, 0);

    assert.equal(twice, once, 'the same object, not merely an equal one');
  });

  test('an index outside the model returns it unchanged rather than throwing', () => {
    // Unreachable from the session (it looks an arc up in the model it is about to mark), and a
    // reducer should not throw where a run can simply keep playing.
    const before = model();
    assert.equal(markPerformed(before, 9), before);
    assert.equal(markPerformed(before, -1), before);
    assert.equal(markPerformed(laneModelFrom(['upperLeft'], []), 0).changes.length, 0);
  });

  test('two runs that performed the same arc hold deep-equal models', () => {
    // D3's determinism claim read at the model: the flags, not a history, are what a run holds.
    assert.deepEqual(markPerformed(model(), 1), markPerformed(model(), 1));
    assert.equal(JSON.stringify(markPerformed(model(), 1)), JSON.stringify(markPerformed(model(), 1)));
  });
});

describe('the three states, and the window from spawn to the authored end (§4.4)', () => {
  const TRAVEL_MS = 1500;
  const HEAD_MS = 10000;
  const SETTLED_MS = 12000;

  /** An opening arc: `lowerLeft` does not exist until it settles. */
  const opening = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'lowerLeft', HEAD_MS, 2000)]);

  /** A closing arc: `upperLeft` exists until it settles. */
  const closing = modelOf(
    ['upperLeft', 'lowerLeft', 'upperRight'],
    [arc('upperLeft', 'lowerLeft', HEAD_MS, 2000)],
  );

  test('in flux opens at spawn − travel and closes at the AUTHORED end', () => {
    // Four instants per note, in the plan's order. `travelMs` is the note's own flight time, so
    // the window is `[head − travel, settled)` — it leads the press and ends at the release the
    // chart authored, never at the player's.
    assert.equal(laneStateAt(opening, 'lowerLeft', HEAD_MS - TRAVEL_MS - 1, TRAVEL_MS), 'closed');
    assert.equal(laneStateAt(opening, 'lowerLeft', HEAD_MS - TRAVEL_MS, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(opening, 'lowerLeft', SETTLED_MS - 1, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(opening, 'lowerLeft', SETTLED_MS, TRAVEL_MS), 'open');
    // And the start lane is untouched throughout: an opening arc adds a lane, it never closes one.
    for (const timeMs of [HEAD_MS - TRAVEL_MS - 1, HEAD_MS, SETTLED_MS]) {
      assert.equal(laneStateAt(opening, 'upperLeft', timeMs, TRAVEL_MS), 'open');
    }
  });

  test('in flux is distinguishable from both open and closed at one instant', () => {
    // The whole point of a third state: at 8500 ms `lowerLeft` is neither of the two answers the
    // previous model had, and it is not routable either.
    const at = HEAD_MS - TRAVEL_MS;
    const states = laneStatesAt(opening, at, TRAVEL_MS);
    assert.equal(states.lowerLeft, 'inFlux');
    assert.notEqual(states.lowerLeft, laneStatesAt(opening, at - 1, TRAVEL_MS).lowerLeft);
    assert.notEqual(states.lowerLeft, laneStatesAt(opening, SETTLED_MS, TRAVEL_MS).lowerLeft);
    assert.deepEqual(routableLanesAt(opening, at, TRAVEL_MS), set('upperLeft', 'upperRight'));
    // Every lane gets a state, in `LANE_ORDER` order, with no holes.
    assert.deepEqual(Object.keys(states), [...LANE_ORDER]);
  });

  test('a closing arc puts its START lane in flux, drawn but not routable', () => {
    // §4.4: traffic stops arriving at a lane that is about to disappear, while notes already in
    // flight stay hittable there — so the lane is `inFlux`, not `closed`, for the whole window.
    assert.equal(laneStateAt(closing, 'upperLeft', HEAD_MS - TRAVEL_MS - 1, TRAVEL_MS), 'open');
    assert.equal(laneStateAt(closing, 'upperLeft', HEAD_MS - TRAVEL_MS, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(closing, 'upperLeft', SETTLED_MS - 1, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(closing, 'upperLeft', SETTLED_MS, TRAVEL_MS), 'closed');
    assert.deepEqual(routableLanesAt(closing, HEAD_MS, TRAVEL_MS), set('lowerLeft', 'upperRight'));
    assert.deepEqual(routableLanesAt(closing, SETTLED_MS, TRAVEL_MS), set('lowerLeft', 'upperRight'));
  });

  test('a missed arc is in flux too — until the release, nobody knows', () => {
    // `performed` does not gate the window, and that is what makes a miss revert by adding and
    // removing nothing: the arc never settled, so there is nothing to undo.
    const missed = modelOf(
      ['upperLeft', 'upperRight'],
      [arc('upperLeft', 'lowerLeft', HEAD_MS, 2000, false)],
    );
    assert.equal(laneStateAt(missed, 'lowerLeft', HEAD_MS - TRAVEL_MS, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(missed, 'lowerLeft', SETTLED_MS - 1, TRAVEL_MS), 'inFlux');
    assert.equal(laneStateAt(missed, 'lowerLeft', SETTLED_MS, TRAVEL_MS), 'closed');
    assert.equal(laneStateAt(missed, 'upperLeft', SETTLED_MS, TRAVEL_MS), 'open');
    assert.deepEqual(routableLanesAt(missed, SETTLED_MS, TRAVEL_MS), set('upperLeft', 'upperRight'));
  });

  test('a performed arc settles even when it was graded badly — the tier never enters', () => {
    // §4.5: "A lane change that *is* performed but sloppily **is graded and still moves the lane**."
    // The model has no tier field at all, so this is a property of the shape: `performed` alone
    // decides, and there is nowhere for a grade to get in.
    const sloppy = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'lowerLeft', HEAD_MS, 2000, true)]);
    assert.equal(laneStateAt(sloppy, 'lowerLeft', SETTLED_MS, TRAVEL_MS), 'open');
    assert.equal('judgement' in sloppy.changes[0], false);
    assert.equal('grade' in sloppy.changes[0], false);
  });

  test('an empty opening set and a degenerate travel time both answer rather than throw', () => {
    // Risk 5: two degenerate inputs must stay total. The empty model is every lane closed; a
    // non-finite or non-positive `travelMs` collapses the window onto the head instead of throwing.
    const empty = modelOf([]);
    for (const id of LANE_ORDER) assert.equal(laneStateAt(empty, id, 0, 1000), 'closed');
    assert.deepEqual(routableLanesAt(empty, 0, 1000), set());

    for (const travelMs of [0, -500, NaN, Infinity, -Infinity]) {
      const states = laneStatesAt(opening, HEAD_MS - TRAVEL_MS, travelMs);
      assert.ok(states.lowerLeft === 'inFlux' || states.lowerLeft === 'closed' || states.lowerLeft === 'open');
      assert.equal(states.upperLeft, 'open');
    }
    // Zero travel is the smallest sensible window: in flux from the press, not before it.
    assert.equal(laneStateAt(opening, 'lowerLeft', HEAD_MS - 1, 0), 'closed');
    assert.equal(laneStateAt(opening, 'lowerLeft', HEAD_MS, 0), 'inFlux');
  });

  test('a chain of arcs settles in order, and each later kind is derived against the settled set', () => {
    // Two openings on the left side, then a closing that needs both: the second arc's kind is only
    // a closing because the first one settled. This is what "derived at the head" means in practice.
    const chained = modelOf(
      ['upperLeft', 'upperRight'],
      [
        arc('upperLeft', 'lowerLeft', 4000, 1000),
        arc('upperLeft', 'left', 8000, 1000),
        arc('upperLeft', 'lowerLeft', 12000, 1000),
      ],
    );
    assert.deepEqual(laneSetOf([...routableLanesAt(chained, 3000, 1000)]), set('upperLeft', 'upperRight'));
    assert.deepEqual(routableLanesAt(chained, 5500, 1000), set('upperLeft', 'lowerLeft', 'upperRight'));
    assert.deepEqual(routableLanesAt(chained, 9500, 1000), set('upperLeft', 'lowerLeft', 'left', 'upperRight'));
    // The third arc is a closing: both endpoints open. It closes `upperLeft`, so it is in flux from
    // its spawn (12000 − 1000) and gone from 13000.
    assert.equal(laneStateAt(chained, 'upperLeft', 11000, 1000), 'inFlux');
    assert.deepEqual(routableLanesAt(chained, 13000, 1000), set('lowerLeft', 'left', 'upperRight'));
  });
});

/* -------------------------------------------------------------------------- */
/* The refold and the flip (§4.6)                                             */
/* -------------------------------------------------------------------------- */

describe('refoldChange — an arc whose endpoints a missed arc invalidated (§4.6)', () => {
  const spec = (lane: LaneId, toLane: LaneId) => ({ lane, toLane, timeMs: 10000, durationMs: 2000 });

  test('a closing arc whose endpoints still hold is the identity', () => {
    const model = modelOf(['upperLeft', 'left', 'upperRight']);
    const result = refoldChange(spec('upperLeft', 'left'), model, LANES);
    assert.deepEqual(result.spec, spec('upperLeft', 'left'));
    assert.equal(result.kind, 'closing');
  });

  test('an opening arc whose endpoints still hold is the identity', () => {
    const model = modelOf(['upperLeft', 'upperRight']);
    const result = refoldChange(spec('upperLeft', 'lowerLeft'), model, LANES);
    assert.deepEqual(result.spec, spec('upperLeft', 'lowerLeft'));
    assert.equal(result.kind, 'opening');
  });

  test('a closing arc whose start was closed folds BOTH endpoints into open lanes, and stays closing', () => {
    // A missed earlier arc closed `upperLeft`, leaving the left side with `lowerLeft` and `left`.
    // §4.6: fold both endpoints into the nearest open lanes on their side — and since two open
    // lanes remain, the closing is still a closing.
    const model = modelOf(
      ['upperLeft', 'lowerLeft', 'left', 'upperRight'],
      [arc('upperLeft', 'lowerLeft', 2000, 1000)],
    );
    const open = routableLanesAt(model, 10000, 0);
    assert.deepEqual(open, set('lowerLeft', 'left', 'upperRight'));

    const result = refoldChange(spec('upperLeft', 'left'), model, LANES);
    assert.equal(result.kind, 'closing');
    assert.notEqual(result.spec.lane, result.spec.toLane);
    assert.equal(LANE_SIDES[result.spec.lane], 'left');
    assert.equal(LANE_SIDES[result.spec.toLane], 'left');
    // Both endpoints really are open, which is what makes the kind hold.
    assert.ok(open.includes(result.spec.lane) && open.includes(result.spec.toLane));
    assert.equal(laneChangeKind(result.spec, open), 'closing');
    // The folded start is the nearest open lane to the authored one — computed here, not copied.
    assert.equal(result.spec.lane, 'left');
    assert.ok(targetDistance('upperLeft', 'left') < targetDistance('upperLeft', 'lowerLeft'));
  });

  test('a closing arc with one open lane on its side flips to an opening, keeping the folded end', () => {
    // §4.6's failure condition, built the only way it can arise: the chart *intends* two open left
    // lanes — so the authored pair is a closing — but the player has one, because they made an
    // earlier closing and missed an earlier opening. The flip keeps the endpoint that already fits,
    // the single open lane the authored `toLane` folds onto, as the new start.
    const model = modelOf(
      ['upperLeft', 'lowerLeft', 'upperRight'],
      [
        arc('upperLeft', 'lowerLeft', 2000, 1000, true), // closing, made: the player loses `upperLeft`
        arc('lowerLeft', 'left', 6000, 1000, false), // opening, MISSED: `left` never arrives
      ],
    );
    const open = routableLanesAt(model, 10000, 0);
    assert.deepEqual(open, set('lowerLeft', 'upperRight'), 'the player’s left side is down to one lane');
    assert.deepEqual(
      [...open].filter(id => LANE_SIDES[id] === 'left'),
      ['lowerLeft'],
      'this test has no teeth unless exactly one left lane is open',
    );

    // The authored pair is a closing in the chart's intended state (all three left lanes), so that
    // is the kind §4.6 starts from — which is exactly what makes the flip branch reachable.
    const result = refoldChange(spec('lowerLeft', 'left'), model, LANES);
    assert.equal(result.kind, 'opening');
    assert.equal(result.spec.lane, 'lowerLeft', 'the authored toLane folded onto the surviving lane');
    assert.notEqual(result.spec.toLane, result.spec.lane);
    assert.equal(LANE_SIDES[result.spec.toLane], 'left', 'the arc stays on one side');
    assert.ok(!open.includes(result.spec.toLane), 'an opening arc ends on a closed lane');
    assert.equal(laneChangeKind(result.spec, open), 'opening');
  });

  test('an opening arc whose start was closed folds the start and re-picks a closed end', () => {
    // The authored start is a lane the player never opened (they missed the arc that would have
    // added it), and the authored end is closed too. §4.6: fold the start into the nearest open
    // lane, the end into the nearest *closed* one — so the arc still opens something rather than
    // closing what it was going to add.
    const model = modelOf(
      ['upperLeft', 'upperRight'],
      [arc('upperLeft', 'lowerLeft', 2000, 1000, false)], // opening, MISSED: `lowerLeft` never arrives
    );
    const open = routableLanesAt(model, 10000, 0);
    assert.deepEqual(open, set('upperLeft', 'upperRight'), 'the missed arc added nothing');
    assert.ok(!open.includes('lowerLeft'), 'this test has no teeth unless the authored start is closed');

    const result = refoldChange({ lane: 'lowerLeft', toLane: 'left', timeMs: 10000, durationMs: 2000 }, model, LANES);
    assert.equal(result.kind, 'opening');
    assert.ok(open.includes(result.spec.lane), 'the folded start is open');
    assert.ok(!open.includes(result.spec.toLane), `${result.spec.toLane} must be closed for an opening arc`);
    assert.equal(LANE_SIDES[result.spec.lane], LANE_SIDES[result.spec.toLane]);
    assert.equal(laneChangeKind(result.spec, open), 'opening');
  });

  test('an arc that no longer names one side is repaired onto one side, and flips to a closing', () => {
    // A cross-side pair is §4.3.1's own forbidden case, so the refold must not carry it through.
    // `refoldChange`'s job here is only to keep the model playable; the validator is what rejects
    // the authored arc, and `laneInvariantFindings` reports it.
    const model = modelOf(['upperLeft', 'lowerLeft', 'left', 'upperRight']);
    const result = refoldChange(spec('upperLeft', 'upperRight'), model, LANES);
    assert.equal(LANE_SIDES[result.spec.lane], LANE_SIDES[result.spec.toLane], 'the arc stays on one side');
    assert.notEqual(result.spec.lane, result.spec.toLane);
    assert.equal(result.kind, 'closing');
  });

  test('exhaustion: for every reachable open set and every authored same-side pair, the kind holds', () => {
    // The property that stands in for §4.6's prose claim "one or the other always works". A side
    // has between one and three lanes, so either a closed lane exists to open or two open lanes
    // exist to close between — and this is the assertion of that sentence over **every** case, not
    // a sample of them.
    //
    // Swept over the case where the chart's intent and the player's state agree, i.e. every earlier
    // arc was made. The two-state sweep (where they disagree, which is what reaches the flips) is
    // the test below; both are needed, because a refold whose endpoints already hold takes a
    // different branch from one whose endpoints a missed arc invalidated.
    for (const side of ['left', 'right'] as const) {
      const other = side === 'left' ? 'right' : 'left';
      const anchorOnOther = sideLanes(other)[0];

      for (const open of openSubsetsOf(side)) {
        for (const lane of sideLanes(side)) {
          for (const toLane of sideLanes(side)) {
            if (lane === toLane) continue;

            const model = modelOf([...open, anchorOnOther]);
            const authored = { lane, toLane, timeMs: 10000, durationMs: 2000 };
            const openAtHead = routableLanesAt(model, 10000, 0);
            const result = refoldChange(authored, model, LANES);
            const label = `${lane}→${toLane} with the ${side} side open at ${JSON.stringify(open)}`;

            assert.ok(
              result.kind === 'opening' || result.kind === 'closing',
              `${label}: the refold must answer a kind`,
            );
            assert.notEqual(result.spec.lane, result.spec.toLane, `${label}: the arc has no length`);
            assert.equal(
              LANE_SIDES[result.spec.lane],
              LANE_SIDES[result.spec.toLane],
              `${label}: the refolded arc crosses the centre`,
            );
            assert.equal(
              laneChangeKind(result.spec, openAtHead),
              result.kind,
              `${label}: the claimed kind does not hold against the set it was derived from`,
            );
            if (result.kind === 'closing') {
              assert.ok(
                openAtHead.includes(result.spec.lane) && openAtHead.includes(result.spec.toLane),
                `${label}: a closing arc must have both endpoints open`,
              );
              assert.ok(
                sideLanes(side).filter(id => openAtHead.includes(id)).length >= 2,
                `${label}: a closing arc needs two open lanes on its side`,
              );
            } else {
              assert.ok(openAtHead.includes(result.spec.lane), `${label}: an opening arc starts open`);
              assert.ok(!openAtHead.includes(result.spec.toLane), `${label}: an opening arc ends closed`);
            }
          }
        }
      }
    }
  });

  test('exhaustion, both states: every (intended, actual) pair and every authored pair', () => {
    // **The exhaustion that reaches every §4.6 branch**, including both flips. The chart's intended
    // state and the player's actual state are swept independently over every subset of a side with
    // `actual ⊆ intended` — a player can only ever be *behind* the chart, because a missed arc
    // applies nothing.
    //
    // The model is built to produce exactly that pair: it opens from `actual`, and every lane the
    // chart intends but the player lacks is added by an **opening arc the player missed**. Because
    // the kind is derived against the intended set and the repair against the actual one, the two
    // disagree here and the flips become reachable — which is the whole reason the refold takes two
    // states rather than one.
    //
    // The assertion that matters: the refolded spec's kind holds against the **actual** set — the
    // lanes the player really has — so the arc a player ends up playing is playable, whatever they
    // missed.
    for (const side of ['left', 'right'] as const) {
      const other = side === 'left' ? 'right' : 'left';
      const anchorOnOther = sideLanes(other)[0];
      let flipped = 0;

      for (const intended of openSubsetsOf(side)) {
        for (const actual of openSubsetsOf(side)) {
          // `actual ⊆ intended`, and a side always keeps one lane, so both are non-empty.
          if (!actual.every(id => intended.includes(id))) continue;

          // The lanes the chart intends and the player never got, each added by a missed opening.
          const start = actual[0];
          const missed = intended.filter(id => !actual.includes(id)).map((id, index) =>
            arc(start, id, 1000 + index * 1000, 500, false),
          );
          const model = modelOf([...actual, anchorOnOther], missed);

          const openAtHead = routableLanesAt(model, 10000, 0);
          assert.deepEqual(
            openAtHead,
            laneSetOf([...actual, anchorOnOther]),
            'the actual state must be the lanes the player really has',
          );

          for (const lane of sideLanes(side)) {
            for (const toLane of sideLanes(side)) {
              if (lane === toLane) continue;

              const authored = { lane, toLane, timeMs: 10000, durationMs: 2000 };
              const result = refoldChange(authored, model, LANES);
              const label =
                `${lane}→${toLane} with the ${side} side intended at ${JSON.stringify(intended)} ` +
                `and actual at ${JSON.stringify(actual)}`;

              assert.ok(
                result.kind === 'opening' || result.kind === 'closing',
                `${label}: the refold must answer a kind`,
              );
              assert.notEqual(result.spec.lane, result.spec.toLane, `${label}: the arc has no length`);
              assert.equal(
                LANE_SIDES[result.spec.lane],
                LANE_SIDES[result.spec.toLane],
                `${label}: the refolded arc crosses the centre`,
              );
              // The load-bearing assertion: the kind holds against what the player HAS.
              assert.equal(
                laneChangeKind(result.spec, openAtHead),
                result.kind,
                `${label}: the refolded arc is not playable against the player’s own lanes`,
              );
              if (result.kind === 'closing') {
                assert.ok(
                  sideLanes(side).filter(id => openAtHead.includes(id)).length >= 2,
                  `${label}: a closing arc needs two open lanes on its side`,
                );
              } else {
                assert.ok(openAtHead.includes(result.spec.lane), `${label}: an opening arc starts open`);
                assert.ok(!openAtHead.includes(result.spec.toLane), `${label}: an opening arc ends closed`);
              }
              if (laneChangeKind(authored, openAtHead) !== result.kind) flipped += 1;
            }
          }
        }
      }

      // The flips are really exercised, not merely permitted: if this is zero the two-state sweep
      // proved nothing about §4.6's failure conditions.
      assert.ok(flipped > 0, `no arc on the ${side} side had to change kind — the sweep is not reaching §4.6`);
    }
  });

  test('the refold never empties a side — the property §4.3 is trying to get', () => {
    // Applied after every refold, a side keeps at least one open lane, for every authored pair and
    // every reachable open set. So a model that refolds as it goes cannot walk a side out of lanes.
    for (const side of ['left', 'right'] as const) {
      const other = side === 'left' ? 'right' : 'left';
      for (const open of openSubsetsOf(side)) {
        for (const lane of sideLanes(side)) {
          for (const toLane of sideLanes(side)) {
            if (lane === toLane) continue;
            const model = modelOf([...open, sideLanes(other)[0]]);
            const result = refoldChange({ lane, toLane, timeMs: 10000, durationMs: 2000 }, model, LANES);
            const openAtHead = routableLanesAt(model, 10000, 0);
            const after = laneChangeKind(result.spec, openAtHead) === 'closing'
              ? openAtHead.filter(id => id !== result.spec.lane)
              : laneSetOf([...openAtHead, result.spec.toLane]);
            for (const each of ['left', 'right'] as const) {
              assert.ok(
                after.some(id => LANE_SIDES[id] === each),
                `refolding ${lane}→${toLane} onto ${JSON.stringify(open)} emptied the ${each} side`,
              );
            }
          }
        }
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The §4.3 invariant findings                                                */
/* -------------------------------------------------------------------------- */

describe('laneInvariantFindings — §4.3, non-throwing', () => {
  test('a valid model has no findings', () => {
    const model = modelOf(
      ['upperLeft', 'lowerLeft', 'upperRight'],
      [arc('upperLeft', 'lowerLeft', 5000, 1000), arc('upperRight', 'right', 9000, 1000)],
    );
    assert.deepEqual(laneInvariantFindings(model, LANES), []);
    assert.doesNotThrow(() => assertLaneInvariants(model, LANES));
  });

  test('an empty (or one-sided) opening set is a finding, naming the side', () => {
    const empty = laneInvariantFindings(modelOf([]), LANES);
    assert.equal(empty.length, 2);
    assert.ok(empty.some(finding => finding.includes('left side has no open lane')));
    assert.ok(empty.some(finding => finding.includes('right side has no open lane')));

    // `upperLeft` alone leaves the right side with nothing, which is the `≥ 1` bound.
    const oneSided = laneInvariantFindings(modelOf(['upperLeft']), LANES);
    assert.equal(oneSided.length, 1);
    assert.ok(oneSided[0].includes('right side has no open lane'));
  });

  test('an arc that crosses the centre is a finding (§4.3.1)', () => {
    const model = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'upperRight', 5000, 1000)]);
    const findings = laneInvariantFindings(model, LANES);
    assert.equal(findings.length, 1);
    assert.match(findings[0], /change 0 .*crosses the centre/);
  });

  test('an arc that starts on a closed lane is a finding', () => {
    const model = modelOf(['upperLeft', 'upperRight'], [arc('lowerLeft', 'left', 5000, 1000)]);
    const findings = laneInvariantFindings(model, LANES);
    assert.equal(findings.length, 1);
    assert.match(findings[0], /starts on a lane that is not open/);
  });

  test('an arc that has no kind at all is a finding, and every problem is reported at once', () => {
    // The validator's whole reason for being non-throwing: an author fixing three arcs should get
    // three lines, not three runs.
    const model = modelOf(
      ['upperLeft', 'upperRight'],
      [arc('upperLeft', 'upperRight', 5000, 1000), arc('upperLeft', 'upperLeft', 9000, 1000)],
    );
    const findings = laneInvariantFindings(model, LANES);
    assert.equal(findings.length, 2);
    assert.throws(() => assertLaneInvariants(model, LANES), /breaks §4\.3[\s\S]*crosses the centre/);
  });

  test('a change naming a lane the layout does not draw is a finding', () => {
    const model = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'lowerLeft', 5000, 1000)]);
    const shortLayout = LANES.filter(lane => lane.id !== 'lowerLeft');
    const findings = laneInvariantFindings(model, shortLayout);
    assert.ok(
      findings.some(finding => finding.includes('names a lane this layout does not draw')),
      `expected a finding about an undrawn lane, got ${JSON.stringify(findings)}`,
    );
    // The opening set is checked the same way, from the other direction: a set naming a lane the
    // layout does not draw is a finding even with no arcs at all.
    const undrawnOpening = laneInvariantFindings(modelOf(['upperLeft', 'upperRight']), shortLayout);
    assert.deepEqual(undrawnOpening, [], 'the opening set here is fully drawn');
    const drawnNothing = laneInvariantFindings(modelOf(['upperLeft', 'right']), LANES.filter(l => l.id !== 'right'));
    assert.ok(drawnNothing.some(finding => finding.includes('which this layout does not draw')));
  });
});

/* -------------------------------------------------------------------------- */
/* The v2 bridge (D4)                                                         */
/* -------------------------------------------------------------------------- */

describe('the v2 bridge reproduces the prefix model exactly (§3.2, D4)', () => {
  test('a count is a prefix of LANE_ORDER', () => {
    for (const count of LANE_SET_SIZES) {
      assert.deepEqual(laneSetForCount(count), LANE_ORDER.slice(0, count));
      assert.equal(laneSetForCount(count).length, count);
    }
    // Out-of-range counts clamp rather than throwing: a hand-built chart still resolves.
    assert.deepEqual(laneSetForCount(0), LANE_ORDER.slice(0, 2));
    assert.deepEqual(laneSetForCount(99), LANE_ORDER);
    assert.deepEqual(laneSetForCount(NaN), LANE_ORDER);
  });

  test('lanesAt is last-entry-wins, inclusive at the boundary', () => {
    const history = laneSetHistoryOf([
      { timeMs: 0, count: 2 },
      { timeMs: 1000, count: 3 },
      { timeMs: 2000, count: 4 },
    ]);
    assert.deepEqual(lanesAt(history, 0), LANE_ORDER.slice(0, 2));
    assert.deepEqual(lanesAt(history, 999), LANE_ORDER.slice(0, 2));
    assert.deepEqual(lanesAt(history, 1000), LANE_ORDER.slice(0, 3), 'inclusive at the change instant');
    assert.deepEqual(lanesAt(history, 1999), LANE_ORDER.slice(0, 3));
    assert.deepEqual(lanesAt(history, 2000), LANE_ORDER.slice(0, 4));
    assert.deepEqual(lanesAt(history, 1e9), LANE_ORDER.slice(0, 4));
  });

  test('an empty history means every lane, which is v2’s “no rows timeline”', () => {
    for (const timeMs of [0, 1000, 1e9]) {
      assert.deepEqual(lanesAt([], timeMs), LANE_ORDER);
    }
  });

  test('last-entry-wins on the four hard charts’ three-entry shape', () => {
    // The shipped hard charts step `0 → 4`, then twice more: bloom-theory 12800/19200,
    // neon-skyline 14286/22857, overclock 12414/19310, pixel-heart 13714/20571. Each is a
    // three-entry timeline, and the reading of it has to be the same one `rowCountAt` took.
    const shapes: LaneCountChange[][] = [
      [{ timeMs: 0, count: 4 }, { timeMs: 12800, count: 5 }, { timeMs: 19200, count: 6 }],
      [{ timeMs: 0, count: 4 }, { timeMs: 14286, count: 5 }, { timeMs: 22857, count: 6 }],
      [{ timeMs: 0, count: 4 }, { timeMs: 12414, count: 5 }, { timeMs: 19310, count: 6 }],
      [{ timeMs: 0, count: 4 }, { timeMs: 13714, count: 5 }, { timeMs: 20571, count: 6 }],
    ];
    for (const shape of shapes) {
      const history = laneSetHistoryOf(shape);
      assert.deepEqual(history.map(entry => entry.lanes.length), [4, 5, 6]);
      for (const [index, entry] of shape.entries()) {
        assert.deepEqual(lanesAt(history, entry.timeMs), LANE_ORDER.slice(0, entry.count));
        assert.deepEqual(lanesAt(history, entry.timeMs + 1), LANE_ORDER.slice(0, entry.count));
        if (index > 0) {
          assert.deepEqual(lanesAt(history, entry.timeMs - 1), LANE_ORDER.slice(0, shape[index - 1].count));
        }
      }
      assert.equal(new Set(history.map(entry => JSON.stringify(entry.lanes))).size, 3);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Resolving notes                                                            */
/* -------------------------------------------------------------------------- */

/** A note at `timeMs` in `lane`, of the simplest type — the fold only reads time and lane. */
function note(index: number, timeMs: number, lane: LaneId, type: RelaneableNote['type'] = 'tap'): RelaneableNote {
  return { index, timeMs, lane, type };
}

/** The v2 chart's own timeline: two rows, then three at 10 s. */
const CHART_ROWS: LaneCountChange[] = [
  { timeMs: 0, count: 2 },
  { timeMs: 10000, count: 3 },
];

describe('notesForLaneHistory folds at the note’s own instant (D6, D7)', () => {
  const notes: RelaneableNote[] = [
    note(0, 1000, 'upperLeft'), // two lanes live → upperLeft
    note(1, 2000, 'upperRight'), // two lanes live → upperRight
    note(2, 11000, 'lowerLeft'), // three lanes live → lowerLeft exists
  ];
  const history = laneSetHistoryOf(CHART_ROWS);

  test('a fully claimed history reproduces the authored chart exactly', () => {
    const folded = notesForLaneHistory(notes, history, LANES, PLAYFIELD_CENTRE);
    folded.forEach((resolved, index) => {
      const authored = notes[index];
      assert.equal(
        resolved.geometry,
        laneById(authored.lane),
        `note ${index} must sit in its authored lane`,
      );
      assert.equal(resolved.timeMs, authored.timeMs);
      assert.equal(resolved.index, authored.index);
      assert.equal(resolved.lane, authored.lane, 'the authored lane is kept for the judgement to report');
    });
  });

  test('a missed change folds the would-be new lane onto the nearest live one — and only that lane', () => {
    // The player never made the 2→3 change, so their history is the opening count alone.
    const missed = laneSetHistoryOf([{ timeMs: 0, count: 2 }]);
    const folded = notesForLaneHistory(notes, missed, LANES, PLAYFIELD_CENTRE);

    assert.equal(folded[0].geometry, laneById('upperLeft'), 'a lane that exists must not move');
    assert.equal(folded[1].geometry, laneById('upperRight'), 'a lane that exists must not move');
    // Note 2 was authored in `lowerLeft`, which does not exist at two lanes: it folds to the
    // nearest open lane on the left side, which is `upperLeft` — the geometric rule, not the old
    // middle-lane rule.
    assert.equal(folded[2].geometry, laneById('upperLeft'));
    assert.equal(folded[2].lane, 'lowerLeft', 'the authored lane is kept');
  });

  test('the fold never adds, drops or renumbers a note', () => {
    for (const entries of [CHART_ROWS, [{ timeMs: 0, count: 2 }], []]) {
      const folded = notesForLaneHistory(notes, laneSetHistoryOf(entries), LANES, PLAYFIELD_CENTRE);
      assert.equal(folded.length, notes.length);
      assert.deepEqual(folded.map(n => n.index), notes.map(n => n.index));
      assert.deepEqual(folded.map(n => n.timeMs), notes.map(n => n.timeMs));
      assert.deepEqual(folded.map(n => n.lane), notes.map(n => n.lane));
    }
  });

  test('a break in a closed lane still aims at the playfield centre (D7)', () => {
    // The format's wart, preserved rather than fixed: aiming a break at its folded lane would move
    // every break star off the rim, which is an art change (`breakStar.ts:242`).
    const withBreak: RelaneableNote[] = [note(0, 11000, 'right', 'break')];
    const folded = notesForLaneHistory(withBreak, laneSetHistoryOf([{ timeMs: 0, count: 2 }]), LANES, PLAYFIELD_CENTRE);
    assert.deepEqual(folded[0].target, PLAYFIELD_CENTRE);
    // Even though its geometry folded somewhere real.
    assert.notEqual(folded[0].geometry, laneById('right'));
  });

  test('a hold keeps its end time and a laneChange its toLane', () => {
    // The v2 fixture here carried a `slideDir`; v3 has no direction field, and what must survive the
    // fold instead is the arc's **arrival lane**. `session.start` rebuilds every note through this
    // function, so a `toLane` dropped here would be missing from the note a player is judged
    // against — the only place phase 3 needs both endpoints (D8).
    const tailed: RelaneableNote[] = [
      { index: 0, timeMs: 1000, lane: 'upperLeft', type: 'hold', endTimeMs: 1500 },
      { index: 1, timeMs: 2000, lane: 'upperRight', type: 'laneChange', toLane: 'lowerLeft' },
    ];
    const folded = notesForLaneHistory(tailed, history, LANES, PLAYFIELD_CENTRE);
    assert.equal(folded[0].endTimeMs, 1500);
    assert.equal(folded[1].toLane, 'lowerLeft');
    assert.equal(folded[0].toLane, undefined, 'a hold carries no toLane');
  });

  test('targets are hoisted from the same lane the geometry names', () => {
    const folded = notesForLaneHistory(notes, laneSetHistoryOf([{ timeMs: 0, count: 2 }]), LANES, PLAYFIELD_CENTRE);
    for (const resolved of folded) {
      assert.deepEqual(resolved.target, hitTargetCentre(resolved.geometry));
    }
  });

  test('idempotent when fed its own output', () => {
    // The session re-lanes its own note list, so this has to be a no-op on a resolved array.
    const once = notesForLaneHistory(notes, history, LANES, PLAYFIELD_CENTRE);
    const twice = notesForLaneHistory(once, history, LANES, PLAYFIELD_CENTRE);
    assert.equal(JSON.stringify(twice), JSON.stringify(once));
  });
});

describe('resolveSpawnLanes folds at spawn − travel, not at the note’s play instant (D6)', () => {
  const TRAVEL_MS = 1500;

  /** `lowerLeft` opens at 12000 ms, when the 10000 ms arc settles. */
  const model = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'lowerLeft', 10000, 2000, true)]);
  const missed = modelOf(['upperLeft', 'upperRight'], [arc('upperLeft', 'lowerLeft', 10000, 2000, false)]);

  test('a note whose spawn lands inside the window is routed elsewhere, even if it is played after the settle', () => {
    // The seam between the two resolvers, stated as the case where they disagree: this note is
    // played at 13000 ms, after the lane has settled open, but it spawned at 11500 ms while the
    // lane was in flux — so it goes to `upperLeft`, and a resolver folding at the play instant
    // would leave it in `lowerLeft`.
    const late = [note(0, 13000, 'lowerLeft')];
    assert.deepEqual(routableLanesAt(model, 13000, TRAVEL_MS), set('upperLeft', 'upperRight', 'lowerLeft'));

    const spawned = resolveSpawnLanes(model, late, TRAVEL_MS, LANES);
    assert.equal(spawned[0].geometry, laneById('upperLeft'));
    assert.equal(spawned[0].lane, 'lowerLeft', 'the authored lane is kept');

    // The v2 bridge, folding at the play instant against the same settled state, keeps the lane —
    // which is exactly the disagreement, and why both functions name each other.
    const atPlay = notesForLaneHistory(late, [{ timeMs: 12000, lanes: set('upperLeft', 'upperRight', 'lowerLeft') }], LANES, PLAYFIELD_CENTRE);
    assert.equal(atPlay[0].geometry, laneById('lowerLeft'));
  });

  test('a note that spawns after the settle is routed onto the opened lane', () => {
    const after = [note(0, 20000, 'lowerLeft')];
    assert.equal(resolveSpawnLanes(model, after, TRAVEL_MS, LANES)[0].geometry, laneById('lowerLeft'));
    // And not when the arc was missed: the lane never opened.
    assert.equal(resolveSpawnLanes(missed, after, TRAVEL_MS, LANES)[0].geometry, laneById('upperLeft'));
  });

  test('a break note is aimed at the centre when the caller passes one (D7)', () => {
    const breaks = [note(0, 20000, 'lowerLeft', 'break')];
    assert.deepEqual(resolveSpawnLanes(model, breaks, TRAVEL_MS, LANES, PLAYFIELD_CENTRE)[0].target, PLAYFIELD_CENTRE);
  });

  test('with no changes it is the identity on every open lane', () => {
    const open = modelOf(['upperLeft', 'lowerLeft', 'upperRight']);
    const notes = [note(0, 1000, 'upperLeft'), note(1, 2000, 'lowerLeft'), note(2, 3000, 'upperRight')];
    const resolved = resolveSpawnLanes(open, notes, TRAVEL_MS, LANES);
    resolved.forEach((instance, index) => {
      assert.equal(instance.geometry, laneById(notes[index].lane));
    });
  });
});

/* -------------------------------------------------------------------------- */
/* Determinism                                                                */
/* -------------------------------------------------------------------------- */

describe('two players who miss the same changes get the same chart', () => {
  // The quote's requirement, stated as the property it actually is: the notes are a pure function
  // of the *set* of performed changes, so anything computed from a history is reproducible.
  const notes: RelaneableNote[] = Array.from({ length: 60 }, (_, index) =>
    note(index, 500 + index * 400, LANE_ORDER[index % 4]),
  );

  const buildModel = (claimed: boolean[]) =>
    modelOf(
      ['upperLeft', 'upperRight'],
      [
        arc('upperLeft', 'lowerLeft', 8000, 1000, claimed[0]),
        arc('upperRight', 'right', 12000, 1000, claimed[1]),
        arc('upperLeft', 'left', 16000, 1000, claimed[2]),
      ],
    );

  test('the same missed arcs produce byte-identical notes', () => {
    // Both players made the same claims; the two histories are built independently, so equality is
    // a property of the data and not of a shared object.
    const playerA = resolveSpawnLanes(buildModel([true, false, false]), notes, 1500, LANES);
    const playerB = resolveSpawnLanes(buildModel([true, false, false]), notes, 1500, LANES);
    assert.equal(JSON.stringify(playerA), JSON.stringify(playerB));
  });

  test('a different set of claims produces a different chart — the mechanism is really the history', () => {
    const missedEverything = resolveSpawnLanes(buildModel([false, false, false]), notes, 1500, LANES);
    const claimedAll = resolveSpawnLanes(buildModel([true, true, true]), notes, 1500, LANES);
    assert.notEqual(JSON.stringify(missedEverything), JSON.stringify(claimedAll));
    // And it differs *only* in the lanes those arcs could reach: the first lane never moves, since
    // an opening arc only ever adds one.
    const moved = missedEverything.filter((instance, index) => instance.geometry !== claimedAll[index].geometry);
    assert.ok(moved.length > 0, 'the opened lanes must have received notes, or this proves nothing');
    for (const instance of missedEverything) {
      const claimed = claimedAll[instance.index];
      if (instance.geometry !== claimed.geometry) {
        assert.ok(
          // Only the lanes an opening arc can reach move. In `LANE_ORDER` terms those are the two
          // lower corners — `lowerLeft`, which one arc opens directly, and `lowerRight`, whose fold
          // depends on whether `right` is open. The upper pair never moves, because an opening arc
          // only ever adds a lane.
          instance.lane === 'lowerLeft' || instance.lane === 'lowerRight',
          `note ${instance.index} (authored lane ${instance.lane}) is not in a lane an opening arc adds`,
        );
      }
    }
  });

  test('claiming the same changes in the same order is all that matters', () => {
    // Rebuilding a model that means the same thing produces the same notes, which is what lets a
    // restart, a re-resolve or a replayed frame be a no-op on the picture.
    const once = resolveSpawnLanes(buildModel([true, true, false]), notes, 1500, LANES);
    const rebuilt = resolveSpawnLanes(buildModel([true, true, false]), notes, 1500, LANES);
    assert.equal(JSON.stringify(once), JSON.stringify(rebuilt));
  });

  test('the same missed slide produces byte-identical notes through the v2 bridge', () => {
    const history = laneSetHistoryOf(CHART_ROWS);
    assert.equal(
      JSON.stringify(notesForLaneHistory(notes, history, LANES, PLAYFIELD_CENTRE)),
      JSON.stringify(notesForLaneHistory(notes, laneSetHistoryOf(CHART_ROWS.map(entry => ({ ...entry }))), LANES, PLAYFIELD_CENTRE)),
    );
    assert.notEqual(
      JSON.stringify(notesForLaneHistory(notes, laneSetHistoryOf([{ timeMs: 0, count: 2 }]), LANES, PLAYFIELD_CENTRE)),
      JSON.stringify(notesForLaneHistory(notes, history, LANES, PLAYFIELD_CENTRE)),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* The module's own type-level surface                                        */
/* -------------------------------------------------------------------------- */

describe('the module’s surface', () => {
  test('every v2 count change maps to a lane set change', () => {
    // A smoke test for the bridge's shapes: `laneSetHistoryOf` is the only conversion, and it keeps
    // each entry's instant as the key a claim is recorded under.
    const history: LaneSetChange[] = laneSetHistoryOf(CHART_ROWS);
    assert.deepEqual(history.map(entry => entry.timeMs), [0, 10000]);
    assert.deepEqual(history[1].lanes, set('upperLeft', 'upperRight', 'lowerLeft'));
  });

  test('the lane ids this module works with are the geometry’s own', () => {
    // A compile-time check with a runtime witness: `LaneSet` is a set of `geometry.ts`'s `LaneId`,
    // not a second spelling of the same six strings.
    const ids: LaneSet = laneSetOf([...LANE_ORDER]);
    assert.deepEqual(ids, [...LANE_ORDER]);
    assert.equal(ids.length, LANE_ORDER.length);
  });
});
