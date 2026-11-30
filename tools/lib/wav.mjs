// 16-bit PCM WAV authoring, written by hand.
//
// The intermediate format exists only to reach ffmpeg, so it is the simplest thing
// that ffmpeg reads without complaint: canonical 44-byte RIFF/WAVE header, then
// interleaved little-endian signed 16-bit samples. `pcm_s16le` is the one encoding
// every ffmpeg build accepts, and 16 bits is what the delivered AAC will hold
// anyway — 24-bit input would mean dithering decisions this milestone has no reason
// to make.
//
// The header records the exact frame count the render produced. That number is the
// contract: `meta.lengthSamples` (what the game and the charts align to) and the
// encoded container's `duration_ts` are both asserted against it downstream, so a
// WAV written with a wrong count must fail here rather than drift by a frame.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const HEADER_BYTES = 44;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;
const WAVE_FORMAT_PCM = 1;
const FORMAT_CHUNK_BYTES = 16;

// Converts one float sample to signed 16-bit. Clamp first, then round, so a sample
// at +1.0 and one at +3.0 both land on 32767 rather than wrapping to the opposite
// polarity — wrapping is the classic "one loud sample turns into a full-scale click"
// bug. `Math.round` rather than truncation keeps the conversion symmetric about zero
// (truncation biases every negative sample toward zero, which is audible as
// distortion on quiet material and measurable as a DC offset).
export function floatToInt16(sample) {
  const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;
  return Math.round(clamped * 32767);
}

export function encodeWav({ channels, sampleRate }) {
  if (!Array.isArray(channels) || channels.length === 0) {
    throw new TypeError('encodeWav: channels must be a non-empty array of Float32Array');
  }
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) {
    throw new TypeError(`encodeWav: sampleRate must be a positive integer, got ${sampleRate}`);
  }

  const frameCount = channels[0].length;
  if (frameCount === 0) {
    throw new TypeError('encodeWav: channels must contain at least one frame');
  }
  for (let ch = 0; ch < channels.length; ch += 1) {
    const channel = channels[ch];
    if (!(channel instanceof Float32Array)) {
      throw new TypeError(`encodeWav: channel ${ch} is not a Float32Array`);
    }
    if (channel.length !== frameCount) {
      // Unequal channel lengths would silently interleave garbage, so they are fatal
      // rather than padded: an exactly-declared length is the whole point of the
      // sample-exact contract.
      throw new TypeError(
        `encodeWav: channel ${ch} has ${channel.length} frames, channel 0 has ${frameCount}`,
      );
    }
  }

  const channelCount = channels.length;
  const blockAlign = channelCount * BYTES_PER_SAMPLE;
  const byteRate = sampleRate * blockAlign;
  const dataBytes = frameCount * blockAlign;

  const buffer = Buffer.alloc(HEADER_BYTES + dataBytes);
  buffer.write('RIFF', 0, 'ascii');
  // The RIFF size field counts everything after itself: the 4-byte 'WAVE' tag plus
  // both chunks. Getting this off by 4 is the most common hand-rolled-WAV bug, and
  // ffmpeg tolerates it, so it is computed rather than typed.
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(FORMAT_CHUNK_BYTES, 16);
  buffer.writeUInt16LE(WAVE_FORMAT_PCM, 20);
  buffer.writeUInt16LE(channelCount, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);

  let offset = HEADER_BYTES;
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let ch = 0; ch < channelCount; ch += 1) {
      buffer.writeInt16LE(floatToInt16(channels[ch][frame]), offset);
      offset += BYTES_PER_SAMPLE;
    }
  }

  return buffer;
}

// `file` is written relative to the caller's cwd; the parent directory is created so
// a first build into a fresh `lyra/assets/.tmp/` needs no setup step.
export function writeWav(file, { channels, sampleRate }) {
  const buffer = encodeWav({ channels, sampleRate });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, buffer);
  return { file, bytes: buffer.length, frames: channels[0].length, channels: channels.length, sampleRate };
}
