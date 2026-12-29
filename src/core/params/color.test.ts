import { describe, expect, it } from 'vitest';
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv } from './color';
import { BASIC_COLORS, STANDARD_COLORS } from './palette';

describe('色の変換', () => {
  it('HSV に変えて戻しても、同じ色になる', () => {
    for (const c of [...BASIC_COLORS, ...STANDARD_COLORS])
      expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(c))))).toBe(c);
  });

  it('代表的な色を変換する', () => {
    expect(rgbToHsv([0, 0, 255])).toEqual({ h: 240, s: 1, v: 1 });
    expect(hsvToRgb({ h: 360, s: 1, v: 1 })).toEqual([255, 0, 0]);
    // 灰色は、指定した色相を保つ
    expect(rgbToHsv([128, 128, 128], 200).h).toBe(200);
  });
});
