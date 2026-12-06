/**
 * 项目入口。
 */

import { defineProject } from '@musickit/core';
import impactCues from './compositions/impact-cues.ts';

export default defineProject({
  compositions: [impactCues],
});
