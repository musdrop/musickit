/**
 * Composition authoring helpers (spec §7.3 / §7.4).
 *
 * These are thin identity/validation wrappers. They do not transform music;
 * they give agents a discoverable, strongly typed entry point and produce
 * diagnostics early rather than at render time.
 */

import type { Composition, Project, Section, Track } from './types.ts';
import {
  compositionSchema,
  projectSchema,
  sectionSchema,
  trackSchema,
  type CompositionInput,
  type ProjectInput,
  type SectionInput,
  type TrackInput,
} from './schema.ts';

export class CompositionValidationError extends Error {
  readonly issues: readonly string[];

  constructor(kind: string, issues: readonly string[]) {
    super(`Invalid ${kind}:\n  - ${issues.join('\n  - ')}`);
    this.name = 'CompositionValidationError';
    this.issues = issues;
  }
}

function formatIssues(error: { issues: readonly { path: (string | number)[]; message: string }[] }) {
  return error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
}

/** Define a musical section. Metadata + visualization only. */
export function defineSection(input: SectionInput): Section {
  const result = sectionSchema.safeParse(input);
  if (!result.success) throw new CompositionValidationError('section', formatIssues(result.error));
  return result.data as Section;
}

/** Define a track. */
export function defineTrack(input: TrackInput): Track {
  const result = trackSchema.safeParse(input);
  if (!result.success) throw new CompositionValidationError('track', formatIssues(result.error));
  return result.data as Track;
}

/**
 * Define a composition.
 *
 * Structural validation only: pattern executability is verified by the engine
 * adapter, since it requires actually running the pattern.
 */
export function defineComposition(input: CompositionInput): Composition {
  const result = compositionSchema.safeParse(input);
  if (!result.success) throw new CompositionValidationError('composition', formatIssues(result.error));

  const composition = result.data as Composition;
  const issues = validateCompositionStructure(composition);
  if (issues.length > 0) throw new CompositionValidationError('composition', issues);
  return composition;
}

export function defineProject(input: ProjectInput): Project {
  const result = projectSchema.safeParse(input);
  if (!result.success) throw new CompositionValidationError('project', formatIssues(result.error));

  const project = result.data as Project;
  const issues: string[] = [];
  const seen = new Set<string>();
  for (const c of project.compositions) {
    if (seen.has(c.id)) issues.push(`duplicate composition id "${c.id}"`);
    seen.add(c.id);
    issues.push(...validateCompositionStructure(c));
  }
  if (issues.length > 0) throw new CompositionValidationError('project', issues);
  return project;
}

/**
 * Structural checks that Zod cannot express across fields.
 *
 * Exported so the CLI's `check` command can report all problems at once
 * instead of throwing on the first one.
 */
export function validateCompositionStructure(composition: Composition): string[] {
  const issues: string[] = [];

  if (composition.bars <= 0) issues.push('bars must be positive');

  const trackIds = new Set<string>();
  for (const track of composition.tracks) {
    if (trackIds.has(track.id)) issues.push(`duplicate track id "${track.id}"`);
    trackIds.add(track.id);
  }

  if (!composition.sections) return issues;

  const sectionIds = new Set<string>();
  for (const section of composition.sections) {
    if (sectionIds.has(section.id)) issues.push(`duplicate section id "${section.id}"`);
    sectionIds.add(section.id);

    if (section.startBar + section.bars > composition.bars) {
      issues.push(
        `section "${section.id}" ends at bar ${section.startBar + section.bars} ` +
          `but the composition is only ${composition.bars} bars long`,
      );
    }
    if (section.startBar < 0) {
      issues.push(`section "${section.id}" starts before bar 0`);
    }
  }

  // Overlapping sections are almost always a mistake, but not fatal.
  const ordered = [...composition.sections].sort((a, b) => a.startBar - b.startBar);
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]!;
    const curr = ordered[i]!;
    const prevEnd = prev.startBar + prev.bars;
    if (curr.startBar < prevEnd) {
      issues.push(
        `section "${curr.id}" starts at bar ${curr.startBar}, ` +
          `overlapping "${prev.id}" which ends at bar ${prevEnd}`,
      );
    }
  }

  return issues;
}
