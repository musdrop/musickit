/**
 * `musickit check` — validate a project (spec §13.2).
 *
 * Reports every problem it can find rather than stopping at the first, because
 * an agent needs the whole list to fix a build in one pass.
 */

import type { Composition, Diagnostic } from '@musickit/core';
import { validateCompositionStructure } from '@musickit/core';
import { compileComposition } from '@musickit/strudel';
import type { LoadedProject } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface CheckReport {
  readonly success: boolean;
  readonly compositions: number;
  readonly errors: readonly Diagnostic[];
  readonly warnings: readonly Diagnostic[];
  readonly tracks: number;
  readonly events: number;
}

/** Validate every composition in the project without rendering audio. */
export function checkProject(loaded: LoadedProject): CheckReport {
  const errors: Diagnostic[] = [];
  const warnings: Diagnostic[] = [];
  let trackCount = 0;
  let eventCount = 0;

  if (!Array.isArray(loaded.project.compositions) || loaded.project.compositions.length === 0) {
    throw new CliError(
      ErrorType.VALIDATION_FAILED,
      'The project contains no compositions.',
      { hint: 'Add at least one composition to defineProject({ compositions: [...] }).' },
    );
  }

  for (const composition of loaded.project.compositions) {
    // Structural issues that did not throw at define time.
    for (const issue of validateCompositionStructure(composition)) {
      errors.push({
        severity: 'error',
        code: 'COMPOSITION_STRUCTURE',
        message: `[${composition.id}] ${issue}`,
      });
    }

    const result = compileComposition(composition);
    for (const diagnostic of result.diagnostics) {
      const tagged = { ...diagnostic, message: `[${composition.id}] ${diagnostic.message}` };
      if (diagnostic.severity === 'error') errors.push(tagged);
      else if (diagnostic.severity === 'warning') warnings.push(tagged);
    }

    trackCount += composition.tracks.length;
    eventCount += result.plan?.events.length ?? 0;
  }

  return {
    success: errors.length === 0,
    compositions: loaded.project.compositions.length,
    errors,
    warnings,
    tracks: trackCount,
    events: eventCount,
  };
}

function describeComposition(composition: Composition): string {
  const sections = composition.sections?.length ?? 0;
  return `${composition.id} — ${composition.title} (${composition.bpm} BPM, ${composition.bars} bars, ${composition.tracks.length} tracks${sections ? `, ${sections} sections` : ''})`;
}

export { describeComposition };
