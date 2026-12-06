/**
 * 文档一致性检查。
 *
 * 为什么需要：文档腐烂是静默的。链接指向已删除的文件、正文写着旧数字、
 * 提到的命令不存在——这些都不会让 CI 变红，但会误导使用者（尤其是 agent）。
 *
 * 检查项：
 *   1. 所有相对链接指向真实存在的文件
 *   2. 文档里提到的 musickit 子命令真实存在于 CLI
 *   3. 没有已知的过期表述（占位 URL、旧的测试数量等）
 *   4. docs/README.md 的索引覆盖 docs/ 下全部文档
 *
 * 用法：node scripts/check-docs.mjs
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

let failed = 0;

function fail(message) {
  failed++;
  process.stderr.write(`  ✗ ${message}\n`);
}

function pass(message) {
  process.stdout.write(`  ✓ ${message}\n`);
}

function log(message) {
  process.stdout.write(`${message}\n`);
}

/** 递归收集 markdown，跳过产物与打包副本。 */
function collectMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', '.release', 'out', '.musickit'].includes(entry.name)) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // 打包时从 templates/ 复制进 create-musickit，不是源文件
      if (full.endsWith(join('packages', 'create-musickit', 'templates'))) continue;
      collectMarkdown(full, out);
    } else if (entry.name.endsWith('.md')) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------- 1. 链接
function checkLinks(files) {
  log('相对链接');
  let checked = 0;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const dir = dirname(file);
    for (const match of content.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      // 跳过外链、锚点、邮箱
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const pathPart = target.split('#')[0];
      if (!pathPart) continue;
      checked++;
      const resolved = resolve(dir, pathPart);
      if (!existsSync(resolved)) {
        fail(`${relative(root, file)} -> ${target}`);
      }
    }
  }
  if (failed === 0) pass(`${checked} 个相对链接全部有效`);
}

// ------------------------------------------------------------ 2. 命令
function checkCommands(files) {
  log('\n文档提到的命令');

  let helpOutput = '';
  try {
    helpOutput = execFileSync(process.execPath, [join(root, 'packages/cli/bin/musickit.js'), '--help'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 60_000,
    });
  } catch (error) {
    // CLI 依赖已构建的 dist（以及 superdough 的原生模块）。
    // 在干净 clone 或删过 dist 的环境里跑不起来，这不该算文档错误——
    // 跳过而不是失败，避免文档检查与构建产物产生假耦合。
    log('  … CLI 无法执行，跳过命令校验（通常因为尚未构建）');
    return;
  }

  // 从 Usage 区提取子命令名
  const before = failed;
  const actual = new Set(
    [...helpOutput.matchAll(/^\s{2}([a-z][a-z-]*)\b/gm)].map((m) => m[1]),
  );
  actual.add('help');

  let referenced = 0;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');

    // 只检查 `musickit <cmd>` 形式的引用。
    // 必须排除 `create-musickit my-song`——那里 "musickit" 是包名的一部分，
    // "my-song" 是项目名参数，不是子命令。负向后行断言处理这个差别。
    for (const match of content.matchAll(/(?<!create-)musickit ([a-z][a-z-]*)/g)) {
      const cmd = match[1];
      // 脚手架的项目名占位符（my-music / my-song 等）不是命令
      if (/^my-/.test(cmd)) continue;
      referenced++;
      if (!actual.has(cmd)) {
        fail(`${relative(root, file)} 提到不存在的命令 "musickit ${cmd}"`);
      }
    }
  }
  if (failed === before) pass(`${referenced} 处命令引用全部真实存在`);
}

// -------------------------------------------------------- 3. 过期表述
function checkStale(files) {
  log('\n过期表述');

  /** 占位符或已废弃的内容。新增条目要写清为什么过期。 */
  const STALE_PATTERNS = [
    [/musickit-dev/i, '占位仓库地址（实际为 musdrop）'],
    [/\b99 个测试\b/, '旧测试数量（当前 120）'],
    [/\b99 tests\b/, '旧测试数量（当前 120）'],
    [/TODO:/i, '未完成的 TODO 不应留在发布文档里'],
  ];

  const before = failed;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const [pattern, reason] of STALE_PATTERNS) {
      const match = content.match(pattern);
      if (match) {
        fail(`${relative(root, file)}: 含过期内容 "${match[0]}" — ${reason}`);
      }
    }
  }
  if (failed === before) pass('未发现过期表述');
}

// ------------------------------------------------------ 3b. 文档语气
function checkTone(files) {
  log('\n文档语气');

  // 仓库文档描述系统状态，不记录对话过程。
  // 这类措辞通常意味着把与用户的交互记录直接搬进了文档。
  const CONVERSATIONAL = [
    [/你(可以|需要|应该|选择|可能|会看到|真正想问)/, '第二人称指示，改为陈述句'],
    [/我们(之前|曾经|这次|已经|现在)/, '第一人称叙述过程，改为描述系统状态'],
    [/建议你|推荐你|让我|接下来我会/, '对话式措辞'],
    [/本次|这次(改|做|加)了/, '记录单次操作，改为描述最终状态'],
    [/(已经|此前|之前)全部改为/, '记录变更过程，删除或改为当前事实'],
  ];

  const before = failed;
  for (const file of files) {
    // 面向用户项目的模板与 skill 文档允许使用第二人称
    const rel = relative(root, file).replaceAll('\\', '/');
    if (rel.startsWith('templates/') || rel.startsWith('skills/')) continue;

    const content = readFileSync(file, 'utf8');
    for (const [pattern, reason] of CONVERSATIONAL) {
      const match = content.match(pattern);
      if (match) {
        fail(`${rel}: "${match[0]}" — ${reason}`);
      }
    }
  }
  if (failed === before) pass('未发现对话式措辞');
}

// ---------------------------------------------------------- 4. 索引
function checkIndex(files) {
  log('\ndocs 索引');
  const indexPath = join(root, 'docs/README.md');
  if (!existsSync(indexPath)) {
    fail('缺少 docs/README.md 索引');
    return;
  }

  const indexContent = readFileSync(indexPath, 'utf8');
  const docsInDir = readdirSync(join(root, 'docs'))
    .filter((name) => name.endsWith('.md') && name !== 'README.md');

  const before = failed;
  for (const name of docsInDir) {
    if (!indexContent.includes(name)) {
      fail(`docs/${name} 未出现在 docs/README.md 索引里`);
    }
  }
  if (failed === before) pass(`${docsInDir.length} 个 docs 文档均已索引`);
}

// ------------------------------------------------------ 5. skill 引用完整
function checkSkillReferences() {
  log('\nSkill 引用文件');

  const refsDir = join(root, 'skills/musickit/references');
  if (!existsSync(refsDir)) {
    fail('缺少 skills/musickit/references 目录');
    return;
  }

  const actual = new Set(readdirSync(refsDir).filter((n) => n.endsWith('.md')));
  const skillContent = readFileSync(join(root, 'skills/musickit/SKILL.md'), 'utf8');

  const before = failed;

  // SKILL.md 链接到的每个 references 文件都必须存在
  for (const match of skillContent.matchAll(/references\/([a-z-]+\.md)/g)) {
    if (!actual.has(match[1])) {
      fail(`SKILL.md 链接到不存在的 references/${match[1]}`);
    }
  }

  // 每个 references 文件都应当被 SKILL.md 引用，否则是孤儿文档
  for (const name of actual) {
    if (!skillContent.includes(`references/${name}`)) {
      fail(`references/${name} 未被 SKILL.md 引用（孤儿文档）`);
    }
  }

  if (failed === before) pass(`${actual.size} 个 reference 文件与 SKILL.md 双向对应`);
}

// ----------------------------------------------------------------- main
const files = collectMarkdown(root);
log(`扫描 ${files.length} 个 markdown 文件\n`);

checkLinks(files);
checkCommands(files);
checkStale(files);
checkTone(files);
checkIndex(files);
checkSkillReferences();

log('');
if (failed > 0) {
  process.stderr.write(`✗ 文档检查失败：${failed} 个问题\n`);
  process.exit(1);
}
log('✓ 文档检查通过');
