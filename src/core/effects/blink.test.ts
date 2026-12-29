import { describe, expect, it } from 'vitest';
import { blinkLevel } from './blink';

describe('点滅', () => {
  it('なめらか：見えている状態から始まり、半分で一番薄くなって戻る', () => {
    expect(blinkLevel(0, 2, true, 0)).toBeCloseTo(1);
    expect(blinkLevel(0.5, 2, true, 0)).toBeCloseTo(0.5);
    expect(blinkLevel(1, 2, true, 0)).toBeCloseTo(0);
    expect(blinkLevel(2, 2, true, 0)).toBeCloseTo(1);
    expect(blinkLevel(1, 2, true, 0.3)).toBeCloseTo(0.3);
  });

  it('パッと切り替え：30fps・0.2 秒なら 3 フレームごとに切り替わる', () => {
    const shown = Array.from({ length: 12 }, (_, f) => blinkLevel(f / 30, 0.2, false, 0));
    expect(shown).toEqual([1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0]);
  });
});
