import { describe, expect, it } from 'vitest';
import { BASIC_COLORS, mixColor, PALETTE_COLUMNS, STANDARD_COLORS } from './palette';

describe('色の一覧', () => {
  it('白・黒を混ぜて濃淡を作る', () => {
    expect(mixColor('#ff0000', 'white', 0.5)).toBe('#ff8080');
    expect(mixColor('#ff0000', 'black', 0.5)).toBe('#800000');
  });

  it('どれも正しい色で、列がそろい、重ならない', () => {
    const all = [...BASIC_COLORS, ...STANDARD_COLORS];
    for (const c of all) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(all.length % PALETTE_COLUMNS).toBe(0);
    expect(new Set(all).size).toBe(all.length);
  });
});
