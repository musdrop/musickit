/**
 * 项目入口。
 */

import { defineProject } from '@musickit/core';
import pulseGrid from './compositions/pulse-grid.ts';

export default defineProject({
  compositions: [pulseGrid],
});
