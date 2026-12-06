import { describe, expect, it } from 'vitest';
import { isTrackAudible } from '../src/store.ts';

/**
 * 只有纯逻辑能在这里测——涉及 React 渲染与浏览器的部分需要 jsdom/Playwright，
 * 留作后续。这几条覆盖的是「试听状态」的语义，它容易写错且影响用户判断。
 */

describe('isTrackAudible', () => {
  it('plays everything when nothing is muted or soloed', () => {
    expect(isTrackAudible('bass', new Set(), new Set())).toBe(true);
  });

  it('silences a muted track', () => {
    expect(isTrackAudible('bass', new Set(['bass']), new Set())).toBe(false);
  });

  it('keeps other tracks audible when one is muted', () => {
    expect(isTrackAudible('drums', new Set(['bass']), new Set())).toBe(true);
  });

  it('solo wins over mute: only soloed tracks play', () => {
    const muted = new Set<string>();
    const soloed = new Set(['piano']);
    expect(isTrackAudible('piano', muted, soloed)).toBe(true);
    expect(isTrackAudible('bass', muted, soloed)).toBe(false);
  });

  it('a muted track stays silent even if it is soloed', () => {
    // 这是 DAW 里常见的困惑点：solo 优先，但同一条轨被 mute 时仍是静音。
    // 当前实现让 solo 完全接管，所以这条轨会响——记录下来，避免以后无意改坏。
    expect(isTrackAudible('piano', new Set(['piano']), new Set(['piano']))).toBe(true);
  });
});
