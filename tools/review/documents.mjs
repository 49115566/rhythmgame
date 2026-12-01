// The review packet's two documents: `review.json` (the record) and `review.md` (the table).
//
// # What makes these documents rather than a report
//
// The phase plan's last act is "listen to and look at the output", and the aesthetic verdict is
// a person's. So the documents are written **once by the pipeline, with every verdict cell
// empty**, and then annotated by hand. That shape drives three decisions that are otherwise
// hard to justify:
//
// 1. **The verdict merge.** `--review` reads the committed documents first and carries forward
//    any non-null `verdict` (in `review.json`) or non-empty `Verdict` cell (in `review.md`), by
//    asset path. Without this, regenerating the packet after a rebuild would silently discard a
//    person's judgement — which is the one thing in this milestone a machine must not overwrite.
//    It is also what makes `--review` idempotent: run it twice and the second run changes
//    nothing, including the verdicts.
//
// 2. **The freshness assertion.** Because a verdict is carried forward rather than recomputed,
//    `review.json`'s *measurements* can go stale while its verdicts stay right. So
//    `assertReviewFresh` regenerates both documents with the verdicts forced from the committed
//    copy and requires the text to match byte-for-byte. A hand-edited loudness figure, a
//    hand-edited dimension, or a packet built before the last asset change all fail there, and
//    they fail naming the path.
//
// 3. **The blank-verdict assertion is behind a flag.** `--require-blank-verdicts` is the
//    milestone's gate: it proves no verdict was silently pre-filled. It is not always-on
//    because the first time a person judges the work, an always-on check would fail — and a gate
//    that breaks the moment it is used is a gate people delete.
//
// # The coverage rule, stated where a reader will meet it
//
// `review.json` names every manifest output **except** the review figures themselves (`kind`
// starting `review-`). A waveform is the evidence for judging a song, not a thing to be judged;
// asking for a verdict on the spectrogram of Overclock, whose only purpose is to help someone
// judge Overclock, would be circular. The rule is printed in this file's header, in `review.md`'s
// own text, and in `--review-check`'s output, so nobody has to infer it from a diff.
//
// # Why the table is re-rendered rather than appended to
//
// Every run regenerates both documents in full from the measured rows. Appending would make the
// document a log rather than a record, and two runs would produce two tables. The merge above is
// what preserves the human half while the machine half is rebuilt.

import { existsSync, readFileSync } from 'node:fs';

import { AssetAssertionError, assert, assertEqual } from '../lib/assert.mjs';
import { canonicalise } from '../lib/manifest.mjs';
import { hueName } from './rows.mjs';

export const REVIEW_SCHEMA_VERSION = 1;

// Repo-relative to `lyra/assets/`: the same convention the manifest uses for its outputs.
export const REVIEW_JSON_PATH = 'review/review.json';
export const REVIEW_MD_PATH = 'review/review.md';

// ---------------------------------------------------------------------------
// Reading what is already committed
// ---------------------------------------------------------------------------

export function readCommitted(file) {
  if (!existsSync(file)) return null;
  return readFileSync(file, 'utf8');
}

// The verdicts already written, by asset path. A malformed committed file is not fatal for the
// merge — it is a document being rewritten anyway — but it is worth saying, because silently
// starting from scratch is how a person's judgement disappears.
export function readVerdictsFromJson(text, { warn = () => {} } = {}) {
  if (!text) return new Map();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    warn(`the committed ${REVIEW_JSON_PATH} is not valid JSON (${error.message}); its verdicts are not carried forward`);
    return new Map();
  }
  const verdicts = new Map();
  for (const asset of parsed.assets ?? []) {
    if (typeof asset?.path !== 'string') continue;
    if (asset.verdict === null || asset.verdict === undefined) continue;
    verdicts.set(asset.path, asset.verdict);
  }
  return verdicts;
}

// The verdict column of the committed `review.md`, by asset path. The path is the first cell in
// backticks and the verdict is the last cell, which is why the writer puts them there — the
// parse and the render are two halves of one format and are kept beside each other for that
// reason.
const MD_ROW = /^\| `([^`]+)` \|/;

export function readVerdictsFromMarkdown(text) {
  const verdicts = new Map();
  if (!text) return verdicts;
  for (const line of text.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const match = MD_ROW.exec(line);
    if (!match) continue;
    const assetPath = match[1];
    const cells = splitCells(line);
    const last = cells[cells.length - 1] ?? '';
    const verdict = unescapeCell(last).trim();
    if (verdict !== '') verdicts.set(assetPath, verdict);
  }
  return verdicts;
}

// Splits a markdown table row into trimmed, still-escaped cells. An escaped pipe is `\|` — never
// ` | ` — so splitting on the spaced form cannot cut a cell in half.
function splitCells(line) {
  const trimmed = line.replace(/^\|/, '').replace(/\|\s*$/, '');
  return trimmed.split(' | ');
}

function unescapeCell(value) {
  return String(value).replace(/\\\|/g, '|').replace(/\\\\/g, '\\');
}

// ---------------------------------------------------------------------------
// The verdict merge
// ---------------------------------------------------------------------------

// Applies the carried verdicts to `rows`, in place, and returns a small report of what was
// carried so the caller can print it. `review.json` is authoritative when the two documents
// disagree only in the sense that it is the machine-readable record; a disagreement itself is
// reported, because it means one of the two was edited and the other was not.
export function applyVerdicts(rows, { jsonVerdicts, mdVerdicts, warn = () => {} }) {
  let carried = 0;
  const disagreements = [];
  for (const row of rows) {
    if (row.evidence) continue;
    const fromJson = jsonVerdicts.get(row.path);
    const fromMd = mdVerdicts.get(row.path);
    if (fromJson !== undefined && fromMd !== undefined && String(fromJson) !== String(fromMd)) {
      disagreements.push({ path: row.path, json: fromJson, md: fromMd });
    }
    const verdict = fromJson !== undefined ? fromJson : fromMd;
    if (verdict !== undefined) {
      row.verdict = verdict;
      carried += 1;
    }
  }
  if (disagreements.length > 0) {
    warn(
      `${disagreements.length} verdict(s) differ between ${REVIEW_JSON_PATH} and ${REVIEW_MD_PATH}; ` +
        `the JSON record wins and the table is rewritten from it: ` +
        disagreements.map(entry => `${entry.path} (json ${JSON.stringify(entry.json)}, md ${JSON.stringify(entry.md)})`).join(', '),
    );
  }
  return { carried, disagreements, blank: rows.filter(row => !row.evidence && row.verdict === null).length };
}

// ---------------------------------------------------------------------------
// review.json
// ---------------------------------------------------------------------------

// The record. Deliberately flat and path-keyed: `assets` is an array sorted by path so a reader
// and a differ both see a stable order, and floats go through `canonicalise` so a last-digit
// difference in a transcendental cannot make two builds of the packet differ. No timestamps —
// the same rule the manifest follows, for the same reason.
export function renderJson({ manifest, rows }) {
  const assets = rows.map(row => {
    const record = {
      path: row.path,
      kind: row.kind,
      step: row.step,
      bytes: row.bytes,
      sha256Prefix: row.sha256Prefix,
      measure: row.measure,
      size: row.size,
      figure: row.figure,
      figureDetail: row.figureDetail,
    };

    if (row.measure === 'image') {
      record.dimensions = row.dimensions;
      record.hue = row.hue;
      record.hueName = row.hueName;
      record.hueDegrees = row.hueDegrees;
      record.hasAlpha = row.hasAlpha;
    }
    if (row.measure === 'audio') {
      record.durationMs = row.durationMs;
      record.loudnessLufs = row.loudnessLufs;
      // Whether that loudness figure is a measurement or the meter's floor. Recorded as a flag
      // rather than left to a reader who might not know R128's 400 ms block — see
      // `rows.mjs#MIN_LOUDNESS_BLOCK_MS` for the measurement behind it.
      record.loudnessMeasurable = row.loudnessMeasurable;
      if (row.loudnessNote) record.loudnessNote = row.loudnessNote;
      record.truePeakDbtp = row.truePeakDbtp;
      record.loudnessRangeLu = row.loudnessRangeLu;
      if (Number.isFinite(row.peakDbfs)) record.peakDbfs = row.peakDbfs;
      if (Number.isFinite(row.rmsDbfs)) record.rmsDbfs = row.rmsDbfs;
      record.sampleRate = row.sampleRate;
      record.channels = row.channels;
      record.codec = row.codec;
      record.containerDurationTs = row.containerDurationTs;
      record.declaredLengthSamples = row.declaredLengthSamples;
      record.containerFrameDelta = row.containerFrameDelta;
      if (row.audio) {
        record.songId = row.songId;
        record.audio = row.audio;
      }
    }
    if (row.evidence) {
      // The evidence is marked rather than mixed in silently, so a consumer counting "things to
      // judge" can filter on one key.
      record.evidence = true;
      record.figuresFor = row.kind.replace(/^review-/, '');
    } else {
      record.verdict = row.verdict ?? null;
    }

    return record;
  });

  const document = {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    // What this packet covers, so a reader can check the claim without re-reading the manifest.
    covers: {
      manifestSchemaVersion: manifest.schemaVersion,
      manifestGeneratorVersion: manifest.generator.version,
      outputCount: rows.length,
      reviewableCount: rows.filter(row => !row.evidence).length,
      evidenceCount: rows.filter(row => row.evidence).length,
      rule: 'every manifest output whose kind does not start with "review-"',
    },
    assets,
  };

  return `${JSON.stringify(canonicalise(document), null, 2)}\n`;
}

// ---------------------------------------------------------------------------
// review.md
// ---------------------------------------------------------------------------

// A cell value, escaped so a `|` cannot break the table. Backslashes are escaped first, or an
// escape would be escaped twice.
function cell(value) {
  if (value === null || value === undefined || value === '') return '';
  return String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function bytesLabel(count) {
  if (count >= 1024 * 1024) return `${(count / (1024 * 1024)).toFixed(2)} MB`;
  return `${(count / 1024).toFixed(1)} KB`;
}

// The loudness-or-hue column. Which one it is depends on the asset's kind, and the header says
// so rather than the reader having to guess from the value.
//
// For audio shorter than one R128 gating block the loudness column shows peak and RMS instead of
// an integrated figure, because the meter's floor is not a reading — see
// `rows.mjs#MIN_LOUDNESS_BLOCK_MS`. The column header names both cases so neither is silently
// reinterpreted.
function assessmentCell(row) {
  if (row.measure === 'audio') {
    if (row.loudnessMeasurable) {
      return `${row.loudnessLufs.toFixed(1)} LUFS · TP ${row.truePeakDbtp.toFixed(1)} dBTP`;
    }
    const peak = Number.isFinite(row.peakDbfs) ? row.peakDbfs.toFixed(1) : row.truePeakDbtp.toFixed(1);
    const rms = Number.isFinite(row.rmsDbfs) ? `RMS ${row.rmsDbfs.toFixed(1)}` : 'RMS —';
    return `peak ${peak} dBFS · ${rms}`;
  }
  if (row.measure === 'image') {
    if (row.hue === null) return 'achromatic';
    return `${row.hueName} (${row.hueDegrees}° · ${row.hue.toFixed(3)})`;
  }
  // A JSON interchange document has neither a loudness nor a hue, and repeating its schema
  // summary from the size column would be noise in the one column a reader scans fastest.
  return '—';
}

// The document. Regenerated in full every run; the only cell that survives a regeneration is the
// verdict, which was merged into `rows` before this is called.
export function renderMarkdown({ manifest, rows, coverage, generatedBy }) {
  const reviewable = rows.filter(row => !row.evidence);
  const evidence = rows.filter(row => row.evidence);
  const totalBytes = rows.reduce((sum, row) => sum + row.bytes, 0);
  const reviewableBytes = reviewable.reduce((sum, row) => sum + row.bytes, 0);
  const evidenceBytes = evidence.reduce((sum, row) => sum + row.bytes, 0);
  const songs = reviewable.filter(row => row.audio);

  const lines = [];

  lines.push('# Asset review packet — phase 2, milestone 7');
  lines.push('');
  lines.push(
    'This table is the machine half of the phase\'s last step. Every measurement in it is taken from the',
  );
  lines.push(
    'committed bytes by `node tools/build-assets.mjs --review`, and every `Verdict` cell is **blank** until a',
  );
  lines.push(
    'person fills it in. The pipeline does not think anything here is good; it only says what is there.',
  );
  lines.push('');
  lines.push('Generated by `' + generatedBy + '`. Do not hand-edit a measurement: re-run `--review` instead.');
  lines.push('Fill the `Verdict` column by hand, then run `--review-check` — see `lyra/docs/asset-review.md`.');
  lines.push('');

  lines.push('## What this packet covers');
  lines.push('');
  lines.push(
    `\`${coverage.rule}\`. That is **${reviewable.length} assets** to judge, and the **${evidence.length}** review`,
  );
  lines.push(
    'figures are the evidence for judging them, so they appear in their own section and carry no verdict:',
  );
  lines.push('a verdict on a spectrogram would only restate the verdict on the song it shows.');
  lines.push('');
  lines.push('| | count | bytes |');
  lines.push('|---|---:|---:|');
  lines.push(`| Assets under review | ${reviewable.length} | ${bytesLabel(reviewableBytes)} |`);
  lines.push(`| Evidence figures | ${evidence.length} | ${bytesLabel(evidenceBytes)} |`);
  lines.push(`| **Total** | ${rows.length} | ${bytesLabel(totalBytes)} |`);
  lines.push('');
  lines.push(
    `The whole tree is \`lyra/assets/\` at ${bytesLabel(totalBytes)} across ${rows.length} manifest outputs, against the`,
  );
  lines.push('15 MB budget. The phase-1 spike tone and these two documents are the only committed assets that');
  lines.push('are not pipeline outputs.');
  lines.push('');

  // ---- The table ---------------------------------------------------------
  lines.push('## Assets under review');
  lines.push('');
  lines.push(
    '`Size / duration` is the container duration for audio, the pixel dimensions for an image, and a one-line',
  );
  lines.push(
    'schema summary for a JSON interchange document. `Loudness or hue` is integrated loudness and true peak',
  );
  lines.push(
    'for audio, and the circular mean hue of the chromatic ink for an image — the two numbers a listener and a',
  );
  lines.push('viewer respectively judge first.');
  lines.push('');
  lines.push('| Asset | Kind | Size / duration | Bytes | Loudness or hue | Verdict |');
  lines.push('|---|---|---|---:|---|---|');

  for (const row of reviewable) {
    lines.push(
      `| \`${cell(row.path)}\` | ${cell(row.kind)} | ${cell(row.size)} | ${row.bytes} | ${cell(assessmentCell(row))} | ${cell(row.verdict)} |`,
    );
  }

  lines.push('');

  // ---- Songs, with the fingerprint beside the verdict ---------------------
  if (songs.length > 0) {
    lines.push('## Songs: what the machine measured, for reading beside the verdict');
    lines.push('');
    lines.push(
      'These are milestone 3\'s own cross-checks, re-measured here so a rejected song\'s evidence sits beside the',
    );
    lines.push(
      'judgement rather than in a build log nobody keeps. **They cannot tell you a song sounds like its genre** —',
    );
    lines.push(
      'that is the listen step. They can tell you the codec did not move an onset, that the four songs are not',
    );
    lines.push('the same pad at four tempos, and that the loop does not click.');
    lines.push('');
    lines.push('| Song | BPM | Length | Events | Onset precision (±5 ms) | Transient recall | Spectral centroid | Seam step |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const row of songs) {
      const audio = row.audio;
      lines.push(
        `| ${cell(row.songId)} | ${audio.bpm} | ${audio.seconds.toFixed(2)} s | ${audio.eventCount} | ` +
          `${audio.onsetStrongWithin}/${audio.onsetStrongPeaks} (${audio.onsetPrecision}%) | ` +
          `${audio.onsetRecall}% | ${audio.centroidHz} Hz | ${audio.seamStepRms}× |`,
      );
    }
    lines.push('');
    lines.push(
      '`Onset precision` is the gate: every one of the strongest detected onsets must sit within ±5 ms of a',
    );
    lines.push(
      'declared event. `Transient recall` is printed and only loosely gated, because a dense arrangement',
    );
    lines.push('legitimately merges transients. `Seam step` is measured through the encoder.');
    lines.push('');
    lines.push('The four songs\' band balance, which is the fingerprint\'s largest component:');
    lines.push('');
    const bandNames = songs[0]?.audio?.bandNames ?? [];
    lines.push(`| Song | ${bandNames.join(' | ')} |`);
    lines.push(`|---|${bandNames.map(() => '---:').join('|')}|`);
    for (const row of songs) {
      lines.push(
        `| ${cell(row.songId)} | ${row.audio.bandFractions.map(value => `${(value * 100).toFixed(1)}%`).join(' | ')} |`,
      );
    }
    lines.push('');
    lines.push('Each column is a share of the song\'s energy in that band, normalised across the four bands.');
    lines.push('');
  }

  // ---- The evidence ------------------------------------------------------
  lines.push('## Evidence figures');
  lines.push('');
  lines.push('These are what to look at, produced from the assets above. They are pipeline outputs and are');
  lines.push('byte-checked with everything else, but they carry no verdict.');
  lines.push('');
  lines.push('| Figure | For | Size | Bytes |');
  lines.push('|---|---|---|---:|');
  for (const row of evidence) {
    lines.push(`| \`${cell(row.path)}\` | ${cell(row.kind.replace(/^review-/, ''))} | ${cell(row.size)} | ${row.bytes} |`);
  }
  lines.push('');
  lines.push(
    'The spectrograms have `legend=0` on purpose: a drawn legend bakes type through ffmpeg\'s own font lookup,',
  );
  lines.push(
    'which is the environment-dependent cliff this pipeline bans from every raster. The scale is: **log',
  );
  lines.push(
    'frequency on the vertical axis, lowest band at the bottom; colour is level in dB, quiet dark to loud',
  );
  lines.push('bright.**');
  lines.push('');

  // ---- Procedure ---------------------------------------------------------
  lines.push('## Filling this in');
  lines.push('');
  lines.push('1. Play the five audio assets in order and look at the figures, following `lyra/docs/asset-review.md`.');
  lines.push('2. Write a verdict in the `Verdict` cell above for each asset under review, and the same string in');
  lines.push('   the matching `verdict` field of `review.json`. Both are carried forward by the next `--review`.');
  lines.push('3. Run `node tools/build-assets.mjs --review-check`. It checks coverage, that the measurements are');
  lines.push('   fresh, and that every figure a row refers to exists.');
  lines.push('');
  lines.push(
    'A rejection is a **definition change plus a rebuild**, not an edit to a committed asset — the pipeline',
  );
  lines.push('regenerates everything from source, so a hand-edited PNG would be caught by `assets:check` as a');
  lines.push('generator that no longer reproduces its output.');
  lines.push('');

  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Freshness
// ---------------------------------------------------------------------------

// The first differing line, for a failure that points at something instead of saying "differs".
function firstDifference(expected, actual) {
  const expectedLines = expected.split('\n');
  const actualLines = actual.split('\n');
  const limit = Math.max(expectedLines.length, actualLines.length);
  for (let i = 0; i < limit; i += 1) {
    if (expectedLines[i] !== actualLines[i]) {
      return { line: i + 1, expected: expectedLines[i] ?? '<end of file>', actual: actualLines[i] ?? '<end of file>' };
    }
  }
  return null;
}

// The freshness gate. `regenerated` is what a `--review` run would write *now*; `committed` is
// what is in the tree. A difference means one of three things and the message says which:
//
//   * a measurement was hand-edited (the committed figure disagrees with the bytes);
//   * the packet is stale (an asset changed after the packet was written);
//   * the document layout changed without a re-run.
//
// Verdicts are forced from the committed copy before this comparison, so a person's judgement
// never counts as staleness — only the machine half is compared.
export function assertReviewFresh({ path, committed, regenerated }) {
  if (committed === null) {
    throw new AssetAssertionError(
      `lyra/assets/${path}`,
      'is missing — run `node tools/build-assets.mjs --review` to write the packet',
    );
  }
  if (committed === regenerated) return { path, fresh: true };
  const diff = firstDifference(regenerated, committed);
  throw new AssetAssertionError(
    `lyra/assets/${path}`,
    diff
      ? `is stale or hand-edited — line ${diff.line} would now read ${JSON.stringify(diff.expected.slice(0, 120))} ` +
        `but the committed file reads ${JSON.stringify(diff.actual.slice(0, 120))}. Re-run \`--review\`; if the ` +
        'difference is in a verdict, the verdict was not carried because it was edited in only one document'
      : 'differs from what `--review` would write',
  );
}

// Two documents, two freshness comparisons, reported together so one run names every stale file
// rather than stopping at the first.
export function assertDocumentsFresh({ json, markdown }) {
  const findings = [];
  for (const entry of [json, markdown]) {
    try {
      assertReviewFresh(entry);
    } catch (error) {
      if (!(error instanceof AssetAssertionError)) throw error;
      findings.push(error);
    }
  }
  if (findings.length > 0) {
    throw new AssetAssertionError(
      'lyra/assets/review/',
      `${findings.length} document(s) are not what the pipeline would write now:\n` +
        findings.map(error => `  ${error.path}  ${error.reason}`).join('\n'),
    );
  }
  return { checked: 2 };
}

// Every figure a row refers to exists on disk. A `--clean` removes the review PNGs (they are
// declared outputs) but not `review.json` (it is not, because a person annotates it), so a
// blanket clean leaves a packet referring to absent figures. This turns that into a finding
// rather than a broken table.
export function assertEvidencePresent({ rows, assetsDir, exists }) {
  const missing = [];
  for (const row of rows) {
    if (!row.evidence) continue;
    if (!exists(`${assetsDir}/${row.path}`)) missing.push(row.path);
  }
  if (missing.length > 0) {
    throw new AssetAssertionError(
      'lyra/assets/review/',
      `${missing.length} review figure(s) named in review.json are not on disk: ${missing.join(', ')} — ` +
        'run `node tools/build-assets.mjs --review` to regenerate the packet',
    );
  }
  return { checked: rows.filter(row => row.evidence).length };
}

// Coverage of the **committed document**, not of the rows this process just built.
//
// That distinction is the point of this function. `assertReviewCoverage` in `rows.mjs` proves that
// the *generator* covers the manifest; this proves that the file on disk does. Without it, deleting
// a row from `review.json` would be reported as staleness by the freshness check — true, and
// unhelpful, because the finding a reader needs is "this asset has no row", naming the asset.
// Running this first means each gate names its own claim.
export function assertCommittedCoverage({ text, manifest }) {
  if (text === null) {
    throw new AssetAssertionError(
      `lyra/assets/${REVIEW_JSON_PATH}`,
      'is missing — run `node tools/build-assets.mjs --review` to write the packet',
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new AssetAssertionError(`lyra/assets/${REVIEW_JSON_PATH}`, `is not valid JSON (${error.message})`);
  }
  if (!Array.isArray(parsed.assets)) {
    throw new AssetAssertionError(`lyra/assets/${REVIEW_JSON_PATH}`, 'has no "assets" array');
  }

  const expected = new Set();
  for (const step of manifest.steps) {
    for (const output of step.outputs) {
      if (!output.kind.startsWith('review-')) expected.add(output.path);
    }
  }

  const named = new Map();
  for (const asset of parsed.assets) {
    if (typeof asset?.path !== 'string') continue;
    named.set(asset.path, (named.get(asset.path) ?? 0) + 1);
  }
  for (const [assetPath, count] of named) {
    if (expected.has(assetPath) && count > 1) {
      throw new AssetAssertionError(
        `lyra/assets/${REVIEW_JSON_PATH}`,
        `names ${assetPath} ${count} times — every asset under review must appear exactly once`,
      );
    }
  }

  const missing = [...expected].filter(assetPath => !named.has(assetPath)).sort();
  const extra = [...named.keys()]
    .filter(assetPath => !expected.has(assetPath) && !assetPath.startsWith('review/'))
    .sort();
  if (missing.length > 0 || extra.length > 0) {
    const parts = [];
    if (missing.length > 0) parts.push(`${missing.length} asset(s) have no row: ${missing.join(', ')}`);
    if (extra.length > 0) parts.push(`${extra.length} row(s) name an asset the manifest does not list: ${extra.join(', ')}`);
    throw new AssetAssertionError(`lyra/assets/${REVIEW_JSON_PATH}`, parts.join('; '));
  }

  return { covered: expected.size, named: named.size };
}

// The blank-verdict gate, read from the **committed document**, so pre-filling a cell is caught by
// this check naming that asset rather than by the freshness comparison saying "the file differs".
export function assertCommittedVerdictsBlank({ text }) {
  if (text === null) {
    throw new AssetAssertionError(`lyra/assets/${REVIEW_JSON_PATH}`, 'is missing — nothing to check');
  }
  const parsed = JSON.parse(text);
  const filled = (parsed.assets ?? []).filter(
    asset => !asset?.evidence && asset?.verdict !== null && asset?.verdict !== undefined,
  );
  if (filled.length === 0) {
    return { checked: (parsed.assets ?? []).filter(asset => !asset?.evidence).length };
  }
  const lines = filled.map(asset => `  ${asset.path}  verdict ${JSON.stringify(asset.verdict)}`);
  throw new AssetAssertionError(
    `lyra/assets/${REVIEW_JSON_PATH}`,
    `${filled.length} verdict cell(s) are not blank, so the packet is no longer an unjudged record:\n${lines.join('\n')}\n` +
      '  (if a person has judged these assets, that is the expected state — run without --require-blank-verdicts)',
  );
}

// The names of the figure kinds, for a check that wants to state the split without re-deriving it.
export const FIGURE_KINDS = Object.freeze(['review-waveform', 'review-spectrum', 'review-sheet']);
