import { describe, expect, it } from 'vitest';
import { LAYER_H, rowAtY, rowTop } from './geometry';

describe('行の位置', () => {
  const gap = { after: 1, height: 50 };

  it('すき間より下の行だけがずれる', () => {
    expect(rowTop(1, gap)).toBe(LAYER_H);
    expect(rowTop(2, gap)).toBe(LAYER_H * 2 + 50);
    expect(rowTop(2, null)).toBe(LAYER_H * 2);
  });

  it('縦の位置から行を求めると、元の行に戻る', () => {
    for (let row = 0; row < 5; row++) {
      expect(rowAtY(rowTop(row, gap) + 1, gap)).toBe(row);
      expect(rowAtY(rowTop(row, gap) + LAYER_H - 1, gap)).toBe(row);
    }
    // すき間の中は、すぐ上の行
    expect(rowAtY(LAYER_H * 2 + 25, gap)).toBe(1);
  });
});
