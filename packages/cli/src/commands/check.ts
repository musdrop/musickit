/**
 * `musickit check` — 校验仓库里全部作品。
 *
 * 一次性报告所有问题，而不是遇到第一个就停：Agent 需要完整清单才能一轮改完。
 */

import type { Composition, Diagnostic } from '@musickit/core';
import { validateCompositionStructure } from '@musickit/core';
import { compileComposition } from '@musickit/strudel';
import type { WorksSnapshot } from '../project.ts';
import { qualifyId, workDirOf } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface CheckReport {
  readonly success: boolean;
  readonly works: number;
  readonly compositions: number;
  readonly errors: readonly Diagnostic[];
  readonly warnings: readonly Diagnostic[];
  readonly tracks: number;
  readonly events: number;
}

/**
 * 校验全部作品，不需要渲染音频。
 *
 * 加载失败的作品（入口语法错误等）也算错误：它们确实不可用，
 * 只是别人的作品仍然能检查。
 */
export function checkWorks(snapshot: WorksSnapshot): CheckReport {
  const errors: Diagnostic[] = [];
  const warnings: Diagnostic[] = [];
  let trackCount = 0;
  let eventCount = 0;

  if (snapshot.compositions.length === 0) {
    throw new CliError(ErrorType.VALIDATION_FAILED, '仓库里没有任何作品。', {
      hint: '在 works/<work-id>/ 下创建 index.ts，导出 defineProject({ compositions: [...] })。',
    });
  }

  // 加载失败的作品优先报出来：它们完全不可用，比结构警告更重要
  for (const failure of snapshot.failures) {
    errors.push({
      severity: 'error',
      code: 'WORK_LOAD_FAILED',
      message: `[${failure.workId}] 加载失败：${failure.error}`,
    });
  }

  for (const composition of snapshot.compositions) {
    const label = labelFor(snapshot, composition);

    for (const issue of validateCompositionStructure(composition)) {
      errors.push({
        severity: 'error',
        code: 'COMPOSITION_STRUCTURE',
        message: `[${label}] ${issue}`,
      });
    }

    const result = compileComposition(composition, { baseDir: workDirOf(snapshot, composition) });
    for (const diagnostic of result.diagnostics) {
      const tagged = { ...diagnostic, message: `[${label}] ${diagnostic.message}` };
      if (diagnostic.severity === 'error') errors.push(tagged);
      else if (diagnostic.severity === 'warning') warnings.push(tagged);
    }

    trackCount += composition.tracks.length;
    eventCount += result.plan?.events.length ?? 0;
  }

  return {
    success: errors.length === 0,
    works: snapshot.works.length,
    compositions: snapshot.compositions.length,
    errors,
    warnings,
    tracks: trackCount,
    events: eventCount,
  };
}

/** `work/composition` 完整标识。 */
function labelFor(snapshot: WorksSnapshot, composition: Composition): string {
  const owner = snapshot.works.find((work) => work.compositions.includes(composition));
  return owner ? qualifyId(owner.workId, composition.id) : composition.id;
}

/** 一行摘要，用于 `list`。 */
function describeComposition(snapshot: WorksSnapshot, composition: Composition): string {
  const sections = composition.sections?.length ?? 0;
  const id = labelFor(snapshot, composition);
  const workDir = workDirOf(snapshot, composition);
  void workDir;
  return (
    `${id} — ${composition.title} ` +
    `(${composition.bpm} BPM, ${composition.bars} bars, ${composition.tracks.length} tracks` +
    `${sections ? `, ${sections} sections` : ''})`
  );
}

export { describeComposition };
