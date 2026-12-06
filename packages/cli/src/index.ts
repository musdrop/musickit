/**
 * CLI 入口（规格 §13）。
 *
 * 对 Agent 最重要的一条设计规则（§13.6）：
 *   - 带 `--json` 时，stdout 只有结构化 JSON
 *   - 人类可读的进度与日志全部走 stderr
 *   - 失败时非零退出码，并给出稳定的 `error.type`
 *
 * 作品标识使用 `<work-id>/<composition-id>`。只写 composition id 也能解析，
 * 前提是它在整个仓库里唯一。
 */

import { Command } from 'commander';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describeAvailableIds, findRepoRoot, loadAllWorks, selectComposition, workDirOf } from './project.ts';
import type { WorksSnapshot } from './project.ts';
import { CliError, ErrorType, EXIT, emitJson, emitLog, emitText } from './output.ts';
import { checkWorks, describeComposition } from './commands/check.ts';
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

/** 每个子命令都接受这些选项。 */
interface GlobalOptions {
  json?: boolean;
}

const JSON_OPTION: [string, string] = [
  '--json',
  '在 stdout 输出机器可读 JSON（日志走 stderr）',
];

function wantsJson(options: GlobalOptions | undefined): boolean {
  return options?.json === true;
}

/**
 * 统一错误处理包装。
 *
 * 任何失败都会变成 JSON（stdout）或可读信息（stderr），并且总是非零退出。
 */
function action<Args extends unknown[]>(
  handler: (...args: Args) => Promise<void> | void,
): (...args: Args) => Promise<void> {
  return async (...args: Args) => {
    const options = (args.find(
      (a) => a !== null && typeof a === 'object' && !Array.isArray(a),
    ) ?? {}) as GlobalOptions;
    const json = wantsJson(options);

    // Strudel 在导入时会往 stdout 打装饰性横幅，JSON 模式下必须压住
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
          const details = error.details as unknown;
          if (details && !Array.isArray(details)) {
            for (const line of String(details).split('\n')) emitLog(`  ${line}`);
          }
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
        emitLog(`\n✗ 未预期的错误：${err.message}`);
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
    throw new CliError(ErrorType.USAGE_ERROR, `不支持的位深 "${value}"。`, {
      hint: '使用 16、24 或 32。',
    });
  }
  return parsed;
}

function parseBar(value: string | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new CliError(ErrorType.USAGE_ERROR, `${label} 必须是非负整数。`, {
      hint: '小节索引从 0 开始。',
    });
  }
  return parsed;
}

/** 渲染输出的默认路径：`out/<work>/<composition>.wav`。 */
function defaultOutputPath(snapshot: WorksSnapshot, composition: { id: string }, extension: string): string {
  const composition_ = composition as unknown as Parameters<typeof workDirOf>[1];
  const workDir = workDirOf(snapshot, composition_);
  const workId = workDir ? workDir.split(/[\\/]/).pop()! : 'work';
  return join(snapshot.rootDir, 'out', workId, `${composition.id}.${extension}`);
}

/** Commander reducer for repeatable options. */
function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

/** 加载快照的快捷方式，命令里反复用到。 */
async function snapshotOrThrow(): Promise<WorksSnapshot> {
  const snapshot = await loadAllWorks();
  for (const failure of snapshot.failures) {
    emitLog(`  ! 作品 ${failure.workId} 加载失败：${failure.error}`);
  }
  return snapshot;
}

export function buildProgram(): Command {
  const program = new Command();

  program
    .name('musickit')
    .description(
      'MusicKit — 用代码写音乐，让 Coding Agent 也能创作与渲染。\n' +
        '一个 Strudel cycle 等于一个小节。CLI 里的小节索引从 0 开始。\n' +
        '作品标识：<work-id>/<composition-id>，例如 midnight-drive/main',
    )
    .version(VERSION, '-v, --version')
    .showHelpAfterError();

  // ---------------------------------------------------------------- check
  program
    .command('check')
    .description('校验仓库里的全部作品与其模式')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const snapshot = await snapshotOrThrow();
        const report = checkWorks(snapshot);

        if (wantsJson(options)) {
          emitJson(report);
        } else {
          emitText(`仓库：${snapshot.rootDir}`);
          emitText(
            `作品目录：${report.works}   作品：${report.compositions}   ` +
              `轨道：${report.tracks}   事件：${report.events}`,
          );
          for (const error of report.errors) emitLog(`  ✗ [${error.code}] ${error.message}`);
          for (const warning of report.warnings) emitLog(`  ! [${warning.code}] ${warning.message}`);
          emitText(
            report.success ? '\n✓ 仓库有效。' : `\n✗ ${report.errors.length} 个错误。`,
          );
        }

        if (!report.success) process.exitCode = EXIT.FAILURE;
      }),
    );

  // ----------------------------------------------------------------- list
  program
    .command('list')
    .description('列出仓库里的全部作品')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const snapshot = await snapshotOrThrow();
        const items = snapshot.works.map((work) => ({
          workId: work.workId,
          workDir: work.workDir,
          compositions: work.compositions.map((c) => ({
            id: c.id,
            qualifiedId: `${work.workId}/${c.id}`,
            title: c.title,
            bpm: c.bpm,
            bars: c.bars,
            tracks: c.tracks.length,
            sections: c.sections?.length ?? 0,
            seed: c.seed ?? null,
          })),
        }));

        if (wantsJson(options)) {
          emitJson({ success: true, data: { rootDir: snapshot.rootDir, works: items } });
        } else {
          emitText(`作品目录 ${snapshot.rootDir}/works\n`);
          for (const work of snapshot.works) {
            emitText(`${work.workId}/`);
            for (const c of work.compositions) emitText(`  ${describeComposition(snapshot, c)}`);
          }
          if (snapshot.failures.length > 0) {
            emitText('\n加载失败：');
            for (const failure of snapshot.failures) {
              emitLog(`  ✗ ${failure.workId}：${failure.error}`);
            }
          }
        }
      }),
    );

  // -------------------------------------------------------------- inspect
  program
    .command('inspect')
    .description('查看单个作品的结构与事件统计')
    .argument('<composition>', '作品标识，例如 midnight-drive/main')
    .option('--symbolic', '附加符号分析（密度、音域、静音小节）')
    .option(...JSON_OPTION)
    .action(
      action(async (compositionId: string, options: GlobalOptions & { symbolic?: boolean }) => {
        const snapshot = await snapshotOrThrow();
        const report = inspectComposition(snapshot, compositionId);

        // 符号分析不需要渲染音频，成本很低，适合 agent 频繁调用（规格 §14.1）
        let symbolic: ReturnType<typeof analyzeSymbolic> | undefined;
        if (options.symbolic) {
          const composition = selectComposition(snapshot, compositionId);
          const { plan } = compileComposition(composition);
          symbolic = analyzeSymbolic(plan!);
        }

        if (wantsJson(options)) {
          emitJson({ success: true, data: symbolic ? { ...report, symbolic } : report });
          return;
        }

        emitText(`${report.title}  (${report.id})`);
        emitText(`  ${report.bpm} BPM, ${report.timeSignature.join('/')}, ${report.bars} 小节`);
        emitText(`  时长：${report.durationSeconds.toFixed(2)}s   revision：${report.revision}`);
        emitText(`  事件：${report.totalEvents}\n`);

        if (report.sections.length > 0) {
          emitText('段落：');
          for (const s of report.sections) {
            emitText(`  小节 [${s.startBar}, ${s.endBar})  ${s.name}`);
          }
          emitText('');
        }

        // 能力声明：让「为什么不能导出 MIDI / 为什么没有波形」有明确答案
        const caps = report.capabilities;
        const available = [
          caps.eventInspection ? '事件' : null,
          caps.midiExport ? 'MIDI' : null,
          caps.offlineRender ? '离线渲染' : null,
          caps.stemExport ? '分轨' : null,
          caps.waveform ? '波形' : null,
        ].filter(Boolean);
        emitText(`能力：${available.join('、')}`);
        if (caps.samples.length > 0) emitText(`采样：${caps.samples.join('、')}`);
        for (const limitation of caps.limitations) emitLog(`  ! ${limitation}`);
        emitText('');

        emitText('轨道：');
        for (const t of report.tracks) {
          const range = t.pitchRange ? `  音高 ${t.pitchRange[0]}-${t.pitchRange[1]}` : '';
          emitText(`  ${t.id.padEnd(10)} ${String(t.eventCount).padStart(5)} 事件${range}`);
        }

        if (symbolic) {
          emitText(`\n符号分析`);
          emitText(`  事件密度    ${symbolic.eventsPerBar} 事件/小节`);
          const silent = symbolic.silentBars;
          emitText(
            `  静音小节    ${silent.length === 0 ? '无' : `${silent.length} 个：${silent.join(', ')}`}`,
          );
          if (silent.length > 0 && silent.length < symbolic.bars) {
            emitLog(`  ! 这些小节没有声音；如果不是有意的，检查对应轨道的 arrange / mask`);
          }
        }
      }),
    );

  // --------------------------------------------------------------- events
  program
    .command('events')
    .description('查询实际音乐事件（小节区间左闭右开，从 0 开始）')
    .argument('<composition>', '作品标识')
    .option('--track <id>', '只看这条轨')
    .option('--from-bar <n>', '起始小节（含）')
    .option('--to-bar <n>', '结束小节（不含）')
    .option('--limit <n>', '最多返回多少事件', '500')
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
          const snapshot = await snapshotOrThrow();
          const report = queryEvents(snapshot, compositionId, {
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
            `${report.compositionId} 小节 [${report.fromBar}, ${report.toBar}) ` +
              `track=${report.trackId}：${report.total} 个事件` +
              (report.truncated ? `（显示 ${report.returned} 个）` : ''),
          );
          for (const e of report.events) {
            const pitch = e.note ? ` ${e.note}` : '';
            const sample = e.sample ? ` (${e.sample})` : '';
            emitText(
              `  小节 ${String(e.bar).padStart(3)} (+${e.startSeconds.toFixed(3)}s) ` +
                `${e.type}${pitch}${sample}`,
            );
          }
        },
      ),
    );

  // --------------------------------------------------------------- render
  program
    .command('render')
    .description('渲染作品为 WAV')
    .argument('<composition>', '作品标识')
    .option('-o, --output <path>', '输出 WAV 路径')
    .option('--sample-rate <n>', '采样率 Hz', '48000')
    .option('--bit-depth <n>', '16、24 或 32', '24')
    .option('--tail <seconds>', '为效果尾音额外渲染的秒数')
    .option('--stems', '同时把每条轨渲染到 stems/', false)
    .option('--stem <id>', '只渲染指定分轨（可重复）', collect, [] as string[])
    .option('--no-analyze', '不写分析 JSON')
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
          const snapshot = await snapshotOrThrow();
          const composition = selectComposition(snapshot, compositionId);
          const outputPath = resolve(
            options.output ?? defaultOutputPath(snapshot, composition, 'wav'),
          );

          const report = await renderComposition(snapshot, {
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
            else emitLog(`! 分析失败：${result.error}`);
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
            emitText(`已渲染 ${report.compositionId}（revision ${report.revision}）`);
            for (const artifact of report.artifacts) {
              const label = artifact.trackId ? `分轨 ${artifact.trackId}` : '混音';
              emitText(
                `  ${label.padEnd(16)} ${artifact.path}  ` +
                  `${(artifact.bytes / 1024).toFixed(0)} KiB, ` +
                  `${artifact.durationSeconds.toFixed(2)}s, ${artifact.eventsScheduled} 个事件`,
              );
            }
            for (const failure of report.failures) emitLog(`  ✗ ${failure.path}: ${failure.error}`);
            if (analysisPath) emitText(`  分析             ${analysisPath}`);
          }

          if (report.failures.length > 0) process.exitCode = EXIT.FAILURE;
        },
      ),
    );

  // --------------------------------------------------------------- export
  program
    .command('export')
    .description('导出作品为其他格式')
    .argument('<composition>', '作品标识')
    .option('--format <format>', 'midi', 'midi')
    .option('-o, --output <path>', '输出路径')
    .option(...JSON_OPTION)
    .action(
      action(
        async (
          compositionId: string,
          options: GlobalOptions & { format: string; output?: string },
        ) => {
          if (options.format !== 'midi') {
            throw new CliError(ErrorType.USAGE_ERROR, `不支持的导出格式 "${options.format}"。`, {
              hint: '当前支持 --format midi。',
            });
          }

          const snapshot = await snapshotOrThrow();
          const composition = selectComposition(snapshot, compositionId);
          const { plan } = compileComposition(composition);

          const result = exportMidi(plan!);
          const outputPath = resolve(
            options.output ?? defaultOutputPath(snapshot, composition, 'mid'),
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
            emitText(`已导出 MIDI：${outputPath}`);
            emitText(
              `  ${result.noteCount} 个音符，${result.trackCount} 条轨，` +
                `${result.bytes.length} 字节`,
            );
            for (const warning of result.warnings) emitLog(`  ! ${warning}`);
          }
        },
      ),
    );

  // -------------------------------------------------------------- analyze
  program
    .command('analyze')
    .description('分析已渲染的 WAV')
    .argument('<wav>', '已渲染的 WAV 路径')
    .option(...JSON_OPTION)
    .action(
      action(async (wavPath: string, options: GlobalOptions) => {
        const absolute = resolve(wavPath);
        if (!existsSync(absolute)) {
          throw new CliError(ErrorType.USAGE_ERROR, `没有这个文件：${absolute}`, {
            hint: '先用 `npm run render -- <composition>` 渲染。',
          });
        }

        const reportPath = absolute.replace(/\.wav$/i, '.analysis.json');
        const result = await writeAnalysis(absolute, reportPath);

        if (!result.ok) {
          throw new CliError(ErrorType.RENDER_FAILED, `分析失败：${result.error}`);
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
          emitText(`  时长       ${report.durationSeconds}s`);
          emitText(`  峰值       ${report.peakDbfs} dBFS`);
          emitText(`  RMS        ${report.rmsDbfs} dBFS`);
          emitText(`  响度       ${report.integratedLufs ?? 'n/a'}（近似）`);
          emitText(`  削波       ${report.clippingSamples} 个采样`);
          emitText(`  静音占比   ${(report.silenceRatio * 100).toFixed(1)}%`);
          for (const warning of report.warnings) emitLog(`  ! ${warning}`);
          emitText(`\n  报告写入 ${reportPath}`);
        }
      }),
    );

  // ----------------------------------------------------------- instruments
  // 规格 §9.4：Agent 不应靠猜找音色。清单来自实际注册的合成器，不是手写文档。
  program
    .command('instruments')
    .description('列出可用合成器音色与噪声发生器')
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
    .description('列出 shared/samples 与作品私有采样')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const snapshot = await snapshotOrThrow();
        const samples = listSamples(snapshot);

        if (wantsJson(options)) {
          emitJson({
            success: true,
            data: { rootDir: snapshot.rootDir, count: samples.length, samples },
          });
          return;
        }

        if (samples.length === 0) {
          emitText('当前仓库没有本地采样。\n');
          emitText('  这是正常的——框架不捆绑采样，示例里的鼓由合成器生成。');
          emitText('  需要真实音色时，把 wav 放进 shared/samples/ 或 works/<work>/assets/samples/。');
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
    .alias('dev')
    .description('启动本地 Music Studio')
    .option('-p, --port <n>', 'HTTP 端口', '3000')
    .option('--no-open', '不自动打开浏览器')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions & { port: string; open: boolean }) => {
        const snapshot = await snapshotOrThrow();

        if (wantsJson(options)) {
          // JSON 模式不阻塞：报告将要监听的信息后立即返回
          emitJson({
            success: true,
            data: {
              rootDir: snapshot.rootDir,
              works: snapshot.works.length,
              compositions: snapshot.compositions.length,
              port: Number.parseInt(options.port, 10),
              note: 'JSON 模式不阻塞；请直接运行 `npm run dev` 启动服务。',
            },
          });
          return;
        }

        await startStudio(snapshot, {
          port: Number.parseInt(options.port, 10),
          open: options.open !== false,
        });
      }),
    );

  // --------------------------------------------------------------- doctor
  program
    .command('doctor')
    .description('检查运行环境')
    .option(...JSON_OPTION)
    .action(
      action(async (options: GlobalOptions) => {
        const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

        const nodeVersion = process.versions.node;
        const major = Number.parseInt(nodeVersion.split('.')[0]!, 10);
        checks.push({
          name: 'Node.js',
          ok: major >= 22,
          detail: `v${nodeVersion}${major >= 22 ? '' : '（原生 TypeScript 需要 v22+）'}`,
        });

        try {
          const nwaa = await import('node-web-audio-api');
          const ctx = new nwaa.OfflineAudioContext(1, 128, 48000);
          checks.push({
            name: 'Web Audio（node-web-audio-api）',
            ok: typeof ctx.startRendering === 'function',
            detail: `OfflineAudioContext 可用，${ctx.sampleRate} Hz`,
          });
        } catch (error) {
          checks.push({
            name: 'Web Audio（node-web-audio-api）',
            ok: false,
            detail: (error as Error).message,
          });
        }

        try {
          await import('superdough');
          checks.push({ name: 'SuperDough', ok: true, detail: '合成引擎已加载' });
        } catch (error) {
          checks.push({ name: 'SuperDough', ok: false, detail: (error as Error).message });
        }

        try {
          const root = findRepoRoot();
          const found = await loadAllWorks(root);
          checks.push({
            name: '作品',
            ok: true,
            detail: `${found.works.length} 个目录，${found.compositions.length} 首`,
          });
        } catch (error) {
          checks.push({ name: '作品', ok: false, detail: (error as Error).message });
        }

        const ok = checks.every((c) => c.ok);
        if (wantsJson(options)) {
          emitJson({ success: ok, data: { checks } });
        } else {
          emitText('MusicKit 环境\n');
          for (const check of checks) {
            emitText(`  ${check.ok ? '✓' : '✗'} ${check.name.padEnd(34)} ${check.detail}`);
          }
        }
        if (!ok) process.exitCode = EXIT.FAILURE;
      }),
    );

  void describeAvailableIds;

  return program;
}

export async function run(argv: string[] = process.argv): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(argv);
}
