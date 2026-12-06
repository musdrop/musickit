/**
 * Midnight Drive — a multi-track example.
 *
 * Demonstrates the features the spec requires of the MVP:
 *   - 8 logical tracks
 *   - explicit sections (intro / verse / chorus / outro)
 *   - synth voices for drums (no bundled samples needed)
 *   - reproducible randomness via a fixed seed
 *
 * One Strudel cycle === one bar. Bar indices are 0-based.
 *
 * MIXING NOTE (learned by measurement, see docs/mixing.md):
 * `gainDb` is applied ON TOP of whatever `gain()` the pattern already sets, and
 * a chord of 3 voices is ~9.5 dB hotter than a single note at the same gain.
 * These values were set by rendering each stem and measuring its peak, targeting
 * the peak levels noted per track. Do not tune them by ear in code.
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, arrange, withSeed, strudelPattern } from '@musickit/strudel';

const SEED = 42;

export default defineComposition({
  id: 'midnight-drive',
  title: 'Midnight Drive',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,
  seed: SEED,
  description: 'Lo-fi groove with pads, bass and a light percussion bed.',

  sections: [
    defineSection({ id: 'intro', name: 'Intro', startBar: 0, bars: 4, color: '#7C3AED' }),
    defineSection({ id: 'verse', name: 'Verse', startBar: 4, bars: 4, color: '#2563EB' }),
    defineSection({ id: 'chorus', name: 'Chorus', startBar: 8, bars: 4, color: '#059669' }),
    defineSection({ id: 'outro', name: 'Outro', startBar: 12, bars: 4, color: '#B45309' }),
  ],

  tracks: [
    // 1. Kick — four-on-the-floor. Target peak: -12 dBFS.
    defineTrack({
      id: 'kick',
      name: 'Kick',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -3,
      pattern: strudelPattern(
        arrange([
          4, note('c2').s('sine').attack(0.001).decay(0.18).sustain(0).gain(0.9).struct('x x x x'),
          12, note('c2').s('sine').attack(0.001).decay(0.14).sustain(0).gain(1).struct('x x x x'),
        ]),
      ),
    }),

    // 2. Snare — noise burst on beats 2 and 4. Target peak: -18 dBFS.
    defineTrack({
      id: 'snare',
      name: 'Snare',
      type: 'instrument',
      color: '#EA580C',
      gainDb: -3,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.09).sustain(0).gain(0.5).struct('~ x ~ x'),
      ),
    }),

    // 3. Hats — sixteenths with a seeded random dropout. Target peak: -26 dBFS.
    defineTrack({
      id: 'hats',
      name: 'Hats',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -7,
      pattern: strudelPattern(
        withSeed(
          SEED,
          s('white').attack(0.001).decay(0.03).sustain(0).gain(0.35).struct('x*4').degradeBy(0.25),
        ),
      ),
    }),

    // 4. Bass — root-fifth movement. Target peak: -14 dBFS.
    defineTrack({
      id: 'bass',
      name: 'Bass',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -4.7,
      pattern: strudelPattern(note('c2 ~ g2 ~ c2 ~ eb2 ~').s('triangle').lpf(520)),
    }),

    // 5. Electric piano — 3-note chords. Target peak: -16 dBFS.
    // A triad is ~9.5 dB hotter than a single voice, hence the steep trim.
    defineTrack({
      id: 'piano',
      name: 'E-Piano',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -10,
      pattern: strudelPattern(
        note('[c4,eb4,g4] ~ [bb3,d4,f4] ~')
          .s('sawtooth')
          .lpf(1800)
          .room(0.35)
          .attack(0.01)
          .release(0.4),
      ),
    }),

    // 6. Pad — a held triad spanning two bars. Target peak: -24 dBFS.
    defineTrack({
      id: 'pad',
      name: 'Pad',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -8.3,
      pattern: strudelPattern(
        note('[c3,g3,eb4] [bb2,f3,d4]')
          .s('triangle')
          .attack(0.6)
          .release(1.2)
          .room(0.6)
          .gain(0.4)
          .slow(2),
      ),
    }),

    // 7. Lead — sparse motif, gated so it only sounds in the chorus (bars 8-12).
    //
    // Why `.mask()` instead of `arrange([8, s('~'), 4, lead, 4, s('~')])`:
    // `arrange` SILENTLY DROPS THE WHOLE PATTERN if any segment is silent
    // (verified against Strudel 1.3.0 — a single `s('~')` segment makes the
    // entire pattern return zero events). `.mask()` gates by bar reliably.
    // Bars 8-12 => mask "<0 0 1 1>" repeated over 4 bars.
    defineTrack({
      id: 'lead',
      name: 'Lead',
      type: 'instrument',
      color: '#DB2777',
      gainDb: -12.6,
      pattern: strudelPattern(
        note('g4 e4 c5 ~')
          .s('triangle')
          .delay(0.3)
          .delaytime(0.25)
          .mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>'),
      ),
    }),

    // 8. Perc accent — a low tom on section boundaries. Target peak: -22 dBFS.
    defineTrack({
      id: 'perc',
      name: 'Perc',
      type: 'instrument',
      color: '#4B5563',
      gainDb: -6.8,
      pattern: strudelPattern(
        stack(
          note('c2').s('sine').decay(0.3).sustain(0).gain(0.4).struct('x ~ ~ ~'),
          note('g1').s('sine').decay(0.4).sustain(0).gain(0.35).slow(4),
        ),
      ),
    }),
  ],
});
