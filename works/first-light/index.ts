/**
 * 作品入口。
 *
 * 只包含一首曲子的作品目录也走同一套入口约定，方便日后追加变体版本。
 */

import { defineProject } from '@musickit/core';

import main from './compositions/main.ts';

export default defineProject({
  compositions: [main],
});
