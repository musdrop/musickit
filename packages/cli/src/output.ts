/**
 * Machine-readable CLI output (spec §13.6).
 *
 * Contract:
 *   - `--json` mode: stdout carries ONLY the structured result. All human logs
 *     go to stderr.
 *   - failures exit non-zero with a stable `error.type`.
 *
 * Coding agents parse this, so the shape must not drift casually.
 */

export type ExitCode = 0 | 1 | 2;

export const EXIT = {
  OK: 0,
  FAILURE: 1,
  USAGE: 2,
} as const;

/** Stable, agent-matchable error taxonomy. */
export const ErrorType = {
  /** No music project found at the working directory. */
  PROJECT_NOT_FOUND: 'PROJECT_NOT_FOUND',
  /** The project's entry module threw while loading. */
  PROJECT_LOAD_FAILED: 'PROJECT_LOAD_FAILED',
  /** Composition/asset validation failed. */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  /** The requested composition id does not exist. */
  COMPOSITION_NOT_FOUND: 'COMPOSITION_NOT_FOUND',
  /** The requested track id does not exist. */
  TRACK_NOT_FOUND: 'TRACK_NOT_FOUND',
  /** Rendering produced an unusable result. */
  RENDER_FAILED: 'RENDER_FAILED',
  /** Bad CLI arguments. */
  USAGE_ERROR: 'USAGE_ERROR',
  /** Unexpected internal failure. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorTypeValue = (typeof ErrorType)[keyof typeof ErrorType];

export interface CommandError {
  readonly type: ErrorTypeValue;
  readonly message: string;
  readonly hint?: string;
  /** Optional structured details, e.g. validation issues. */
  readonly details?: unknown;
}

export interface CommandSuccess<T> {
  readonly success: true;
  readonly data: T;
  readonly warnings?: readonly string[];
}

export interface CommandFailure {
  readonly success: false;
  readonly error: CommandError;
}

export type CommandResult<T> = CommandSuccess<T> | CommandFailure;

/** A CLI-level error carrying a stable type and exit code. */
export class CliError extends Error {
  readonly type: ErrorTypeValue;
  readonly exitCode: ExitCode;
  readonly hint?: string;
  readonly details?: unknown;

  constructor(
    type: ErrorTypeValue,
    message: string,
    options: { hint?: string; details?: unknown; exitCode?: ExitCode } = {},
  ) {
    super(message);
    this.name = 'CliError';
    this.type = type;
    this.exitCode = options.exitCode ?? EXIT.FAILURE;
    this.hint = options.hint;
    this.details = options.details;
  }

  toJSON(): CommandError {
    return {
      type: this.type,
      message: this.message,
      ...(this.hint ? { hint: this.hint } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

/** JSON output: the only thing allowed on stdout in --json mode. */
export function emitJson(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

/** Human output. Always stderr-safe when JSON mode is active. */
export function emitText(text: string): void {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

export function emitLog(text: string): void {
  process.stderr.write(`${text}\n`);
}
