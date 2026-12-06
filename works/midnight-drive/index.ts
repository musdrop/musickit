/**
 * 作品入口。
 *
 * 一个作品目录可以有多个 Composition（主版本、纯伴奏、替代编曲……）。
 * Studio 与 CLI 扫描 `works/<work-id>/index.ts`，把它导出的作品注册到
 * `<work-id>/<composition-id>` 这个完整标识下。
 *
 * 新增作品只需要新建目录并放一个 index.ts；删除作品就是删除目录，
 * 不需要改任何全局注册表。
 */

import { defineProject } from '@musickit/core';

import main from './compositions/main.ts';

export default defineProject({
  compositions: [main],
});
