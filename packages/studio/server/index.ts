/**
 * @musickit/studio 的服务端入口。
 *
 * 前端（React）由 Vite 构建到 dist/client；服务端是普通 ESM 模块，
 * 由 CLI 导入使用。分成两个入口是因为它们运行在完全不同的环境里。
 */

export {
  createStudioServer,
  __resetStudioState,
  type StudioPayload,
  type StudioServerOptions,
} from './studio-server.ts';

export {
  loadStudioProject,
  renderForStudio,
  waveformFor,
  analysisFor,
  cacheStats,
  hashContent,
  type StudioComposition,
  type StudioProject,
} from './project.ts';
