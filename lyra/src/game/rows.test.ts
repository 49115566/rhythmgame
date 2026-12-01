/**
 * The row model: the quote's rule, as arithmetic — schema v2.
 *
 * Every test here is one clause of the paragraph this feature implements:
 *
 * > … This will change the number of rows there are. If a player misses this, the game will
 * > compress the notes down to whatever lanes are available. For example, if a player was
 * > supposed to go from two to three lanes and misses that swipe, all notes that would've been
 * > in the new lane will go to the middle lane. This is to maintain consistency across plays …
 *
 * The three claims that need pinning, in order of how much damage their absence would do:
 *
 * 1. **The fold is total, pure and idempotent**, and the middle lane is where the quote says.
 * 2. **A missed change is exactly a shorter history** — nothing else about the run differs.
 * 3. **Two players who miss the same change hold identical notes**, byte for byte.
 *
 * The last one is the quote's actual requirement ("they should have the same chart to play,
 * rather than having them be randomly generated"), so it is asserted as `JSON.stringify` equality
 * over the resolved arrays rather than as a property of a few notes.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { LANE_ORDER } from '@/game/geometry';
import {
  ROW_COUNT_MAX,
  ROW_COUNT_MIN,
  ROW_COUNTS,
  ROW_COUNT_DEFAULT,
  activeLaneIndices,
  classifyRowSwipe,
  compressLane,
  directionOfChange,
  isRowCount,
  middleLaneOf,
  notesForRowHistory,
  pendingRowChange,
  rowCountAt,
  type RelaneableNote,
  type RowChange,
} from '@/game/rows';
import { LANES, PLAYFIELD_CENTRE } from '@/game/geometry';
import type { PointerSample, PointerTrail } from '@/game/judgement';

/* -------------------------------------------------------------------------- */
/* The model                                                                  */
/* -------------------------------------------------------------------------- */

describe('the row count is a property of time', () => {
  test('an empty timeline means the default count, which is every lane', () => {
    // This is what keeps a pre-v2 chart — every committed chart and every fixture — playing
    // exactly as it did: the default is the whole layout, so the fold is the identity.
    assert.equal(ROW_COUNT_DEFAULT, ROW_COUNT_MAX);
    assert.equal(ROW_COUNT_DEFAULT, LANE_ORDER.length);
    for (const timeMs of [0, 1000, 999999]) {
      assert.equal(rowCountAt([], timeMs), ROW_COUNT_DEFAULT);
    }
  });

  test('the last change at or before the instant wins', () => {
    const rows: RowChange[] = [
      { timeMs: 0, count: 2 },
      { timeMs: 1000, count: 3 },
      { timeMs: 2000, count: 4 },
    ];
    assert.equal(rowCountAt(rows, 0), 2);
    assert.equal(rowCountAt(rows, 999), 2);
    // Inclusive at the boundary: the change applies *from* its own instant.
    assert.equal(rowCountAt(rows, 1000), 3);
    assert.equal(rowCountAt(rows, 1999), 3);
    assert.equal(rowCountAt(rows, 2000), 4);
    assert.equal(rowCountAt(rows, 1e9), 4);
  });

  test('every supported count is an integer in range, and nothing else is', () => {
    for (const count of ROW_COUNTS) assert.equal(isRowCount(count), true);
    for (const bad of [0, 1, 7, 2.5, NaN, Infinity, '3', null, undefined]) {
      assert.equal(isRowCount(bad), false, `${String(bad)} must not be a row count`);
    }
    assert.deepEqual([...ROW_COUNTS], [2, 3, 4, 5, 6]);
    assert.equal(ROW_COUNT_MIN, 2);
  });

  test('the live lanes are a prefix of LANE_ORDER, so lane i means one physical lane', () => {
    // The property the whole design rests on: a row count selects the first `count` lanes and
    // never renumbers the rest, which is why a phase-4 chart keeps its meaning and why a note does
    // not move when a row is added beside it.
    for (const count of ROW_COUNTS) {
      assert.deepEqual(activeLaneIndices(count), LANE_ORDER.slice(0, count).map((_, index) => index));
    }
    assert.deepEqual(activeLaneIndices(ROW_COUNT_MAX), [0, 1, 2, 3, 4, 5]);
  });
});

describe('the middle lane is the quote’s “middle lane”', () => {
  test('floor((count − 1) / 2), for every count', () => {
    assert.deepEqual(ROW_COUNTS.map(middleLaneOf), [0, 1, 1, 2, 2]);
  });

  test('the middle of the live set really is its median', () => {
    for (const count of ROW_COUNTS) {
      const live = activeLaneIndices(count);
      const middle = middleLaneOf(count);
      // "The middle of the ones you have". An **even** count has two middle lanes and this picks
      // the lower one, so the balance is off by exactly one there and by zero on an odd count —
      // the honest statement of the choice, rather than an equality that only holds half the time.
      const below = live.filter(lane => lane < middle).length;
      const above = live.filter(lane => lane > middle).length;
      assert.ok(
        Math.abs(below - above) <= 1,
        `lane ${middle} is not the median of ${JSON.stringify(live)}: ${below} below, ${above} above`,
      );
      assert.ok(live.includes(middle as never), `lane ${middle} must be live at ${count} rows`);
    }
    // The even/odd split, stated once so a change to `middleLaneOf` has to confront it.
    assert.equal(middleLaneOf(4), 1, 'four rows: the lower of the two middle lanes');
    assert.equal(middleLaneOf(5), 2, 'five rows: the single middle lane');
  });
});

describe('compressLane — the documented fallback, and the only one', () => {
  test('the quote’s own example: authored three, two available, the new lane goes to the middle', () => {
    // "if a player was supposed to go from two to three lanes and misses that swipe, all notes
    // that would've been in the new lane will go to the middle lane."
    assert.equal(compressLane(2, 2), 0, 'the new third lane folds onto the middle of the two');
    assert.equal(compressLane(0, 2), 0);
    assert.equal(compressLane(1, 2), 1);
    // And with the swipe made, the third lane exists and the note stays in it.
    assert.equal(compressLane(2, 3), 2);
  });

  test('a lane that still exists keeps its index', () => {
    for (const available of ROW_COUNTS) {
      for (let lane = 0; lane < available; lane += 1) {
        assert.equal(compressLane(lane, available), lane);
      }
    }
  });

  test('every surplus lane collapses onto the middle, for every (available, lane)', () => {
    for (const available of ROW_COUNTS) {
      for (let lane = available; lane < ROW_COUNT_MAX; lane += 1) {
        assert.equal(
          compressLane(lane, available),
          middleLaneOf(available),
          `lane ${lane} at ${available} rows must fold to the middle`,
        );
      }
    }
  });

  test('total and idempotent: any integer in, a valid live lane out', () => {
    const inputs = [-5, -1, 0, 1, 5, 6, 99, 2.7];
    for (const available of ROW_COUNTS) {
      for (const lane of inputs) {
        const folded = compressLane(lane, available);
        assert.ok(
          Number.isInteger(folded) && folded >= 0 && folded < available,
          `compressLane(${lane}, ${available}) = ${folded} is not a live lane`,
        );
        // Applying the fold twice cannot move a note again — which is what makes it safe to apply
        // in the resolver, the session and the renderer.
        assert.equal(compressLane(folded, available), folded);
      }
    }
  });

  test('no randomness: the same pair answers the same value every time', () => {
    // The quote's consistency requirement, at the level of the primitive.
    for (let attempt = 0; attempt < 50; attempt += 1) {
      assert.equal(compressLane(5, 3), compressLane(5, 3));
      assert.equal(compressLane(4, 2), compressLane(4, 2));
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Resolving notes against a history                                          */
/* -------------------------------------------------------------------------- */

/** A note at `timeMs` in `lane`, of the simplest type — the fold only reads time and lane. */
function note(index: number, timeMs: number, lane: number, type: RelaneableNote['type'] = 'tap'): RelaneableNote {
  return { index, timeMs, lane: lane as RelaneableNote['lane'], type };
}

/** The chart's own timeline for the tests below: two rows, then three at 10 s. */
const CHART_ROWS: RowChange[] = [
  { timeMs: 0, count: 2 },
  { timeMs: 10000, count: 3 },
];

describe('notesForRowHistory folds each note against the count at its own instant', () => {
  const notes: RelaneableNote[] = [
    note(0, 1000, 0), // two rows live → lane 0
    note(1, 2000, 1), // two rows live → lane 1
    note(2, 11000, 2), // three rows live → lane 2 exists
  ];

  test('a fully claimed history reproduces the authored chart exactly', () => {
    // The involution that makes a perfect run the authored chart, by construction.
    const folded = notesForRowHistory(notes, CHART_ROWS, LANES, PLAYFIELD_CENTRE);
    assert.deepEqual(folded.map(n => n.lane), [0, 1, 2]);
    folded.forEach((resolved, index) => {
      const authored = notes[index];
      assert.equal(resolved.geometry, LANES[authored.lane], `note ${index} must sit in its authored lane`);
      assert.equal(resolved.timeMs, authored.timeMs);
      assert.equal(resolved.index, authored.index);
    });
  });

  test('a missed change folds the would-be new lane onto the middle — and only that lane', () => {
    // The player never made the 2→3 slide, so their history is the opening count alone.
    const missed: RowChange[] = [{ timeMs: 0, count: 2 }];
    const folded = notesForRowHistory(notes, missed, LANES, PLAYFIELD_CENTRE);

    assert.equal(folded[0].geometry, LANES[0], 'a lane that exists must not move');
    assert.equal(folded[1].geometry, LANES[1], 'a lane that exists must not move');
    // Note 2 was authored in lane 2, which does not exist at two rows: it folds to the middle.
    assert.equal(folded[2].geometry, LANES[middleLaneOf(2)]);
    // The authored lane is *kept* — the judgement can still report what the chart asked for.
    assert.equal(folded[2].lane, 2);
  });

  test('the fold never adds, drops or renumbers a note', () => {
    // Decision 3 is one judgement per note, and `result()` throws if the counts do not sum to the
    // note count — so the fold must be a re-laning, not a filter.
    for (const history of [CHART_ROWS, [{ timeMs: 0, count: 2 }], []]) {
      const folded = notesForRowHistory(notes, history, LANES, PLAYFIELD_CENTRE);
      assert.equal(folded.length, notes.length);
      assert.deepEqual(folded.map(n => n.index), notes.map(n => n.index));
      assert.deepEqual(folded.map(n => n.timeMs), notes.map(n => n.timeMs));
    }
  });

  test('a break note still aims at the playfield centre after a fold', () => {
    const withBreak: RelaneableNote[] = [note(0, 1000, 5, 'break')];
    const folded = notesForRowHistory(withBreak, [{ timeMs: 0, count: 2 }], LANES, PLAYFIELD_CENTRE);
    assert.deepEqual(folded[0].target, PLAYFIELD_CENTRE);
  });

  test('a hold keeps its end time and a slide its direction', () => {
    const notesWithTail: RelaneableNote[] = [
      { index: 0, timeMs: 1000, lane: 0, type: 'hold', endTimeMs: 1500 },
      { index: 1, timeMs: 2000, lane: 1, type: 'slide', slideDir: 'inward' },
    ];
    const folded = notesForRowHistory(notesWithTail, [{ timeMs: 0, count: 2 }], LANES, PLAYFIELD_CENTRE);
    assert.equal(folded[0].endTimeMs, 1500);
    assert.equal(folded[1].slideDir, 'inward');
  });

  test('targets are hoisted from the same lane the geometry names', () => {
    // `judgement.ts#claimNote` tests a touch against `target`; the renderer draws `geometry`. They
    // must never disagree, or the note is drawn in one place and judged in another.
    const folded = notesForRowHistory(notes, [{ timeMs: 0, count: 2 }], LANES, PLAYFIELD_CENTRE);
    for (const resolved of folded) {
      assert.deepEqual(resolved.target, { x: resolved.geometry.to.x, y: resolved.geometry.to.y });
    }
  });
});

describe('two players who miss the same change get the same chart', () => {
  // The quote's requirement, stated as the property it actually is: the notes are a pure function
  // of the *set* of claimed changes, so anything computed from a history is reproducible.
  const notes: RelaneableNote[] = Array.from({ length: 60 }, (_, index) =>
    note(index, 500 + index * 400, index % 4),
  );

  const chart: RowChange[] = [
    { timeMs: 0, count: 2 },
    { timeMs: 5000, count: 3 },
    { timeMs: 10000, count: 4 },
  ];

  const resolve = (history: RowChange[]) => notesForRowHistory(notes, history, LANES, PLAYFIELD_CENTRE);

  test('the same missed slide produces byte-identical notes', () => {
    // Both players claimed the opening count and nothing else.
    const playerA = resolve([{ timeMs: 0, count: 2 }]);
    const playerB = resolve([{ timeMs: 0, count: 2 }]);
    assert.equal(JSON.stringify(playerA), JSON.stringify(playerB));
  });

  test('a different set of claims produces a different chart — the mechanism is really the history', () => {
    const missedEverything = resolve([{ timeMs: 0, count: 2 }]);
    const claimedBoth = resolve(chart);
    assert.notEqual(JSON.stringify(missedEverything), JSON.stringify(claimedBoth));
  });

  test('claiming the same changes in the same order is all that matters', () => {
    // Rebuilding a history that means the same thing produces the same notes, which is what lets
    // a restart, a re-resolve or a replayed frame be a no-op on the picture.
    const once = resolve(chart);
    const rebuilt = resolve(chart.map(change => ({ ...change })));
    assert.equal(JSON.stringify(once), JSON.stringify(rebuilt));
  });

  test('a partial claim differs from both extremes only in the lanes it could not reach', () => {
    const partial = resolve([
      { timeMs: 0, count: 2 },
      { timeMs: 5000, count: 3 },
    ]);
    const full = resolve(chart);
    // Notes inside the third-lane window that were authored in lane 3 fold at three rows but not
    // at four; everything authored in lanes 0–2 is identical, because a prefix never moves.
    const differing = partial.filter((resolved, index) => resolved.geometry !== full[index].geometry);
    for (const index of differing.map(resolved => resolved.index)) {
      assert.ok(notes[index].lane >= 3, `note ${index} (lane ${notes[index].lane}) must not have moved`);
    }
    assert.ok(differing.length > 0, 'the fourth lane must have received notes, or this proves nothing');
  });
});

/* -------------------------------------------------------------------------- */
/* The authored timeline's own helpers                                        */
/* -------------------------------------------------------------------------- */

describe('the direction a change asks for', () => {
  test('up when the count grows, down when it shrinks', () => {
    const rows: RowChange[] = [
      { timeMs: 0, count: 2 },
      { timeMs: 1000, count: 3 },
      { timeMs: 2000, count: 2 },
    ];
    assert.equal(directionOfChange(rows, 1), 'up');
    assert.equal(directionOfChange(rows, 2), 'down');
  });
});

describe('pendingRowChange finds the change a swipe at this instant could claim', () => {
  const rows: RowChange[] = [
    { timeMs: 0, count: 2 },
    { timeMs: 10000, count: 3 },
  ];

  test('the opening change is never pending once it is claimed, and is pending when it is not', () => {
    // `session.start` seeds index 0 as claimed — the run opens *in* that count — so this is the
    // function's contract rather than the session's convenience.
    assert.equal(pendingRowChange(rows, [0], 0), null);
    assert.equal(pendingRowChange(rows, [], 0)?.index, 0);
  });

  test('the window LEADS the change: claimable from −700 ms up to the instant, never after', () => {
    const window = 700;
    assert.equal(
      pendingRowChange(rows, [0], 10000 - window - 1),
      null,
      'before the window opens, nothing is pending',
    );
    assert.equal(pendingRowChange(rows, [0], 10000 - window)?.index, 1, 'at the window’s opening edge, pending');
    assert.equal(pendingRowChange(rows, [0], 9999)?.index, 1, 'inside the window, pending');
    assert.equal(pendingRowChange(rows, [0], 10000)?.index, 1, 'at the change instant, still claimable');
    assert.equal(
      pendingRowChange(rows, [0], 10001),
      null,
      'one ms after the change, the count has taken effect and the claim is gone',
    );
  });

  test('a late claim is impossible by construction, which is what keeps notes still', () => {
    // A trailing window would append a history entry at the authored instant and therefore re-lane
    // notes the player had already seen — and possibly already been judged on. The leading window
    // removes that class of bug rather than documenting it.
    for (const late of [10001, 10500, 12000]) {
      assert.equal(pendingRowChange(rows, [0], late), null, `a swipe at ${late} ms must claim nothing`);
    }
  });

  test('a claimed change is not offered again', () => {
    assert.equal(pendingRowChange(rows, [0, 1], 10000), null);
  });

  test('an empty timeline has nothing to claim', () => {
    assert.equal(pendingRowChange([], [], 5000), null);
  });
});

/* -------------------------------------------------------------------------- */
/* The gesture                                                                */
/* -------------------------------------------------------------------------- */

/** A trail of `samples` points travelling `dy` design px over `durationMs`, starting at `startMs`. */
function swipeTrail(dy: number, dx: number, durationMs = 60, startMs = 1000): PointerTrail {
  const steps = 6;
  const samples: PointerSample[] = Array.from({ length: steps + 1 }, (_, index) => ({
    pointerId: 1,
    timeMs: startMs + (durationMs * index) / steps,
    point: { x: 800 + (dx * index) / steps, y: 480 + (dy * index) / steps },
    phase: index === 0 ? ('down' as const) : ('move' as const),
  }));
  return { pointerId: 1, samples };
}

describe('classifyRowSwipe — a fast vertical sweep, and nothing else', () => {
  test('a fast swipe up the screen is “up” (design y grows downward)', () => {
    assert.equal(classifyRowSwipe(swipeTrail(-400, 0), 120), 'up');
  });

  test('a fast swipe down the screen is “down”', () => {
    assert.equal(classifyRowSwipe(swipeTrail(400, 0), 120), 'down');
  });

  test('a diagonal lane slide is not a row swipe', () => {
    // The guard against stealing a note gesture: the lanes run at up to 45° from vertical, so
    // vertical travel must be **at least twice** the horizontal for this to be a row change.
    // 400/300 and 400/250 are both inside that band. 400/200 is exactly the 2:1 boundary and is
    // therefore accepted, which is why it is not one of the rejected cases.
    assert.equal(classifyRowSwipe(swipeTrail(-400, 300), 120), null);
    assert.equal(classifyRowSwipe(swipeTrail(-400, 250), 120), null);
    // The boundary itself, pinned so "at least twice" cannot drift to "more than twice" silently.
    assert.equal(classifyRowSwipe(swipeTrail(-400, 200), 120), 'up');
  });

  test('a slow drag is not a row swipe', () => {
    // The same distance over a second is well under the 700 px/s threshold.
    assert.equal(classifyRowSwipe(swipeTrail(-400, 0, 1000), 120), null);
  });

  test('a short twitch is not a row swipe, however fast', () => {
    assert.equal(classifyRowSwipe(swipeTrail(-60, 0, 20), 120), null);
  });

  test('a stationary press is not a row swipe', () => {
    assert.equal(classifyRowSwipe(swipeTrail(0, 0), 120), null);
  });

  test('a missing or one-sample trail is never a row swipe', () => {
    assert.equal(classifyRowSwipe(undefined, 120), null);
    const single = swipeTrail(-400, 0);
    assert.equal(classifyRowSwipe({ pointerId: 1, samples: single.samples.slice(0, 1) }, 120), null);
  });
});
