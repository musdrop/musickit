/**
 * Standard MIDI File (SMF) export — spec §10.7 / §13.5.
 *
 * Scope is deliberately limited: only events that genuinely map to MIDI notes
 * (a pitch plus a duration) are exported. Filters, delays, reverb, sample
 * slices and continuous modulation are NOT representable and are omitted — the
 * spec explicitly declines to promise lossless MIDI.
 *
 * Written directly (no dependency): SMF is a well-documented binary format and
 * an extra library would blur who owns format correctness.
 */

import type { MusicEvent, RenderPlan } from '@musickit/core';

/** Ticks per quarter note. 960 divides common subdivisions cleanly. */
export const DEFAULT_PPQ = 960;

export interface MidiExportOptions {
  readonly ppq?: number;
  /** Initial tempo written as a meta event. Defaults to the plan's BPM. */
  readonly bpm?: number;
  /** Skip events quieter than this linear gain. */
  readonly minGain?: number;
  /** Export each track as its own MIDI track. Defaults to true. */
  readonly perTrack?: boolean;
}

export interface MidiExportResult {
  readonly bytes: Buffer;
  readonly trackCount: number;
  readonly noteCount: number;
  readonly skipped: number;
  readonly warnings: readonly string[];
}

interface MidiNote {
  readonly pitch: number;
  readonly startTicks: number;
  readonly durationTicks: number;
  readonly velocity: number;
  readonly channel: number;
}

/** Convert linear gain to a MIDI velocity (1..127). */
export function gainToVelocity(gain: number | undefined): number {
  const value = gain ?? 1;
  if (!Number.isFinite(value) || value <= 0) return 1;
  // Velocity is roughly perceptual; a square-root curve tracks loudness better
  // than a linear map.
  return Math.max(1, Math.min(127, Math.round(Math.sqrt(Math.min(1, value)) * 127)));
}

function variableLengthQuantity(value: number): number[] {
  if (value < 0) throw new RangeError('VLQ cannot encode negative values');
  const bytes = [value & 0x7f];
  let rest = value >>> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  return bytes;
}

function chunk(id: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(id, 0, 'ascii');
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

function buildMidiTrack(
  events: ReadonlyArray<
    | { kind: 'meta'; delta: number; bytes: number[] }
    | { kind: 'noteOn'; delta: number; pitch: number; velocity: number; channel: number }
    | { kind: 'noteOff'; delta: number; pitch: number; channel: number }
  >,
): Buffer {
  const parts: Buffer[] = [];
  for (const event of events) {
    parts.push(Buffer.from(variableLengthQuantity(event.delta)));
    switch (event.kind) {
      case 'meta':
        parts.push(Buffer.from(event.bytes));
        break;
      case 'noteOn':
        parts.push(Buffer.from([0x90 | (event.channel & 0x0f), event.pitch, event.velocity]));
        break;
      case 'noteOff':
        parts.push(Buffer.from([0x80 | (event.channel & 0x0f), event.pitch, 0x40]));
        break;
    }
  }
  // End of track.
  parts.push(Buffer.from([0x00, 0xff, 0x2f, 0x00]));
  return chunk('MTrk', Buffer.concat(parts));
}

/** Extract MIDI-representable notes from a plan's events. */
export function extractMidiNotes(
  plan: RenderPlan,
  options: MidiExportOptions = {},
): { notes: MidiNote[]; skipped: number; warnings: string[] } {
  const ppq = options.ppq ?? DEFAULT_PPQ;
  const beatsPerSecond = plan.bpm / 60;
  const ticksPerSecond = beatsPerSecond * ppq;
  const minGain = options.minGain ?? 0;

  const notes: MidiNote[] = [];
  const warnings: string[] = [];
  let skipped = 0;

  plan.tracks.forEach((track, index) => {
    const channel = index % 16;
    for (const event of plan.events) {
      if (event.trackId !== track.id) continue;
      if (!isMidiNoteEvent(event)) {
        skipped++;
        continue;
      }
      if ((event.gain ?? 1) < minGain) {
        skipped++;
        continue;
      }

      notes.push({
        pitch: event.pitch!,
        startTicks: Math.round(event.startSeconds * ticksPerSecond),
        // A zero-length note is unplayable in most DAWs.
        durationTicks: Math.max(1, Math.round(event.durationSeconds * ticksPerSecond)),
        velocity: gainToVelocity(event.gain),
        channel,
      });
    }
  });

  if (plan.tracks.length > 16) {
    warnings.push(
      `Only 16 MIDI channels exist; ${plan.tracks.length} tracks were folded onto channels 0-15.`,
    );
  }
  if (skipped > 0) {
    warnings.push(
      `${skipped} event(s) were not exported because they have no MIDI pitch or are ` +
        'sample-only hits. Effects and modulation are not represented in MIDI.',
    );
  }

  return { notes, skipped, warnings };
}

function isMidiNoteEvent(event: MusicEvent): boolean {
  if (typeof event.pitch !== 'number') return false;
  if (!Number.isInteger(event.pitch) || event.pitch < 0 || event.pitch > 127) return false;
  // A zero-length event is degenerate but still a real note onset; the encoder
  // clamps it to one tick rather than dropping it silently.
  return event.durationSeconds >= 0 && event.startSeconds >= 0;
}

/** Encode a Render Plan as a standard MIDI file. */
export function exportMidi(
  plan: RenderPlan,
  options: MidiExportOptions = {},
): MidiExportResult {
  const ppq = options.ppq ?? DEFAULT_PPQ;
  const bpm = options.bpm ?? plan.bpm;
  const perTrack = options.perTrack ?? true;

  const { notes, skipped, warnings } = extractMidiNotes(plan, options);

  // Header chunk: format 1 (multi-track) when splitting tracks.
  const header = Buffer.alloc(6);
  header.writeUInt16BE(perTrack ? 1 : 0, 0);
  header.writeUInt16BE(perTrack ? 1 + plan.tracks.length : 1, 2);
  header.writeUInt16BE(ppq, 4);

  const tracks: Buffer[] = [];

  // Track 0: tempo + time signature + name.
  const microsPerQuarter = Math.round(60_000_000 / bpm);
  const tempoMeta = [
    0xff,
    0x51,
    0x03,
    (microsPerQuarter >> 16) & 0xff,
    (microsPerQuarter >> 8) & 0xff,
    microsPerQuarter & 0xff,
  ];
  const sig = plan.timeSignature;
  const timeSigMeta = [0xff, 0x58, 0x04, sig.numerator, Math.round(Math.log2(sig.denominator)), 24, 8];
  const titleBytes = Array.from(Buffer.from(plan.compositionId, 'utf8'));
  const nameMeta = [0xff, 0x03, ...variableLengthQuantity(titleBytes.length), ...titleBytes];

  tracks.push(
    buildMidiTrack([
      { kind: 'meta', delta: 0, bytes: nameMeta },
      { kind: 'meta', delta: 0, bytes: timeSigMeta },
      { kind: 'meta', delta: 0, bytes: tempoMeta },
    ]),
  );

  const groups = perTrack
    ? plan.tracks.map((track) => notes.filter((n) => channelOfTrackIndex(plan, track.id) === n.channel))
    : [notes];

  const trackNames = perTrack ? plan.tracks.map((t) => t.name) : ['MusicKit'];

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!.slice().sort((a, b) => a.startTicks - b.startTicks || a.pitch - b.pitch);
    const nameText = Array.from(Buffer.from(trackNames[i] ?? `Track ${i + 1}`, 'utf8'));
    const trackNameMeta = [
      0xff,
      0x03,
      ...variableLengthQuantity(nameText.length),
      ...nameText,
    ];

    type Timed = {
      tick: number;
      order: number;
      kind: 'noteOn' | 'noteOff';
      note: MidiNote;
    };
    const timed: Timed[] = [];
    for (const note of group) {
      // Note-offs sort before note-ons at the same tick so repeated pitches retrigger.
      timed.push({ tick: note.startTicks, order: 0, kind: 'noteOn', note });
      timed.push({ tick: note.startTicks + note.durationTicks, order: -1, kind: 'noteOff', note });
    }
    timed.sort((a, b) => (a.tick === b.tick ? a.order - b.order : a.tick - b.tick));

    const serialized: Array<
      | { kind: 'meta'; delta: number; bytes: number[] }
      | { kind: 'noteOn'; delta: number; pitch: number; velocity: number; channel: number }
      | { kind: 'noteOff'; delta: number; pitch: number; channel: number }
    > = [{ kind: 'meta', delta: 0, bytes: trackNameMeta }];

    let lastTick = 0;
    for (const item of timed) {
      const delta = item.tick - lastTick;
      lastTick = item.tick;
      if (item.kind === 'noteOn') {
        serialized.push({
          kind: 'noteOn',
          delta,
          pitch: item.note.pitch,
          velocity: item.note.velocity,
          channel: item.note.channel,
        });
      } else {
        serialized.push({
          kind: 'noteOff',
          delta,
          pitch: item.note.pitch,
          channel: item.note.channel,
        });
      }
    }

    tracks.push(buildMidiTrack(serialized));
  }

  const body = Buffer.concat([chunk('MThd', header), ...tracks]);
  return { bytes: body, trackCount: tracks.length, noteCount: notes.length, skipped, warnings };
}

function channelOfTrackIndex(plan: RenderPlan, trackId: string): number {
  return plan.tracks.findIndex((t) => t.id === trackId) % 16;
}

/** Minimal parse-back of an SMF header, used by tests and `doctor`. */
export function readMidiInfo(bytes: Buffer): {
  format: number;
  trackCount: number;
  ppq: number;
} {
  if (bytes.length < 14) throw new RangeError('not a MIDI file: too short');
  if (bytes.toString('ascii', 0, 4) !== 'MThd') throw new RangeError('not a MIDI file: missing MThd');
  return {
    format: bytes.readUInt16BE(8),
    trackCount: bytes.readUInt16BE(10),
    ppq: bytes.readUInt16BE(12),
  };
}
