/**
 * 项目入口。
 *
 * 这里注册项目中的全部作品。Studio 和 CLI 都从这里读取。
 * 新增作品时：在 compositions/ 下建文件，然后加到这个数组里。
 */

import { defineProject } from '@musickit/core';
import firstLight from './compositions/first-light.ts';

export default defineProject({
  compositions: [firstLight],
});
