/**
 * Project discovery and loading.
 *
 * A MusicKit project exposes one entry module that default-exports a Project.
 * We locate it, import it, and normalize the result. Importing user code runs
 * arbitrary TypeScript — this is the documented trust boundary (spec §19.1).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Composition, Project } from '@musickit/core';
import { CliError, ErrorType } from './output.ts';

export interface LoadedProject {
  readonly rootDir: string;
  readonly entryPath: string;
  readonly project: Project;
}

/** Candidate entry points, in resolution order. */
const ENTRY_CANDIDATES = [
  'src/index.ts',
  'src/index.mts',
  'src/index.js',
  'src/index.mjs',
  'music.config.ts',
  'music.config.js',
];

/** Walk upward looking for a MusicKit project root. */
export function findProjectRoot(startDir: string = process.cwd()): string {
  let dir = resolve(startDir);
  const { root } = { root: resolve('/') };

  while (true) {
    if (existsSync(join(dir, 'music.config.ts')) || existsSync(join(dir, 'musickit.config.ts'))) {
      return dir;
    }
    // A package.json with a musickit dependency also counts.
    const pkgPath = join(dir, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
          musickit?: unknown;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        if (
          pkg.musickit !== undefined ||
          pkg.dependencies?.['@musickit/core'] ||
          pkg.devDependencies?.['@musickit/core']
        ) {
          return dir;
        }
      } catch {
        // Ignore malformed package.json here; `check` reports it later.
      }
    }
    const parent = dirname(dir);
    if (parent === dir || parent === root) break;
    dir = parent;
  }

  throw new CliError(
    ErrorType.PROJECT_NOT_FOUND,
    `No MusicKit project found in "${startDir}" or any parent directory.`,
    {
      hint:
        'Run this command inside a project created with `npx create-musickit@latest`, ' +
        'or create a music.config.ts at the project root.',
    },
  );
}

function resolveEntryPath(rootDir: string): string {
  for (const candidate of ENTRY_CANDIDATES) {
    const full = join(rootDir, candidate);
    if (existsSync(full)) return full;
  }
  throw new CliError(
    ErrorType.PROJECT_NOT_FOUND,
    `No project entry found in "${rootDir}".`,
    {
      hint: `Expected one of: ${ENTRY_CANDIDATES.join(', ')}`,
    },
  );
}

type ProjectModule = {
  default?: unknown;
  project?: unknown;
  compositions?: unknown;
};

function coerceProject(value: unknown): Project {
  if (!value || typeof value !== 'object') {
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      'The project entry did not export a project object.',
      { hint: 'Use `export default defineProject({ compositions: [...] })`.' },
    );
  }

  const record = value as Record<string, unknown>;

  if (Array.isArray(record['compositions'])) {
    return record as unknown as Project;
  }
  // Allow a bare Composition as the default export.
  if (typeof record['id'] === 'string' && Array.isArray(record['tracks'])) {
    return { compositions: [record as unknown as Composition] };
  }

  throw new CliError(
    ErrorType.PROJECT_LOAD_FAILED,
    'The project entry exported an object without a `compositions` array.',
    { hint: 'Use `export default defineProject({ compositions: [...] })`.' },
  );
}

/**
 * Load the project entry module.
 *
 * TypeScript entries are loaded through tsx/vite in the dev server; the CLI
 * expects the entry to be importable directly (compiled, or run under a
 * TS-aware loader). See docs for how the scaffold wires this.
 */
export async function loadProject(startDir?: string): Promise<LoadedProject> {
  const rootDir = findProjectRoot(startDir);
  const entryPath = resolveEntryPath(rootDir);

  let module: ProjectModule;
  try {
    module = (await import(pathToFileURL(entryPath).href)) as ProjectModule;
  } catch (error) {
    const err = error as Error & { stack?: string };
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `Failed to import the project entry "${entryPath}": ${err.message}`,
      {
        hint:
          'Fix the error in the entry module. Music source is executable code, so a ' +
          'syntax or runtime error prevents the whole project from loading.',
        details: err.stack?.split('\n').slice(0, 6).join('\n'),
      },
    );
  }

  const raw = module.default ?? module.project ?? (module.compositions ? module : undefined);
  return { rootDir, entryPath, project: coerceProject(raw) };
}

/** Pick one composition by id, with a helpful error listing alternatives. */
export function selectComposition(project: Project, id: string): Composition {
  const found = project.compositions.find((c) => c.id === id);
  if (!found) {
    throw new CliError(ErrorType.COMPOSITION_NOT_FOUND, `No composition with id "${id}".`, {
      hint: `Available compositions: ${project.compositions.map((c) => c.id).join(', ') || '(none)'}`,
      details: { available: project.compositions.map((c) => c.id) },
    });
  }
  return found;
}

export function isAbsolutePath(value: string): boolean {
  return isAbsolute(value);
}
