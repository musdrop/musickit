/**
 * 作品入口。
 */

import { defineProject } from '@musickit/core';

import main from './compositions/main.ts';

export default defineProject({
  compositions: [main],
});
