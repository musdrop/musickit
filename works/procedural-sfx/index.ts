/**
 * 作品入口。
 *
 * 音效作品通常需要按用途分组，所以这里同时导出多个 Composition：
 *   procedural-sfx  完整音效组
 *   ui-clicks       只有 UI 反馈音，便于单独试听
 */

import { defineProject } from '@musickit/core';

import main from './compositions/main.ts';
import uiClicks from './compositions/ui-clicks.ts';

export default defineProject({
  compositions: [main, uiClicks],
});
