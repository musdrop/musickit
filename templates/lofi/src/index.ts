/**
 * 项目入口。
 *
 * 在 compositions/ 下新增作品后，记得加到这个数组里。
 */

import { defineProject } from '@musickit/core';
import rainyWindow from './compositions/rainy-window.ts';

export default defineProject({
  compositions: [rainyWindow],
});
