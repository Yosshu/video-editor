import { describe, expect, it } from 'vitest';
import {
  calculate,
  isCalculation,
  isPlainNumber,
  normalizeNumberText,
  roundToStep,
} from './numberText';

describe('数値の欄の文字の読み取り', () => {
  it('全角の数字・記号を半角にし、ほかの文字を除く', () => {
    for (const c of 'ーｰ－−‐‑‒–—―-') expect(normalizeNumberText(`${c}３６９`)).toBe('-369');
    expect(normalizeNumberText('あああ１位いい４おおdf５')).toBe('145');
    expect(normalizeNumberText('３．５ ＋ ２×４÷２＊１／１')).toBe('3.5+2*4/2*1/1');
  });

  it('ただの数字・計算・打ち始めを見分ける', () => {
    for (const s of ['5', '-5', '1.', '.5']) {
      expect(isPlainNumber(s)).toBe(true);
      expect(isCalculation(s)).toBe(false);
    }
    for (const s of ['', '-', '+', '.', '-.']) {
      expect(isPlainNumber(s)).toBe(false);
      expect(isCalculation(s)).toBe(false);
    }
    for (const s of ['1+', '1+2', '-1-2', '8/0', '/2']) expect(isCalculation(s)).toBe(true);
  });

  it('掛け算・割り算を先に計算し、途中では丸めない', () => {
    expect(calculate('1+1')).toBe(2);
    expect(calculate('2+3*4')).toBe(14);
    expect(calculate('10-4-3')).toBe(3);
    expect(calculate('5*-3')).toBe(-15);
    expect(calculate('100/3*3')).toBe(100);
  });

  it('答えの出ないものは null', () => {
    for (const s of ['8/0', '0/0', '5+', '*3', '7//2', '2**3', '1.2.3', ''])
      expect(calculate(s)).toBeNull();
  });

  it('欄の細かさに四捨五入する', () => {
    expect(roundToStep(1000 / 3, 1)).toBe(333);
    expect(roundToStep(100 / 3, 0.1)).toBe(33.3);
    expect(roundToStep(-2.5, 1)).toBe(-3);
    expect(roundToStep(1.005, 0.01)).toBe(1.01);
    expect(Object.is(roundToStep(-0.2, 1), 0)).toBe(true);
  });
});
