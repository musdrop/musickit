/**
 * 项目入口。
 */

import { defineProject } from '@musickit/core';
import cinematicScore from './compositions/cinematic-score.ts';

export default defineProject({
  compositions: [cinematicScore],
});
