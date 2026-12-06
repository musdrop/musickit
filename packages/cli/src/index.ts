/**
 * CLI entry point (spec §13).
 *
 * Design rule that matters most for agents (§13.6):
 *   - with `--json`, stdout carries ONLY structured JSON
 *   - all human/progress output goes to stderr
 *   - failures exit non-zero with a stable `error.type`
 */

import { Command } from 'commander';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { findProjectRoot, loadProject, selectComposition } from './project.ts';
import { CliError, ErrorType, EXIT, emitJson, emitLog, emitText } from './output.ts';
import { checkProject, describeComposition } from './commands/check.ts';
import { inspectComposition, queryEvents } from './commands/inspect.ts';
import { renderComposition, writeAnalysis } from './commands/render.ts';
import { exportMidi } from './commands/midi.ts';
import { listInstruments, listSamples } from './commands/resources.ts';
import { analyzeSymbolic } from '@musickit/analyzer';
import { startStudio } from './commands/studio.ts';
import { compileComposition } from '@musickit/strudel';
import { captureStrayStdout, releaseStrayStdout } from './stdout-guard.ts';
import type { BitDepth } from '@musickit/renderer';

const VERSION = '0.1.0';

/** Every subcommand accepts these. */
interface GlobalOptions {
  json?: boolean;
}

const JSON_OPTION: [string, string] = [
  '--json',
  'emit machine-readable JSON on stdout (all logs go to stderr)',
];

function wantsJson(options: GlobalOptions | undefined): boolean {
  return options?.json === true;
}

/**
 * Wrap a command action with uniform error handling.
 *
 * Every failure becomes either JSON (stdout) or a readable message (stderr),
 * always with a non-zero exit code.
 */
function action<Args extends unknown[]>(
  handler: (...args: Args) => Promise<void> | void,
): (...args: Args) => Promise<void> {
  return async (...args: Args) => {
    // Extract the options bag (commander appends it last for most signatures;
    // for zero-argument commands it is the only argument).
    const options = (args.find(
      (a) => a !== null && typeof a === 'object' && !Array.isArray(a),
    ) ?? {}) as GlobalOptions;
    const json = wantsJson(options);

    // Strudel logs to stdout on import; keep JSON output parseable.
    if (json) captureStrayStdout();

    try {
      await handler(...args);
    } catch (error) {
      if (error instanceof CliError) {
        if (json) {
          emitJson({ success: false, error: error.toJSON() });
        } else {
          emitLog(`\n✗ ${error.message}`);
          if (error.hint) emitLog(`\n  ${error.hint}`);
        }
        process.exitCode = error.exitCode;
        return;
      }

      const err = error as Error;
      if (json) {
        emitJson({
          success: false,
          error: {
            type: ErrorType.INTERNAL_ERROR,
            message: err.message,
            details: err.stack?.split('\n').slice(0, 8).join('\n'),
          },
        });
      } else {
        emitLog(`\n✗ Unexpected error: ${err.message}`);
        if (err.stack) emitLog(err.stack.split('\n').slice(0, 8).join('\n'));
      }
      process.exitCode = EXIT.FAILURE;
    } finally {
      if (json) releaseStrayStdout();
    }
  };
}

function parseBitDepth(value: string): BitDepth {
  const parsed = Number.parseInt(value, 10);
  if (parsed !== 16 && parsed !== 24 && parsed !== 32) {
    throw new CliError(ErrorType.USAGE_ERROR, `Unsupported bit depth "${value}".`, {
      hint: 'Use 16, 24 or 32.',
    });
  }
  return parsed;
}

function parseBar(value: string | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new CliError(ErrorType.USAGE_ERROR, `${label} must be a non-negative integer.`, {
      hint: 'Bar indices are 0-based.',
    });
  }
  return parsed;
}

/** Commander reducer for repeatable options. */
function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

export function buildProgram(): Command {
  const program = new Command();

  program
    .name('musickit')
    .description(
      'MusicKit — compose, preview and render music with coding agents.\n' +
        'One Strudel cycle equals one bar. Bar indices are 0-based in this CLI.',
    )
    .version(VERSION, '-v, --version')
    .showHelpAfterError();

  // ---------------------------------------------------------------- check
  program
    .command('check')
    .description('validate the project, its compositions and their patterns')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const loaded = await loadProject();
        const report = checkProject(loaded);

        if (wantsJson(options)) {
          emitJson(report);
        } else {
          emitText(`Project: ${loaded.rootDir}`);
          emitText(
            `Compositions: ${report.compositions}   Tracks: ${report.tracks}   Events: ${report.events}`,
          );
          for (const error of report.errors) emitLog(`  ✗ [${error.code}] ${error.message}`);
          for (const warning of report.warnings) emitLog(`  ! [${warning.code}] ${warning.message}`);
          emitText(
            report.success ? '\n✓ Project is valid.' : `\n✗ ${report.errors.length} error(s).`,
          );
        }

        if (!report.success) process.exitCode = EXIT.FAILURE;
      }),
    );

  // ----------------------------------------------------------------- list
  program
    .command('list')
    .description('list every composition in the project')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const loaded = await loadProject();
        const items = loaded.project.compositions.map((c) => ({
          id: c.id,
          title: c.title,
          bpm: c.bpm,
          bars: c.bars,
          tracks: c.tracks.length,
          sections: c.sections?.length ?? 0,
          seed: c.seed ?? null,
        }));

        if (wantsJson(options)) {
          emitJson({ success: true, data: { rootDir: loaded.rootDir, compositions: items } });
        } else {
          emitText(`Compositions in ${loaded.rootDir}:\n`);
          for (const c of loaded.project.compositions) emitText(`  ${describeComposition(c)}`);
        }
      }),
    );

  // -------------------------------------------------------------- inspect
  program
    .command('inspect')
    .description('show the structure and event statistics of one composition')
    .argument('<composition>', 'composition id')
    .option('--symbolic', 'include symbolic analysis (density, pitch range, silent bars)')
    .option(...JSON_OPTION)
    .action(
      action(async (compositionId: string, options: GlobalOptions & { symbolic?: boolean }) => {
        const loaded = await loadProject();
        const report = inspectComposition(loaded, compositionId);

        // 符号分析不需要渲染音频，成本很低，适合 agent 频繁调用（规格 §14.1）
        let symbolic: ReturnType<typeof analyzeSymbolic> | undefined;
        if (options.symbolic) {
          const composition = selectComposition(loaded.project, compositionId);
          const { plan } = compileComposition(composition);
          symbolic = analyzeSymbolic(plan!);
        }

        if (wantsJson(options)) {
          emitJson({ success: true, data: symbolic ? { ...report, symbolic } : report });
          return;
        }

        emitText(`${report.title}  (${report.id})`);
        emitText(`  ${report.bpm} BPM, ${report.timeSignature.join('/')}, ${report.bars} bars`);
        emitText(`  Duration: ${report.durationSeconds.toFixed(2)}s   Revision: ${report.revision}`);
        emitText(`  Events: ${report.totalEvents}\n`);

        if (report.sections.length > 0) {
          emitText('Sections:');
          for (const s of report.sections) {
            emitText(`  bars [${s.startBar}, ${s.endBar})  ${s.name}`);
          }
          emitText('');
        }

        emitText('Tracks:');
        for (const t of report.tracks) {
          const range = t.pitchRange ? `  pitch ${t.pitchRange[0]}-${t.pitchRange[1]}` : '';
          emitText(`  ${t.id.padEnd(10)} ${String(t.eventCount).padStart(5)} events${range}`);
        }

        if (symbolic) {
          emitText(`\n符号分析`);
          emitText(`  事件密度    ${symbolic.eventsPerBar} 事件/小节`);
          const silent = symbolic.silentBars;
          emitText(
            `  静音小节    ${silent.length === 0 ? '无' : `${silent.length} 个：${silent.join(', ')}`}`,
          );
          if (silent.length > 0 && silent.length < symbolic.bars) {
            emitLog(`  ! 这些小节没有声音，如果不是有意的，检查对应轨道的 arrange / mask`);
          }
        }
      }),
    );

  // --------------------------------------------------------------- events
  program
    .command('events')
    .description('query musical events (bar ranges are 0-based, half-open)')
    .argument('<composition>', 'composition id')
    .option('--track <id>', 'only this track')
    .option('--from-bar <n>', 'start bar (inclusive, 0-based)')
    .option('--to-bar <n>', 'end bar (exclusive, 0-based)')
    .option('--limit <n>', 'maximum events to return', '500')
    .option(...JSON_OPTION)
    .action(
      action(
        async (
          compositionId: string,
          options: GlobalOptions & {
            track?: string;
            fromBar?: string;
            toBar?: string;
            limit?: string;
          },
        ) => {
          const loaded = await loadProject();
          const report = queryEvents(loaded, compositionId, {
            ...(options.track ? { trackId: options.track } : {}),
            ...(options.fromBar ? { fromBar: parseBar(options.fromBar, '--from-bar')! } : {}),
            ...(options.toBar ? { toBar: parseBar(options.toBar, '--to-bar')! } : {}),
            limit: options.limit ? Number.parseInt(options.limit, 10) : 500,
          });

          if (wantsJson(options)) {
            emitJson({ success: true, data: report });
            return;
          }

          emitText(
            `${report.compositionId} bars [${report.fromBar}, ${report.toBar}) ` +
              `track=${report.trackId}: ${report.total} event(s)` +
              (report.truncated ? ` (showing ${report.returned})` : ''),
          );
          for (const e of report.events) {
            const pitch = e.note ? ` ${e.note}` : '';
            const sample = e.sample ? ` (${e.sample})` : '';
            emitText(
              `  bar ${String(e.bar).padStart(3)} (+${e.startSeconds.toFixed(3)}s) ` +
                `${e.type}${pitch}${sample}`,
            );
          }
        },
      ),
    );

  // --------------------------------------------------------------- render
  program
    .command('render')
    .description('render a composition to WAV')
    .argument('<composition>', 'composition id')
    .option('-o, --output <path>', 'output WAV path')
    .option('--sample-rate <n>', 'sample rate in Hz', '48000')
    .option('--bit-depth <n>', '16, 24 or 32', '24')
    .option('--tail <seconds>', 'extra seconds rendered for effect tails')
    .option('--stems', 'also render one WAV per track into stems/', false)
    .option('--stem <id>', 'render only these stems (repeatable)', collect, [] as string[])
    .option('--no-analyze', 'skip writing the analysis JSON')
    .option(...JSON_OPTION)
    .action(
      action(
        async (
          compositionId: string,
          options: GlobalOptions & {
            output?: string;
            sampleRate: string;
            bitDepth: string;
            tail?: string;
            stems: boolean;
            stem: string[];
            analyze: boolean;
          },
        ) => {
          const loaded = await loadProject();
          const outputPath = resolve(
            options.output ?? join(loaded.rootDir, 'out', `${compositionId}.wav`),
          );

          const report = await renderComposition(loaded, {
            compositionId,
            outputPath,
            sampleRate: Number.parseInt(options.sampleRate, 10),
            bitDepth: parseBitDepth(options.bitDepth),
            ...(options.tail ? { tailSeconds: Number.parseFloat(options.tail) } : {}),
            stems: options.stems || options.stem.length > 0,
            ...(options.stem.length > 0 ? { stemTrackIds: options.stem } : {}),
          });

          let analysisPath: string | undefined;
          let analysis: unknown;
          if (options.analyze) {
            analysisPath = outputPath.replace(/\.wav$/i, '.analysis.json');
            const result = await writeAnalysis(outputPath, analysisPath);
            if (result.ok) analysis = result.report;
            else emitLog(`! analysis failed: ${result.error}`);
          }

          if (wantsJson(options)) {
            emitJson({
              success: report.failures.length === 0,
              data: { ...report, analysisPath, analysis },
              ...(report.failures.length > 0
                ? { warnings: report.failures.map((f) => `${f.path}: ${f.error}`) }
                : {}),
            });
          } else {
            emitText(`Rendered ${report.compositionId} (revision ${report.revision})`);
            for (const artifact of report.artifacts) {
              const label = artifact.trackId ? `stem ${artifact.trackId}` : 'mix';
              emitText(
                `  ${label.padEnd(16)} ${artifact.path}  ` +
                  `${(artifact.bytes / 1024).toFixed(0)} KiB, ` +
                  `${artifact.durationSeconds.toFixed(2)}s, ${artifact.eventsScheduled} events`,
              );
            }
            for (const failure of report.failures) emitLog(`  ✗ ${failure.path}: ${failure.error}`);
            if (analysisPath) emitText(`  analysis         ${analysisPath}`);
          }

          if (report.failures.length > 0) process.exitCode = EXIT.FAILURE;
        },
      ),
    );

  // --------------------------------------------------------------- export
  program
    .command('export')
    .description('export a composition to another format')
    .argument('<composition>', 'composition id')
    .option('--format <format>', 'midi', 'midi')
    .option('-o, --output <path>', 'output path')
    .option(...JSON_OPTION)
    .action(
      action(
        async (
          compositionId: string,
          options: GlobalOptions & { format: string; output?: string },
        ) => {
          if (options.format !== 'midi') {
            throw new CliError(
              ErrorType.USAGE_ERROR,
              `Unsupported export format "${options.format}".`,
              { hint: 'The first version supports --format midi.' },
            );
          }

          const loaded = await loadProject();
          const composition = selectComposition(loaded.project, compositionId);
          const { plan } = compileComposition(composition);

          const result = exportMidi(plan!);
          const outputPath = resolve(
            options.output ?? join(loaded.rootDir, 'out', `${compositionId}.mid`),
          );
          mkdirSync(dirname(outputPath), { recursive: true });
          writeFileSync(outputPath, result.bytes);

          if (wantsJson(options)) {
            emitJson({
              success: true,
              data: {
                compositionId,
                format: 'midi',
                path: outputPath,
                bytes: result.bytes.length,
                tracks: result.trackCount,
                notes: result.noteCount,
                skipped: result.skipped,
              },
              ...(result.warnings.length > 0 ? { warnings: result.warnings } : {}),
            });
          } else {
            emitText(`Exported MIDI: ${outputPath}`);
            emitText(
              `  ${result.noteCount} note(s) across ${result.trackCount} track(s), ` +
                `${result.bytes.length} bytes`,
            );
            for (const warning of result.warnings) emitLog(`  ! ${warning}`);
          }
        },
      ),
    );

  // -------------------------------------------------------------- analyze
  program
    .command('analyze')
    .description('analyze a rendered WAV file')
    .argument('<wav>', 'path to a rendered WAV')
    .option(...JSON_OPTION)
    .action(
      action(async (wavPath: string, options: GlobalOptions) => {
        const absolute = resolve(wavPath);
        if (!existsSync(absolute)) {
          throw new CliError(ErrorType.USAGE_ERROR, `No such file: ${absolute}`, {
            hint: 'Render first with `musickit render <composition>`.',
          });
        }

        const reportPath = absolute.replace(/\.wav$/i, '.analysis.json');
        const result = await writeAnalysis(absolute, reportPath);

        if (!result.ok) {
          throw new CliError(ErrorType.RENDER_FAILED, `Analysis failed: ${result.error}`);
        }

        if (wantsJson(options)) {
          emitJson({ success: true, data: result.report });
        } else {
          const report = result.report as {
            durationSeconds: number;
            peakDbfs: number;
            rmsDbfs: number;
            integratedLufs: number | null;
            clippingSamples: number;
            silenceRatio: number;
            warnings: string[];
          };
          emitText(`${absolute}`);
          emitText(`  Duration   ${report.durationSeconds}s`);
          emitText(`  Peak       ${report.peakDbfs} dBFS`);
          emitText(`  RMS        ${report.rmsDbfs} dBFS`);
          emitText(`  Loudness   ${report.integratedLufs ?? 'n/a'} (approximate)`);
          emitText(`  Clipping   ${report.clippingSamples} sample(s)`);
          emitText(`  Silence    ${(report.silenceRatio * 100).toFixed(1)}%`);
          for (const warning of report.warnings) emitLog(`  ! ${warning}`);
          emitText(`\n  Report written to ${reportPath}`);
        }
      }),
    );

  // ----------------------------------------------------------- instruments
  // 规格 §9.4：Agent 不应靠猜找音色。清单来自实际注册的合成器，不是手写文档。
  program
    .command('instruments')
    .description('list available synth voices and noise generators')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const instruments = listInstruments();

        if (wantsJson(options)) {
          emitJson({ success: true, data: { instruments } });
          return;
        }

        emitText('可用合成器音色\n');
        emitText('  ID          类型    音高   说明');
        emitText('  ' + '-'.repeat(74));
        for (const instrument of instruments) {
          emitText(
            `  ${instrument.id.padEnd(11)} ${instrument.kind.padEnd(6)} ` +
              `${(instrument.pitched ? '需要' : '不需要').padEnd(5)} ${instrument.description}`,
          );
        }
        emitText('\n  用法：note("c4").s("triangle")  或  s("white").decay(0.09)');
      }),
    );

  // --------------------------------------------------------------- samples
  program
    .command('samples')
    .description('list local sample files under public/samples')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const loaded = await loadProject();
        const samples = listSamples(loaded);

        if (wantsJson(options)) {
          emitJson({
            success: true,
            data: { rootDir: loaded.rootDir, count: samples.length, samples },
          });
          return;
        }

        if (samples.length === 0) {
          emitText('当前项目没有本地采样。\n');
          emitText('  这是正常的——项目不捆绑采样，示例里的鼓由合成器生成。');
          emitText('  需要真实音色时，把 wav 文件放进 public/samples/ 并注册。');
          return;
        }

        emitText(`本地采样（${samples.length} 个）\n`);
        for (const sample of samples) {
          const flag = sample.supported ? '' : '  [格式可能不支持]';
          emitText(`  ${sample.path.padEnd(46)} ${(sample.bytes / 1024).toFixed(0)} KiB${flag}`);
        }
      }),
    );

  // --------------------------------------------------------------- studio
  program
    .command('studio')
    .description('start the local Music Studio (web UI)')
    .option('-p, --port <n>', 'HTTP port', '3000')
    .option('--no-open', 'do not open a browser automatically')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions & { port: string; open: boolean }) => {
        const loaded = await loadProject();

        if (wantsJson(options)) {
          // JSON 模式下不进入阻塞等待：报告将要监听的信息后立即返回，
          // 让 agent 能拿到 URL 再自行决定。
          emitJson({
            success: true,
            data: {
              rootDir: loaded.rootDir,
              compositions: loaded.project.compositions.length,
              port: Number.parseInt(options.port, 10),
              note: 'JSON 模式不阻塞；请直接运行 `musickit studio` 启动服务。',
            },
          });
          return;
        }

        await startStudio(loaded, {
          port: Number.parseInt(options.port, 10),
          open: options.open !== false,
        });
      }),
    );

  // --------------------------------------------------------------- doctor
  program
    .command('doctor')
    .description('check the runtime environment')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

        const nodeVersion = process.versions.node;
        const major = Number.parseInt(nodeVersion.split('.')[0]!, 10);
        checks.push({
          name: 'Node.js',
          ok: major >= 22,
          detail: `v${nodeVersion}${major >= 22 ? '' : ' (v22+ required for native TypeScript)'}`,
        });

        try {
          const nwaa = await import('node-web-audio-api');
          const ctx = new nwaa.OfflineAudioContext(1, 128, 48000);
          checks.push({
            name: 'Web Audio (node-web-audio-api)',
            ok: typeof ctx.startRendering === 'function',
            detail: `OfflineAudioContext available at ${ctx.sampleRate} Hz`,
          });
        } catch (error) {
          checks.push({
            name: 'Web Audio (node-web-audio-api)',
            ok: false,
            detail: (error as Error).message,
          });
        }

        try {
          await import('superdough');
          checks.push({ name: 'SuperDough', ok: true, detail: 'synthesis engine loaded' });
        } catch (error) {
          checks.push({ name: 'SuperDough', ok: false, detail: (error as Error).message });
        }

        try {
          const root = findProjectRoot();
          checks.push({ name: 'Project', ok: true, detail: root });
        } catch {
          checks.push({
            name: 'Project',
            ok: false,
            detail: 'no MusicKit project found in this directory',
          });
        }

        const ok = checks.every((c) => c.ok);
        if (wantsJson(options)) {
          emitJson({ success: ok, data: { checks } });
        } else {
          emitText('MusicKit environment\n');
          for (const check of checks) {
            emitText(`  ${check.ok ? '✓' : '✗'} ${check.name.padEnd(32)} ${check.detail}`);
          }
        }
        if (!ok) process.exitCode = EXIT.FAILURE;
      }),
    );

  return program;
}

export async function run(argv: string[] = process.argv): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(argv);
}
