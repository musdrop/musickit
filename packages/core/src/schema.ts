/**
 * Runtime schemas for project configuration (spec §4 — Zod).
 *
 * These validate *user-authored* composition data. Patterns themselves are
 * opaque to core and are validated by the engine adapter.
 */

import { z } from 'zod';

export const timeSignatureSchema = z.object({
  numerator: z.number().int().positive(),
  denominator: z.number().int().positive(),
});

export const hexColorSchema = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'must be a hex color like "#2563EB"');

export const trackSchema = z.object({
  id: z
    .string()
    .min(1, 'track id is required')
    .regex(/^[a-zA-Z0-9._-]+$/, 'track id may only contain letters, numbers, ".", "_" and "-"'),
  name: z.string().min(1, 'track name is required'),
  type: z.enum(['instrument', 'sample']),
  color: hexColorSchema.optional(),
  instrument: z.string().min(1).optional(),
  gainDb: z.number().min(-96).max(24).optional(),
  pan: z.number().min(-1).max(1).optional(),
  pattern: z.unknown(),
  params: z.record(z.unknown()).optional(),
});

export const sectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  startBar: z.number().int().min(0),
  bars: z.number().int().positive(),
  color: hexColorSchema.optional(),
});

export const compositionSchema = z.object({
  id: z
    .string()
    .min(1, 'composition id is required')
    .regex(/^[a-zA-Z0-9._-]+$/, 'composition id may only contain letters, numbers, ".", "_" and "-"'),
  title: z.string().min(1),
  bpm: z.number().positive().max(1000),
  timeSignature: timeSignatureSchema.default({ numerator: 4, denominator: 4 }),
  bars: z.number().int().positive('bars must be a positive integer'),
  seed: z.number().int().optional(),
  description: z.string().optional(),
  tracks: z.array(trackSchema).min(1, 'a composition needs at least one track'),
  sections: z.array(sectionSchema).optional(),
});

export const projectSchema = z.object({
  compositions: z.array(compositionSchema).min(1, 'a project needs at least one composition'),
});

export type CompositionInput = z.input<typeof compositionSchema>;
export type TrackInput = z.input<typeof trackSchema>;
export type SectionInput = z.input<typeof sectionSchema>;
export type ProjectInput = z.input<typeof projectSchema>;
