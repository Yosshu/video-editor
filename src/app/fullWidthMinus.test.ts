import { describe, expect, it } from 'vitest';
import { toHalfWidthNumber } from './fullWidthMinus';

describe('全角の数値を半角にする', () => {
  it('どの種類の横棒も「-」にする', () => {
    for (const c of 'ーｰ－−‐‑‒–—―-') expect(toHalfWidthNumber(`${c}３６９`)).toBe('-369');
  });

  it('数値に使わない文字は除く', () => {
    expect(toHalfWidthNumber('あああ１位いい４おおdf５')).toBe('145');
    expect(toHalfWidthNumber('−３．５')).toBe('-3.5');
  });
});
