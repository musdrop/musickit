/**
 * Project entry — registers every composition in this project.
 */

import { defineProject } from '@musickit/core';
import midnightDrive from './compositions/midnight-drive.ts';

export default defineProject({
  compositions: [midnightDrive],
});
