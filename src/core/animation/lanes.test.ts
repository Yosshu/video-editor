import { describe, expect, it } from 'vitest';
import type { ParamMap } from '../model/types';
import { animatedParams, keyLanes } from './lanes';

const keys = (...v: number[]) => ({ keys: v.map((x, i) => ({ t: i * 10, v: x })) });
const shape = (
  params: ParamMap,
  effects: { id: string; type: string; params: ParamMap }[] = [],
) => ({
  type: 'shape' as const,
  params,
  effects: effects.map((e) => ({ ...e, enabled: true })),
});

describe('キーフレームの行', () => {
  it('動きの付いた値だけを、エフェクトの値も含めて集める', () => {
    const list = animatedParams(
      shape({ x: keys(0, 100), y: 5 }, [{ id: 'e1', type: 'blur', params: { size: keys(0, 9) } }]),
    );
    expect(list[0]).toMatchObject({ paramId: 'x' });
    expect(list.some((p) => p.paramId === 'y')).toBe(false);
  });

  it('動いていなければ行を出さない', () => {
    expect(keyLanes(shape({ x: 10 }), false)).toEqual([]);
  });

  it('変化しない値が多いときは 1 行にまとめ、開くと 1 つずつ出す', () => {
    const obj = shape({ x: keys(0, 100), y: keys(1, 1), scale: keys(5, 5), rotation: keys(2, 2) });
    expect(keyLanes(obj, false).map((l) => l.id)).toEqual([':x', 'constant']);
    expect(keyLanes(obj, true).map((l) => l.id)).toEqual([
      ':x',
      'constant',
      ':y',
      ':scale',
      ':rotation',
    ]);
  });

  it('変化しない値が少なければ、そのまま出す', () => {
    expect(keyLanes(shape({ x: keys(0, 100), y: keys(1) }), false).map((l) => l.id)).toEqual([
      ':x',
      ':y',
    ]);
  });
});
