/**
 * 脚手架核心逻辑。
 *
 * 关键设计：支持三种依赖来源，因为维护者需要在发布前真正试用产物。
 *
 *   1. registry  — 正常用户：安装 npm 上的版本
 *   2. local     — 维护者：链接本地 monorepo（workspace:*）
 *   3. tarball   — 维护者：安装本地打包出的 tgz，最接近真实发布
 *
 * 第三种最重要。前两种都可能掩盖发布问题（比如 workspace 链接掩盖了
 * 依赖版本写错，registry 又需要先发布才能测）。tarball 模式把「打包→安装→运行」
 * 整条链路走一遍，是发布前唯一可靠的验证方式。
 */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * 模板目录解析。
 *
 * 发布包里模板在 `templates/`（由 scripts/pack.mjs 复制进来）；
 * monorepo 开发时模板在仓库根的 `templates/`。两种位置都要支持，
 * 否则要么发布坏了，要么本地没法调试。
 */
function resolveTemplatesDir() {
  const candidates = [
    resolve(here, '..', 'templates'), // 发布包内
    resolve(here, '..', '..', '..', 'templates'), // monorepo: packages/create-musickit/src -> 根
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'basic'))) return candidate;
  }
  throw new ScaffoldError(
    '找不到模板目录。',
    `已查找：${candidates.join('、')}。这是打包问题，请反馈。`,
  );
}

export const TEMPLATES = {
  basic: {
    name: 'basic',
    label: '基础',
    description: '单文件作品：鼓、贝斯、和弦。适合第一次接触。',
  },
  lofi: {
    name: 'lofi',
    label: 'Lo-fi',
    description: '慢速、混响、随机掉拍。适合背景音乐与氛围曲。',
  },
  electronic: {
    name: 'electronic',
    label: '电子',
    description: '四踩底鼓、16 分音符、Euclid 节奏。适合舞曲与电子乐。',
  },
  'sound-design': {
    name: 'sound-design',
    label: '声音设计',
    description: '程序化音效：冲击、扫频、金属、上升音。适合游戏与影视音效。',
  },
};

/**
 * 脚手架需要一并安装的包。
 *
 * 不只是模板 package.json 里直接列出的三个：@musickit/cli 内部依赖
 * audio / renderer / analyzer / studio，tarball 模式下必须把整组一起装进去，
 * 否则 npm 会去线上 registry 找不存在的包。
 */
const DEFAULT_PACKAGE_NAMES = [
  '@musickit/core',
  '@musickit/strudel',
  '@musickit/audio',
  '@musickit/analyzer',
  '@musickit/renderer',
  '@musickit/studio',
  '@musickit/cli',
];

export class ScaffoldError extends Error {
  constructor(message, hint) {
    super(message);
    this.name = 'ScaffoldError';
    this.hint = hint;
  }
}

/** 解析项目名，得到目录名和作品 id。 */
export function normalizeProjectName(input) {
  const trimmed = String(input ?? '').trim();
  if (!trimmed) {
    throw new ScaffoldError('项目名不能为空。', '例如：npx create-musickit my-music');
  }

  // 允许传入路径，项目名取最后一段。
  const base = trimmed.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? trimmed;
  const dirName = base;
  const packageName = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!packageName) {
    throw new ScaffoldError(
      `项目名 "${input}" 无法转换为合法的包名。`,
      '请使用字母、数字、点、下划线或连字符。',
    );
  }

  return { dirName, packageName, raw: trimmed };
}

/** 选择模板。未知模板名会给出可用列表。 */
export function resolveTemplate(name) {
  const key = String(name ?? 'basic').toLowerCase();
  const template = TEMPLATES[key];
  if (!template) {
    throw new ScaffoldError(
      `未知模板 "${name}"。`,
      `可用模板：${Object.keys(TEMPLATES).join('、')}`,
    );
  }
  return template;
}

/**
 * 把模板内容写到目标目录。
 *
 * 约定：以 `.tmpl` 结尾的文件是待处理的模板，写入时去掉后缀并做变量替换。
 */
export function writeTemplate({ templateName, targetDir, projectName, packageVersion }) {
  const sourceDir = join(resolveTemplatesDir(), templateName);
  if (!existsSync(sourceDir)) {
    throw new ScaffoldError(
      `模板目录不存在：${sourceDir}`,
      '这是脚手架打包问题，请反馈。',
    );
  }

  if (existsSync(targetDir) && readdirSync(targetDir).length > 0) {
    throw new ScaffoldError(
      `目标目录已存在且不为空：${targetDir}`,
      '换一个项目名，或先清空该目录。',
    );
  }

  mkdirSync(targetDir, { recursive: true });
  copyRecursive(sourceDir, targetDir, { projectName, packageVersion });
}

function copyRecursive(sourceDir, targetDir, vars) {
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    // 模板里不应携带这些。
    if (entry.name === 'node_modules' || entry.name === 'out' || entry.name === '.musickit') continue;

    const sourcePath = join(sourceDir, entry.name);
    if (entry.isDirectory()) {
      mkdirSync(join(targetDir, entry.name), { recursive: true });
      copyRecursive(sourcePath, join(targetDir, entry.name), vars);
      continue;
    }

    const isTemplate = entry.name.endsWith('.tmpl');
    const outputName = isTemplate ? entry.name.slice(0, -'.tmpl'.length) : entry.name;
    let content = readFileSync(sourcePath, 'utf8');

    if (isTemplate) {
      content = content
        .replaceAll('{{projectName}}', vars.projectName)
        .replaceAll('{{packageVersion}}', vars.packageVersion);
      // 模板里的 package.json 带 .tmpl 后缀，避免它把自己当成 workspace 成员。
      // 用 string 替换包名占位符。
      content = content.replace(/"name":\s*"musickit-template-basic"/, `"name": "${vars.projectName}"`);
    }

    writeFileSync(join(targetDir, outputName), content);
  }
}

/**
 * 读改写项目根 package.json。
 * 用 JSON 解析而不是字符串替换，避免破坏格式或漏改嵌套字段。
 */
function rewritePackageJson(projectDir, mutate) {
  const path = join(projectDir, 'package.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  mutate(manifest);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** 判断依赖来源。 */
export function resolveDependencyMode(options = {}) {
  if (options.localDir) return { mode: 'local', dir: resolve(options.localDir) };
  if (options.tarballDir) return { mode: 'tarball', dir: resolve(options.tarballDir) };
  return { mode: 'registry' };
}

/**
 * 按模式安装依赖。
 *
 * 返回一段给人看的说明，告诉用户这次装的是什么。
 */
export function installDependencies({ targetDir, mode, localDir, tarballDir, packageVersion }) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const run = (args) =>
    execFileSync(npm, args, {
      cwd: targetDir,
      stdio: ['ignore', 'inherit', 'inherit'],
      shell: process.platform === 'win32',
      timeout: 600_000,
    });

  if (mode === 'registry') {
    run(['install']);
    return '已从 npm 安装依赖。';
  }

  if (mode === 'local') {
    // 链接本地 monorepo。需要在 monorepo 里先 build。
    const specs = DEFAULT_PACKAGE_NAMES.map((name) => {
      const dirName = name.split('/')[1];
      return `file:${join(localDir, 'packages', dirName).replaceAll('\\', '/')}`;
    });
    run(['install', ...specs]);
    return `已链接本地 monorepo：${localDir}`;
  }

  if (mode === 'tarball') {
    const fileSpecs = {};
    const missing = [];

    for (const name of DEFAULT_PACKAGE_NAMES) {
      const shortName = name.split('/')[1];
      const prefix = `musickit-${shortName}-`;
      const match = readdirSync(tarballDir).find(
        (file) => file.startsWith(prefix) && file.endsWith('.tgz'),
      );
      if (!match) {
        missing.push(name);
        continue;
      }
      fileSpecs[name] = `file:${join(tarballDir, match).replaceAll('\\', '/')}`;
    }

    if (missing.length > 0) {
      throw new ScaffoldError(
        `tarball 目录里缺少：${missing.join('、')}`,
        '先在 monorepo 根目录运行 node scripts/pack.mjs，产物在 .release/',
      );
    }

    // 把整组 @musickit/* 都写成 file: 依赖。
    // 不能用 overrides：npm 不允许 override 与直接依赖冲突。直接写进
    // dependencies 后，npm 会把内部依赖也解析到这些 tarball，不会去
    // registry 找还没发布的版本。
    rewritePackageJson(targetDir, (manifest) => {
      manifest.dependencies = {
        ...(manifest.dependencies ?? {}),
        ...fileSpecs,
      };
      delete manifest.overrides;
    });

    run(['install']);
    return `已安装本地打包产物：${tarballDir}`;
  }

  throw new ScaffoldError(`未知的依赖模式：${mode}`);
}

/** 输出创建结果摘要。中文，因为这是面向使用者的界面。 */
export function printSummary({ targetDir, mode, template }) {
  const relative = targetDir;
  const lines = [
    '',
    '✓ 项目已创建',
    '',
    `  位置    ${relative}`,
    `  模板    ${template.label} — ${template.description}`,
    `  依赖    ${describeMode(mode)}`,
    '',
    '  接下来：',
    '',
    '    cd ' + relative,
    '    npm run check      校验项目',
    '    npm run render     渲染音频',
    '    npm run verify     校验 + 渲染 + 分析',
    '',
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function describeMode(mode) {
  switch (mode) {
    case 'local':
      return '本地 monorepo（开发用）';
    case 'tarball':
      return '本地打包产物（最接近真实发布）';
    default:
      return 'npm 线上版本';
  }
}

/** 完整创建流程。 */
export function createProject({
  name,
  template: templateName = 'basic',
  cwd = process.cwd(),
  localDir,
  tarballDir,
  skipInstall = false,
  packageVersion = '0.1.0',
}) {
  const { dirName, packageName } = normalizeProjectName(name);
  const template = resolveTemplate(templateName);
  const targetDir = resolve(cwd, dirName);
  const { mode } = resolveDependencyMode({ localDir, tarballDir });

  writeTemplate({
    templateName: template.name,
    targetDir,
    projectName: packageName,
    packageVersion,
  });

  let installNote = '已跳过依赖安装。';
  if (!skipInstall) {
    installNote = installDependencies({
      targetDir,
      mode,
      localDir: localDir ? resolve(localDir) : undefined,
      tarballDir: tarballDir ? resolve(tarballDir) : undefined,
      packageVersion,
    });
  }

  return { targetDir, template, mode, packageName, installNote };
}
