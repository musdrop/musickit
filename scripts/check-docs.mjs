/**
 * 文档一致性检查。
 *
 * 为什么需要：文档腐烂是静默的。链接指向已删除的文件、正文写着旧数字、
 * 提到的命令不存在——这些都不会让 CI 变红，但会误导使用者（尤其是 agent）。
 *
 * 检查项：
 *   1. 所有相对链接指向真实存在的文件
 *   2. 文档里提到的 npm 命令与 musickit 子命令真实存在
 *   3. 没有已知的过期表述（占位 URL、旧路径、旧测试数量）
 *   4. 文档描述系统状态，不记录对话过程
 *   5. docs/ 下每个文档都能从 README 导航到
 *   6. skill references 与 SKILL.md 双向对应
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

/** 递归收集 markdown，跳过产物、依赖与内部设计稿。 */
function collectMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'out', '.musickit', '.design'].includes(entry.name)) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdown(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

/**
 * CHANGELOG 记录历史版本，其中出现的旧路径与旧包名正是历史事实，
 * 不应按「过期表述」处理——只有正文文档需要描述当前状态。
 */
function isHistorical(file) {
  return relative(root, file).replaceAll('\\', '/') === 'CHANGELOG.md';
}

/**
 * 已知笔误与错误术语。
 *
 * 每条都必须写明正确写法，并说明为什么错——否则后来者只能盲从或盲改。
 * 只收录确实出现过的错误，不做通用拼写检查（中文分词误报率过高）。
 */
const KNOWN_TYPOS = [
  [/多轴时间轴/g, '应为「多轨时间轴」——时间轴展示的是多条轨道，不是多个轴'],
  [/未加权 RMS 近似值/g, '应为「未加权 RMS 近似」——多一个「值」字读起来不通'],
];

// ---------------------------------------------------------------- 1. 链接
function checkLinks(files) {
  log('相对链接');
  let checked = 0;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const dir = dirname(file);
    for (const match of content.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const pathPart = target.split('#')[0];
      if (!pathPart) continue;
      checked++;
      if (!existsSync(resolve(dir, pathPart))) {
        fail(`${relative(root, file)} -> ${target}`);
      }
    }
  }
  if (failed === 0) pass(`${checked} 个相对链接全部有效`);
}

// ------------------------------------------------------------ 2. 命令
function checkCommands(files) {
  log('\n文档提到的命令');

  // 根目录 npm scripts 是唯一入口，先从 package.json 取真实清单。
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const npmScripts = new Set(Object.keys(manifest.scripts ?? {}));

  const before = failed;
  let referenced = 0;

  for (const file of files) {
    const content = readFileSync(file, 'utf8');

    for (const match of content.matchAll(/npm run ([a-z][a-z:-]*)/g)) {
      const name = match[1];
      referenced++;
      if (!npmScripts.has(name)) {
        fail(`${relative(root, file)} 提到不存在的 npm 命令 "npm run ${name}"`);
      }
    }
  }

  // musickit 子命令：只在 CLI 能跑起来时校验（需要已安装依赖）
  let helpOutput = '';
  try {
    helpOutput = execFileSync(
      process.execPath,
      [join(root, 'packages/cli/bin/musickit.js'), '--help'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
    );
  } catch {
    log('  … CLI 无法执行，跳过子命令校验（通常因为尚未 npm install）');
    if (failed === before) pass(`${referenced} 处 npm script 引用有效`);
    return;
  }

  const actual = new Set([...helpOutput.matchAll(/^\s{2}([a-z][a-z-]*)\b/gm)].map((m) => m[1]));
  actual.add('help');

  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(/(?<!npm run )(?<!create-)musickit ([a-z][a-z-]*)/g)) {
      const cmd = match[1];
      if (/^my-/.test(cmd) || /^<work>/.test(cmd)) continue;
      referenced++;
      if (!actual.has(cmd)) {
        fail(`${relative(root, file)} 提到不存在的子命令 "musickit ${cmd}"`);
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
    [/\b99 个测试\b/, '旧测试数量'],
    [/\b99 tests\b/, '旧测试数量'],
    [/TODO:/i, '未完成的 TODO 不应留在发布文档里'],
    [/create-musickit/, '脚手架已移除，仓库本身就是模板'],
    [/pnpm (install|verify|build)/, '包管理已迁移到 npm workspaces'],
    [/workspace:\*/, 'npm workspaces 使用 "*" 而非 workspace 协议'],
    [/src\/compositions/, '作品位于 works/<work-id>/ 下'],
    [/public\/samples/, '采样位于 shared/samples 或作品自己的 assets/samples'],
    [/阶段 [0-4] 已完成|Phase [0-4]/, '阶段规划是一次性内容，不属于仓库文档'],
  ];

  const before = failed;
  for (const file of files) {
    if (isHistorical(file)) continue;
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

// ------------------------------------------------------ 4. 文档语气
function checkTone(files) {
  log('\n文档语气');

  // 仓库文档描述系统状态，不记录对话过程。
  const CONVERSATIONAL = [
    [/你(可以|需要|应该|选择|可能|会看到|真正想问)/, '第二人称指示，改为陈述句'],
    [/我们(之前|曾经|这次|已经|现在)/, '第一人称叙述过程，改为描述系统状态'],
    [/建议你|推荐你|让我|接下来我会/, '对话式措辞'],
    [/本次|这次(改|做|加)了/, '记录单次操作，改为描述最终状态'],
    [/(已经|此前|之前)全部改为/, '记录变更过程，删除或改为当前事实'],
  ];

  const before = failed;
  for (const file of files) {
    // 面向创作与作品规划的文档允许使用第二人称：它们本身就是写给执行者的
    const rel = relative(root, file).replaceAll('\\', '/');
    if (rel.startsWith('works/') || rel.startsWith('skills/') || rel === 'AGENTS.md') continue;
    if (rel.startsWith('packages/') && rel.endsWith('AGENTS.md')) continue;

    const content = readFileSync(file, 'utf8');
    for (const [pattern, reason] of CONVERSATIONAL) {
      const match = content.match(pattern);
      if (match) fail(`${rel}: "${match[0]}" — ${reason}`);
    }
  }
  if (failed === before) pass('未发现对话式措辞');
}

// ---------------------------------------------------------- 5. docs 索引
function checkIndex() {
  log('\ndocs 文档索引');

  const docsDir = join(root, 'docs');
  const readmeContent = readFileSync(join(root, 'README.md'), 'utf8');

  const docsFiles = [];
  for (const group of ['music', 'development']) {
    const dir = join(docsDir, group);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      docsFiles.push(`docs/${group}/${name}`);
    }
  }

  const before = failed;
  for (const path of docsFiles) {
    if (!readmeContent.includes(path)) fail(`${path} 未在 README.md 中被引用`);
  }
  if (failed === before) pass(`${docsFiles.length} 个 docs 文档均在 README 中可导航`);
}

// ------------------------------------------------------ 6. 跨文档重复
function checkRepetition(files) {
  log('\n跨文档重复');

  // 同一个概念只应有一个权威位置，其余用链接引用。整段照搬是最容易发生的
  // 退化形式：改了一处、另一处忘改，两处就开始互相矛盾。
  //
  // 只比较正文段落：代码块、表格、短句不参与，避免把「都提到同一个命令」
  // 误判成重复。
  const seen = new Map();
  const before = failed;

  for (const file of files) {
    if (isHistorical(file)) continue;

    const content = readFileSync(file, 'utf8');
    // 去掉 fenced code block，避免把相同的示例代码当成重复叙述
    const prose = content.replace(/```[\s\S]*?```/g, '\n');

    for (const para of prose.split(/\n\s*\n/)) {
      const normalised = para.trim().replace(/\s+/g, ' ').replace(/[*`]/g, '');
      // 标题、列表项和短句不参与比较
      if (normalised.length < 80 || normalised.startsWith('#')) continue;

      const list = seen.get(normalised);
      if (list) list.push(relative(root, file));
      else seen.set(normalised, [relative(root, file)]);
    }
  }

  for (const [text, owners] of seen) {
    if (owners.length > 1) {
      fail(`同一段正文出现在 ${owners.join(' 与 ')}：${text.slice(0, 48)}…`);
    }
  }

  if (failed === before) pass('未发现跨文档重复段落');
}

// ------------------------------------------------------ 7. 已知笔误
function checkTypos(files) {
  log('\n术语与笔误');

  const before = failed;
  for (const file of files) {
    if (isHistorical(file)) continue;
    const content = readFileSync(file, 'utf8');
    for (const [pattern, reason] of KNOWN_TYPOS) {
      const match = content.match(pattern);
      if (match) fail(`${relative(root, file)}: "${match[0]}" — ${reason}`);
    }
  }
  if (failed === before) pass('未发现已知笔误');
}

// ------------------------------------------------------ 8. skill 引用完整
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

  for (const match of skillContent.matchAll(/references\/([a-z-]+\.md)/g)) {
    if (!actual.has(match[1])) fail(`SKILL.md 链接到不存在的 references/${match[1]}`);
  }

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
checkIndex();
checkRepetition(files);
checkTypos(files);
checkSkillReferences();

log('');
if (failed > 0) {
  process.stderr.write(`✗ 文档检查失败：${failed} 个问题\n`);
  process.exit(1);
}
log('✓ 文档检查通过');
