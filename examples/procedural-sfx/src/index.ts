/**
 * 项目入口。
 */

import { defineProject } from '@musickit/core';
import proceduralSfx from './compositions/procedural-sfx.ts';

export default defineProject({
  compositions: [proceduralSfx],
});
