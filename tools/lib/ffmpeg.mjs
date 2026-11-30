// The one place the pipeline shells out to ffmpeg.
//
// Three jobs, all through `spawnSync` with an argument array (no shell, so nothing
// to quote):
//
//   encodeAac  — WAV in, `.m4a` out, with the flag set the phase plan measured as
//                byte-deterministic: `-map_metadata -1 -fflags +bitexact
//                -flags:a +bitexact` keep the encoder and version strings out of the
//                container, and `-c:a aac -ar 44100` pin the codec and rate so a
//                machine-level default cannot change the bytes.
//   probeJson  — `-of json` rather than the flat `key=value` lines the phase-1
//                spike script parses, because `duration` appears in both the stream
//                and the format section and flat output silently keeps only one.
//   decodeToF32— decode back to raw PCM on stdout, which is how the build measures
//                what actually shipped (decoded peak, spectral centroid) instead of
//                trusting the render it just made.
//
// The style is deliberately the same as `lyra/scripts/gen-spike-tone.mjs`: preflight
// with `-version` so a missing binary reads as "install ffmpeg" instead of `ENOENT`,
// keep the command as data, and print a repo-relative one-liner generated from the
// same array so the docs can quote what ran.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const SAMPLE_RATE = 44100;

// A 50 s stereo decode at 44.1 kHz is ~17 MB of float samples; milestone 2 needs
// that and the cost of allowing it now is nothing. `timeout` is per-process: a wedged
// encoder must fail the build, not hang the terminal.
const MAX_BUFFER = 64 * 1024 * 1024;
const FFMPEG_TIMEOUT_MS = 120_000;
const FFPROBE_TIMEOUT_MS = 30_000;

const INSTALL_HINT = 'install ffmpeg (brew install ffmpeg / apt install ffmpeg) and re-run';

// Preflight, once per process, for whichever binaries the caller needs. Throwing a
// plain Error here is right: a missing ffmpeg is an environment failure, not a
// finding about an asset, and the orchestrator reports it as such.
let preflighted = null;

export function requireTools(tools = ['ffmpeg', 'ffprobe']) {
  if (preflighted === null) preflighted = new Set();
  const missing = [];
  for (const tool of tools) {
    if (preflighted.has(tool)) continue;
    const result = spawnSync(tool, ['-version'], {
      encoding: 'utf8',
      timeout: FFPROBE_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
    });
    if (result.error || result.status !== 0) {
      missing.push(tool);
      continue;
    }
    preflighted.add(tool);
  }
  if (missing.length > 0) {
    throw new Error(`${missing.join(' and ')} not available — ${INSTALL_HINT}.`);
  }
}

// Mirrors the spike script's quoting so a printed command can be pasted into a shell
// verbatim. Only characters that are unambiguously safe in every POSIX shell are left
// bare.
export function shellQuote(arg) {
  return /^[A-Za-z0-9_./=+:-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

// `cwd` is optional and only affects how paths are printed: the build passes the repo
// root so the logged command uses repo-relative paths rather than one machine's
// absolute worktree path. A path outside `cwd` stays absolute — relativising it would
// print a `../../..` chain that is no more portable and much harder to read.
export function printableCommand(tool, args, cwd) {
  const shown = args.map(arg => {
    if (!cwd || typeof arg !== 'string' || !path.isAbsolute(arg)) return arg;
    const relative = path.relative(cwd, arg);
    return relative !== '' && !relative.startsWith('..') ? relative : arg;
  });
  return [tool, ...shown.map(shellQuote)].join(' ');
}

function run(tool, args, { cwd, timeoutMs = FFMPEG_TIMEOUT_MS } = {}) {
  const result = spawnSync(tool, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER,
    cwd,
  });
  if (result.error) {
    // ENOENT can still surface here if a caller skipped requireTools; translate it
    // rather than leaking a Node error code into a build log.
    if (result.error.code === 'ENOENT') {
      throw new Error(`${tool} not available — ${INSTALL_HINT}.`);
    }
    throw new Error(`could not run ${tool}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    throw new Error(`${tool} exited ${result.status}${stderr ? `\n${stderr}` : ''}`);
  }
  return result;
}

// The exact argument array, exported so the build can print it and a test can assert
// on it without re-deriving the flags.
export function buildEncodeArgs({ input, output, bitrate, channels }) {
  if (!Number.isInteger(channels) || channels < 1 || channels > 2) {
    throw new TypeError(`buildEncodeArgs: channels must be 1 or 2, got ${channels}`);
  }
  if (!/^\d+k$/.test(String(bitrate))) {
    throw new TypeError(`buildEncodeArgs: bitrate must look like "128k", got ${bitrate}`);
  }
  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    input,
    '-c:a',
    'aac',
    '-b:a',
    String(bitrate),
    '-ar',
    String(SAMPLE_RATE),
    '-ac',
    String(channels),
    '-map_metadata',
    '-1',
    '-fflags',
    '+bitexact',
    '-flags:a',
    '+bitexact',
    output,
  ];
}

export function encodeAac({ input, output, bitrate, channels, cwd }) {
  requireTools(['ffmpeg']);
  if (!existsSync(input)) {
    throw new Error(`encodeAac: input ${input} does not exist`);
  }
  const args = buildEncodeArgs({ input, output, bitrate, channels });
  run('ffmpeg', args, { cwd });
  if (!existsSync(output)) {
    throw new Error(`encodeAac: ffmpeg reported success but ${output} does not exist`);
  }
  return { output, command: printableCommand('ffmpeg', args, cwd ?? process.cwd()) };
}

// Measured loudness, from ffmpeg's EBU R128 meter.
//
// Parsed from `ebur128=peak=true`'s summary block rather than from `loudnorm`'s JSON,
// for a reason worth recording: `loudnorm` reports the numbers it *decided* on, and in
// one-pass mode it silently switches to `normalization_type: "dynamic"` on peaky
// material and then misses its own target (measured: −16.59 LUFS for a requested −14,
// with the encoded file at +0.7 dBFS true peak). `ebur128` is a meter, not a
// controller: it reports what is there.
//
//   I   — integrated loudness over the gated programme, in LUFS
//   TP  — maximum true peak (4× oversampled), in dBTP
//   LRA — loudness range, in LU
//
// The summary is the last thing ebur128 prints, so the parse starts from the final
// `Summary:` marker. A missing marker is an error rather than a silently-zero reading:
// a loudness of 0 LUFS would pass a band check and mean nothing.
export function measureLoudness(file, { cwd } = {}) {
  requireTools(['ffmpeg']);
  if (!existsSync(file)) {
    throw new Error(`measureLoudness: ${file} does not exist`);
  }
  const args = ['-nostdin', '-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'];
  const result = spawnSync('ffmpeg', args, {
    encoding: 'utf8',
    timeout: FFMPEG_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    cwd,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') throw new Error(`ffmpeg not available — ${INSTALL_HINT}.`);
    throw new Error(`could not run ffmpeg: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    throw new Error(`ffmpeg ebur128 exited ${result.status}${stderr ? `\n${stderr}` : ''}`);
  }
  return parseEbur128(String(result.stderr ?? ''));
}

// Exported so the shape can be tested against a captured log without running ffmpeg.
export function parseEbur128(log) {
  const summaryAt = log.lastIndexOf('Summary:');
  if (summaryAt < 0) {
    throw new Error('ebur128 produced no summary block — cannot measure loudness');
  }
  const summary = log.slice(summaryAt);

  const integrated = /I:\s*(-?\d+(?:\.\d+)?|-inf)\s*LUFS/i.exec(summary);
  const range = /LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/i.exec(summary);
  const truePeak = /Peak:\s*(-?\d+(?:\.\d+)?|-inf)\s*dBFS/i.exec(summary);

  if (!integrated) throw new Error('ebur128 summary has no integrated loudness (I)');
  if (!truePeak) throw new Error('ebur128 summary has no true peak (Peak)');

  const number = match => (match && /-inf/i.test(match[1]) ? -Infinity : Number(match[1]));

  return {
    integratedLufs: number(integrated),
    truePeakDbtp: number(truePeak),
    loudnessRangeLu: range ? Number(range[1]) : null,
  };
}

// ---------------------------------------------------------------------------
// Band analysis: one highpass/lowpass split and the RMS inside it
// ---------------------------------------------------------------------------

// `measureBandRms(file, { lowHz, highHz })` returns the RMS level in dBFS of `file`
// restricted to `[lowHz, highHz]`, by putting `highpass`/`lowpass` in front of
// `astats` and reading its overall `RMS level dB`.
//
// This exists separately from `probeJson` for one measured reason: **`astats` logs at
// info level.** The obvious implementation reuses the pipeline's `-v error` convention
// and then parses an empty string, which reads as "distinctness passed with NaN" — a
// silent false pass. So this function passes `-loglevel info`, and a missing
// `RMS level dB:` line is a thrown error rather than a zero.
//
// Two filters, in this order, because a band has two edges and one of them is not a
// band. `highpass` first removes the sub-bass that would otherwise dominate a
// "200–1000 Hz" measurement; `lowpass` then bounds the top. Both are first-order
// (6 dB/oct) as ffmpeg defaults them, which is deliberately gentle: this is a
// fingerprint feature, not a mastering tool, and a steeper filter's ringing would put
// energy from one band into the next.
//
// `-nostats` keeps the progress line out of the log without hiding the summary, and
// `-f null -` means nothing is written. Measured cost: ~1.6 s for a 51 s stereo file.
export function measureBandRms(file, { lowHz = 0, highHz = null, cwd } = {}) {
  requireTools(['ffmpeg']);
  if (!existsSync(file)) {
    throw new Error(`measureBandRms: ${file} does not exist`);
  }
  const filters = [];
  if (lowHz > 0) filters.push(`highpass=f=${lowHz}`);
  if (highHz !== null) filters.push(`lowpass=f=${highHz}`);
  if (filters.length === 0) throw new TypeError('measureBandRms: give at least one of lowHz/highHz');

  const args = [
    '-nostdin',
    '-hide_banner',
    '-nostats',
    '-loglevel',
    'info',
    '-i',
    file,
    '-af',
    [...filters, 'astats=measure_perchannel=none:measure_overall=RMS_level'].join(','),
    '-f',
    'null',
    '-',
  ];
  const result = spawnSync('ffmpeg', args, {
    encoding: 'utf8',
    timeout: FFMPEG_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    cwd,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') throw new Error(`ffmpeg not available — ${INSTALL_HINT}.`);
    throw new Error(`could not run ffmpeg: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    throw new Error(`ffmpeg astats exited ${result.status}${stderr ? `\n${stderr}` : ''}`);
  }

  return parseAstatsRms(String(result.stderr ?? ''), { file, lowHz, highHz });
}

// Exported so the parse can be exercised against a captured log without running ffmpeg.
export function parseAstatsRms(log, { file = '<log>', lowHz = 0, highHz = null } = {}) {
  const matches = [...log.matchAll(/RMS level dB:\s*(-?\d+(?:\.\d+)?|-inf)/g)];
  if (matches.length === 0) {
    throw new Error(
      `astats produced no "RMS level dB" line for ${file} (${lowHz}–${highHz ?? 'Nyquist'} Hz) — ` +
        'it logs at info level, so a filtered run with -loglevel error parses as silence',
    );
  }
  // `measure_perchannel=none` leaves exactly one overall line; take the last so a
  // future per-channel summary could not silently change which number is reported.
  const raw = matches[matches.length - 1][1];
  const db = /-inf/i.test(raw) ? -Infinity : Number(raw);
  return { rmsDb: db, lowHz, highHz };
}

export function probeJson(file, { cwd } = {}) {
  requireTools(['ffprobe']);
  const fields = 'codec_name,sample_rate,channels,duration,duration_ts,bit_rate,nb_frames';
  const args = [
    '-v',
    'error',
    '-show_entries',
    `stream=${fields}:format=duration,size,bit_rate`,
    '-of',
    'json',
    file,
  ];
  const result = run('ffprobe', args, { cwd, timeoutMs: FFPROBE_TIMEOUT_MS });

  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`ffprobe produced unparseable JSON for ${file}: ${error.message}`);
  }

  const stream = parsed.streams?.[0];
  if (!stream) throw new Error(`ffprobe found no stream in ${file}`);

  const numeric = ['sample_rate', 'channels', 'duration', 'duration_ts', 'bit_rate', 'nb_frames'];
  const out = {};
  for (const [key, value] of Object.entries(stream)) {
    out[key] = numeric.includes(key) && value !== undefined ? Number(value) : value;
  }
  const format = parsed.format ?? {};
  return {
    stream: out,
    format: {
      duration: format.duration === undefined ? undefined : Number(format.duration),
      size: format.size === undefined ? undefined : Number(format.size),
      bit_rate: format.bit_rate === undefined ? undefined : Number(format.bit_rate),
    },
  };
}

// Decode to interleaved float32 on stdout and split into per-channel arrays. `-vn`
// keeps a video stream (there is none) from changing the layout and `-f f32le`
// removes ffmpeg's 16-bit staging so the measurement is of the decoder's output.
export function decodeToF32(file, { channels } = {}) {
  requireTools(['ffmpeg']);
  const args = [
    '-v',
    'error',
    '-i',
    file,
    '-f',
    'f32le',
    '-acodec',
    'pcm_f32le',
    '-ar',
    String(SAMPLE_RATE),
    '-vn',
    '-',
  ];
  const result = spawnSync('ffmpeg', args, {
    encoding: 'buffer',
    timeout: FFMPEG_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') throw new Error(`ffmpeg not available — ${INSTALL_HINT}.`);
    throw new Error(`could not run ffmpeg: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    throw new Error(`ffmpeg decode exited ${result.status}${stderr ? `\n${stderr}` : ''}`);
  }

  // Buffer to Float32Array without copying through a float64 intermediate: Node's
  // Buffer is byte-addressable but not 4-byte aligned in general, so slice the bytes
  // into a fresh ArrayBuffer first.
  const bytes = result.stdout;
  const aligned = new ArrayBuffer(bytes.length - (bytes.length % 4));
  new Uint8Array(aligned).set(bytes.subarray(0, aligned.byteLength));
  const interleaved = new Float32Array(aligned);

  const channelCount = channels ?? 1;
  if (!Number.isInteger(channelCount) || channelCount < 1) {
    throw new TypeError(`decodeToF32: channels must be a positive integer, got ${channels}`);
  }
  const frames = Math.floor(interleaved.length / channelCount);
  const out = [];
  for (let ch = 0; ch < channelCount; ch += 1) {
    const channel = new Float32Array(frames);
    for (let frame = 0; frame < frames; frame += 1) {
      channel[frame] = interleaved[frame * channelCount + ch];
    }
    out.push(channel);
  }
  return { channels: out, frames, sampleRate: SAMPLE_RATE };
}
