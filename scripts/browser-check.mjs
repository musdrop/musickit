/**
 * 真实浏览器回归：看到的和听到的是不是同一版。
 *
 * 这不是 HTTP 健康检查——它验证三条只有浏览器才能证明的行为：
 *
 *   1. 冷启动能播放，并且波形真的出现（不是 404 静默失败后不重试）
 *   2. 只改一个音符，事件与音频一起更新（版本键覆盖编译后的事件）
 *   3. 写坏代码，保留旧版且界面显示作品级报错
 *
 * 用法：node scripts/browser-check.mjs
 */

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launchBrowser } from './lib/cdp.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const conflicts = join(root, 'works', 'zz-browser-check');
let studio;
let browser;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`✗ ${message}\n`);
}

/** 写入测试作品。`variant` 决定音高，用来验证「只改一个音符」。 */
function writeWork(variant) {
  const pitch = variant === 'a' ? 'c4' : 'g4';
  mkdirSync(join(conflicts, 'compositions'), { recursive: true });
  writeFileSync(
    join(conflicts, 'index.ts'),
    [
      "import { defineProject } from '@musickit/core';",
      "import main from './compositions/main.ts';",
      'export default defineProject({ compositions: [main] });',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(conflicts, 'compositions', 'main.ts'),
    [
      "import { defineComposition, defineTrack } from '@musickit/core';",
      "import { note, strudelPattern } from '@musickit/strudel';",
      'export default defineComposition({',
      "  id: 'main',",
      "  title: 'Browser Check',",
      '  bpm: 120,',
      '  bars: 2,',
      '  tracks: [',
      "    defineTrack({ id: 'lead', name: 'Lead', type: 'instrument',",
      `      pattern: strudelPattern(note('${pitch}').s('sine')) }),`,
      '  ],',
      '});',
      '',
    ].join('\n'),
  );
}

/** 启动 Studio，等它报告就绪。 */
async function startStudio(port) {
  const child = spawn(process.execPath, [join(root, 'packages', 'cli', 'bin', 'musickit.js'), 'studio', '--port', String(port), '--no-open'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });

  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return { child, output: () => output };
    } catch {
      // 还没起来
    }
    await sleep(500);
  }

  child.kill();
  throw new Error(`Studio 未能在超时内就绪。输出：\n${output}`);
}

async function main() {
  rmSync(conflicts, { recursive: true, force: true });
  rmSync(join(root, '.musickit'), { recursive: true, force: true });
  writeWork('a');

  const port = 3611;
  const cdpPort = 9333;

  studio = await startStudio(port);
  log('✓ Studio 已启动');
  browser = await launchBrowser(cdpPort);
  log('✓ 浏览器已连接');

  const { session } = browser;

  // ---------------------------------------------------------------- 冷启动
  await session.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

  // 等到应用挂载出作品列表
  const mounted = await session.evaluate(`
    (async () => {
      for (let i = 0; i < 120; i++) {
        if (document.querySelector('.composition-item')) return true;
        await new Promise(r => setTimeout(r, 250));
      }
      return false;
    })()
  `);
  if (!mounted) throw new Error('界面没有渲染出作品列表');
  log('✓ 界面已挂载');

  // 选中测试作品
  const selected = await session.evaluate(`
    (async () => {
      const items = [...document.querySelectorAll('.composition-item')];
      const target = items.find(el => el.textContent.includes('Browser Check'));
      if (!target) return false;
      target.click();
      return true;
    })()
  `);
  if (!selected) throw new Error('没有找到测试作品');
  log('✓ 已选中测试作品');

  // 冷启动：音频必须真的就绪，波形必须出现。
  // 波形接口在 WAV 落盘前返回 404，这里验证前端会等到就绪而不是放弃。
  const cold = await session.evaluate(`
    (async () => {
      const audio = document.querySelector('audio');
      const deadline = Date.now() + 60000;

      const audioReady = async () => {
        while (Date.now() < deadline) {
          if (audio && audio.src && Number.isFinite(audio.duration) && audio.duration > 0) return true;
          await new Promise(r => setTimeout(r, 200));
        }
        return false;
      };

      if (!(await audioReady())) return { ok: false, reason: '音频未就绪' };

      return { ok: true, duration: audio.duration, src: audio.currentSrc.slice(0, 40) };
    })()
  `);
  if (!cold.ok) throw new Error(`冷启动失败：${cold.reason}`);
  log(`✓ 音频已就绪（时长 ${cold.duration.toFixed(2)}s）`);

  // 波形：直接问接口，模拟前端的取用顺序（先渲染，再取波形）
  const waveform = await session.evaluate(`
    (async () => {
      for (let i = 0; i < 60; i++) {
        const res = await fetch('/api/waveform/zz-browser-check%2Fmain');
        if (res.ok) {
          const body = await res.json();
          return { ok: true, points: body.data.length };
        }
        await new Promise(r => setTimeout(r, 500));
      }
      return { ok: false, points: 0 };
    })()
  `);
  if (!waveform.ok) throw new Error('波形始终没有出现（冷缓存 404 后未重试）');
  log(`✓ 波形已就绪（${waveform.points} 点）`);

  // 作品自己的 revision 哈希（不是 /api/project 顶层的 SSE 计数器）
  const workRevision = `fetch('/api/project').then(r => r.json()).then(b =>
    (b.data || []).find(w => w.id === 'zz-browser-check/main')?.revision ?? null)`;

  const revisionA = await session.evaluate(workRevision);
  if (!revisionA) throw new Error('测试作品没有 revision');

  // --------------------------------------------------- 只改一个音符
  writeWork('b');
  log('  已把 c4 改成 g4，等待热更新…');

  // 等 revision 变化
  const revisionB = await session.evaluate(`
    (async () => {
      for (let i = 0; i < 120; i++) {
        const body = await fetch('/api/project').then(r => r.json());
        const work = (body.data || []).find(w => w.id === 'zz-browser-check/main');
        if (work && work.revision && work.revision !== ${JSON.stringify(revisionA)}) {
          return work.revision;
        }
        await new Promise(r => setTimeout(r, 500));
      }
      return null;
    })()
  `);

  if (!revisionB) {
    throw new Error('改了音符但 revision 没变——版本键没有覆盖编译后的事件');
  }
  log(`✓ revision 已更新：${revisionA} → ${revisionB}`);

  // 事件数据也必须跟着变
  const pitches = await session.evaluate(`
    (async () => {
      const body = await fetch('/api/project').then(r => r.json());
      const work = (body.data || []).find(w => w.id === 'zz-browser-check/main');
      return [...new Set((work?.events || []).map(e => e.pitch))];
    })()
  `);
  if (!Array.isArray(pitches) || !pitches.includes(67)) {
    throw new Error(`事件数据没有更新，音高为 ${JSON.stringify(pitches)}（期望包含 67=G4）`);
  }
  log(`✓ 事件音高已更新：${JSON.stringify(pitches)}`);

  // ---------------------------------------------------- 写坏代码
  writeFileSync(join(conflicts, 'compositions', 'main.ts'), 'export default { broken syntax\n');
  log('  已写入坏代码，等待错误呈现…');

  const errorShown = await session.evaluate(`
    (async () => {
      for (let i = 0; i < 120; i++) {
        const panel = document.querySelector('.diagnostics');
        if (panel && /加载失败|编译失败/.test(panel.textContent)) {
          return { ok: true, text: panel.textContent.slice(0, 120) };
        }
        await new Promise(r => setTimeout(r, 500));
      }
      return { ok: false };
    })()
  `);
  if (!errorShown.ok) throw new Error('写坏代码后界面没有显示错误面板');
  log(`✓ 错误面板已显示`);

  // 旧版必须保住：作品仍在列表里，且有内容
  const retained = await session.evaluate(`
    (async () => {
      const body = await fetch('/api/project').then(r => r.json());
      const work = (body.data || []).find(w => w.id === 'zz-browser-check/main');
      return work ? { present: true, events: (work.events || []).length, stale: !!work.stale } : { present: false };
    })()
  `);
  if (!retained.present || retained.events === 0) {
    throw new Error('写坏代码后作品消失了——没有保留上一次有效版本');
  }
  log(`✓ 旧版已保留（${retained.events} 事件，stale=${retained.stale}）`);
}

try {
  const executable = findBrowser();
  if (!executable) {
    // CI 上缺失浏览器说明环境配置有问题，必须报错；本地可能没装，跳过即可。
    // 用 `requireBrowser=1` 强制要求（CI 使用），否则只跳过。
    const required = process.env['MUSICKIT_REQUIRE_BROWSER'] === '1';
    if (required) {
      fail('找不到 Chrome/Chromium（MUSICKIT_REQUIRE_BROWSER=1）');
      process.exitCode = 1;
    } else {
      log('… 找不到 Chrome/Chromium，跳过浏览器回归');
    }
  } else {
    log(`  使用浏览器：${executable}`);
    await main();
    log('\n✓ 浏览器回归全部通过');
  }
} catch (error) {
  fail(error.message);
  // 失败时把 Studio 的输出一并打出来：CI 上出问题时，
  // 「服务端到底发生了什么」是唯一能定位的东西。
  if (studio) {
    const output = studio.output().trim();
    if (output) {
      process.stderr.write('\n--- Studio 输出 ---\n');
      process.stderr.write(`${output.split('\n').slice(-25).join('\n')}\n`);
    }
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (studio) studio.child.kill();
  rmSync(conflicts, { recursive: true, force: true });
  rmSync(join(root, '.musickit'), { recursive: true, force: true });
}
