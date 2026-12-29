import { describe, expect, it } from 'vitest';
import { arrowStep, type NumberParamDef } from './defs';

const def = (step: number, unit?: string): NumberParamDef => ({
  id: 'a',
  label: 'a',
  kind: 'number',
  default: 0,
  step,
  unit,
});

describe('スライダーの矢印キー', () => {
  it('↑ ↓ は 1、← → はパラメータごとの刻み', () => {
    expect(arrowStep(def(0.5, 'px'), false)).toBe(1);
    expect(arrowStep(def(0.5, 'px'), true)).toBe(0.5);
    expect(arrowStep(def(0.1, '%'), true)).toBe(0.1);
    expect(arrowStep(def(0.01, '秒'), true)).toBe(0.1);
    expect(arrowStep(def(1, 'px'), true)).toBe(1);
  });
});
