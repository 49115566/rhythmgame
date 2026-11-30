// Generates the phase-1 audio spike tone: three seconds of 440 Hz sine with a
// soft click at the attack and a short fade out, as AAC in an .m4a container.
//
// SPIKE-ONLY. Phase 2's `tools/synth` supersedes this file entirely; nothing in
// the finished game should import or regenerate this tone. It exists so the
// audio probe has a known-good, tiny signal with no licensing or download step.
//
// Why ffmpeg and why this exact invocation:
//   - One lavfi source, one filter chain. `aevalsrc` lets the attack click be
//     summed *inside* the source expression, so no `amix` is involved. `amix`
//     without `normalize=0` silently halves each input — that would ship a tone
//     at ~half the intended level and turn a generation bug into a false "too
//     quiet" device verdict. Amplitude 0.35 sine (≈ -9 dBFS) plus a 0.5 peak
//     click stays below 1.0, so the sum cannot clip.
//   - `-fflags +bitexact -flags:a +bitexact -map_metadata -1` strip the
//     container's encoder/version strings, so regenerating is byte-identical
//     run to run. A different ffmpeg build may still vary by a few bytes
//     through the encoder itself, which is why the assertions below are
//     bounds, never an exact size or a committed checksum.
//
// The file is committed. Generating it at install time would put an ffmpeg
// prerequisite on every fresh clone for a 44 KB throwaway.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const outputDir = path.join(projectRoot, 'assets/audio/spike');
const outputFile = path.join(outputDir, 'spike-tone.m4a');

function fail(message) {
  console.error(`gen-spike-tone: ${message}`);
  process.exit(1);
}

// The exact command, kept as an argument array so there is no shell and no
// quoting to get wrong. The printed one-liner below is generated from it, so
// the docs can quote what actually ran rather than a hand-copied twin.
const SOURCE =
  "aevalsrc='0.35*sin(2*PI*440*t)+if(lt(t,0.012),0.5*sin(2*PI*3000*t)*exp(-t*400),0)':s=44100:d=3";

const ffmpegArgs = [
  '-y',
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  SOURCE,
  // 440 Hz for the full three seconds, plus a 3 kHz exponential-decay click
  // confined to the first 12 ms so the attack is audible as a transient.
  '-af',
  'afade=t=out:st=2.6:d=0.4',
  '-c:a',
  'aac',
  '-b:a',
  '128k',
  '-ar',
  '44100',
  '-ac',
  '1',
  '-map_metadata',
  '-1',
  '-fflags',
  '+bitexact',
  '-flags:a',
  '+bitexact',
  outputFile,
];

// Printed with the output path relative to the project, so milestone 6 can
// transcribe the line into `docs/device-testing.md` verbatim instead of pasting
// one machine's absolute worktree path.
const printableCommand = [
  'ffmpeg',
  ...ffmpegArgs.slice(0, -1).map(shellQuote),
  shellQuote(path.relative(projectRoot, outputFile)),
].join(' ');

function shellQuote(arg) {
  return /^[A-Za-z0-9_./=+:-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

// Preflight rather than let spawnSync report ENOENT: the message a person needs
// is "install ffmpeg", not a Node error code.
const version = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
if (version.error || version.status !== 0) {
  fail('ffmpeg is not available — install ffmpeg (brew install ffmpeg / apt install ffmpeg) and re-run.');
}

mkdirSync(outputDir, { recursive: true });

// Regeneration is the point, so the file is overwritten unconditionally.
const encode = spawnSync('ffmpeg', ffmpegArgs, { encoding: 'utf8' });
if (encode.error) {
  fail(`could not run ffmpeg: ${encode.error.message}`);
}
if (encode.status !== 0) {
  fail(`ffmpeg exited ${encode.status}\n${encode.stderr.trim()}`);
}
if (!existsSync(outputFile)) {
  fail(`ffmpeg reported success but ${path.relative(projectRoot, outputFile)} does not exist`);
}

// Assert the properties the probe depends on, using ffprobe — the file, not the
// command line, is what ships. Bounds rather than exact values: the encoder may
// pick a slightly different bitrate for the same nominal 128k (measured 114–127
// kbps across ffmpeg builds) and byte counts are not stable across builds.
const probe = spawnSync(
  'ffprobe',
  [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,sample_rate,channels',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1',
    outputFile,
  ],
  { encoding: 'utf8' },
);
if (probe.error || probe.status !== 0) {
  fail(`ffprobe could not read the output: ${probe.error?.message ?? probe.stderr.trim()}`);
}

const fields = Object.fromEntries(
  probe.stdout
    .split('\n')
    .map(line => line.split('='))
    .filter(pair => pair.length === 2)
    .map(([key, value]) => [key.trim(), value.trim()]),
);

const problems = [];
const codec = fields.codec_name;
const sampleRate = Number(fields.sample_rate);
const channels = Number(fields.channels);
const duration = Number(fields.duration);
const bytes = statSync(outputFile).size;

if (codec !== 'aac') problems.push(`codec is ${codec ?? 'unknown'}, expected aac`);
if (sampleRate !== 44100) problems.push(`sample rate is ${fields.sample_rate ?? 'unknown'}, expected 44100`);
if (channels !== 1) problems.push(`${fields.channels ?? 'unknown'} channels, expected mono`);
if (!(duration >= 2.9 && duration <= 3.1)) problems.push(`duration is ${fields.duration ?? 'unknown'}s, expected ~3s`);
// 60 KB is the plan's ceiling for this tone; failing here keeps a bloated asset
// out of the repository rather than out of the bundle.
if (!(bytes > 0 && bytes < 61440)) problems.push(`size is ${bytes} bytes, expected under 61440`);

if (problems.length > 0) {
  fail(`${problems.length} problem(s) with ${path.relative(projectRoot, outputFile)}:\n  - ${problems.join('\n  - ')}`);
}

console.log(printableCommand);
console.log(
  `\nwrote ${path.relative(projectRoot, outputFile)} — ${bytes} bytes, ${duration.toFixed(3)}s, ` +
    `${codec} ${sampleRate} Hz ${channels === 1 ? 'mono' : `${channels}ch`}`,
);
