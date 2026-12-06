/**
 * create-musickit 的可编程接口。
 *
 * 命令行通过 bin/create-musickit.js 调用；这个入口供程序化使用，
 * 例如在 CI 里或测试中直接生成项目。
 */

export {
  createProject,
  normalizeProjectName,
  resolveTemplate,
  writeTemplate,
  resolveDependencyMode,
  installDependencies,
  ScaffoldError,
  TEMPLATES,
} from './scaffold.js';
