import { describe, expect, it } from 'vitest';
import {
  anchorDir,
  anchorShift,
  centerFromAnchor,
  handleCursor,
  isTrimmed,
  panTrim,
  resizeFactors,
  trimOf,
  trimSideBy,
  type HandleDir,
} from './geometry';

const E: HandleDir = { hx: 1, hy: 0 };
const N: HandleDir = { hx: 0, hy: -1 };
const SE: HandleDir = { hx: 1, hy: 1 };
const box = { width: 200, height: 100, rotation: 0 };

describe('つまみでの大きさの変更', () => {
  it('上下左右のつまみは、その向きだけを変える', () => {
    expect(resizeFactors(box, E, 100, 30, false)).toEqual({ fx: 1.5, fy: 1 });
    expect(resizeFactors(box, N, 30, -50, false)).toEqual({ fx: 1, fy: 1.5 });
  });

  it('角のつまみは縦横比を保つ', () => {
    const { fx, fy } = resizeFactors(box, SE, 200, 100, false);
    expect(fx).toBeCloseTo(2);
    expect(fy).toBeCloseTo(2);
  });

  it('中心を固定すると、同じ動きで 2 倍変わる', () => {
    expect(resizeFactors(box, E, 100, 0, true).fx).toBeCloseTo(2);
  });

  it('回転していても、オブジェクトの向きで計算する', () => {
    const turned = { ...box, rotation: 90 };
    // 90° 回っているので、右のつまみは画面の下にある
    expect(resizeFactors(turned, E, 0, 100, false).fx).toBeCloseTo(1.5);
    const [x, y] = anchorShift(turned, { width: 300, height: 100 }, E);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(50);
  });

  it('反対側まで動かしても、裏返らず 0 で止まる', () => {
    expect(resizeFactors(box, E, -500, 0, false).fx).toBe(0);
  });

  it('カーソルは回転に合わせて変わる', () => {
    expect(handleCursor(E, 0)).toBe('ew-resize');
    expect(handleCursor(N, 0)).toBe('ns-resize');
    expect(handleCursor(SE, 0)).toBe('nwse-resize');
    expect(handleCursor(E, 90)).toBe('ns-resize');
    expect(handleCursor(SE, -90)).toBe('nesw-resize');
  });
});

describe('トリミング', () => {
  const none = { left: 0, top: 0, right: 0, bottom: 0 };

  it('値がなければ切らない', () => {
    expect(trimOf({})).toEqual(none);
    expect(isTrimmed(trimOf({}))).toBe(false);
  });

  it('切りすぎても、必ず少しは残る', () => {
    const t = trimOf({ trimLeft: 80, trimRight: 80 });
    expect(t.left).toBeCloseTo(0.8);
    expect(1 - t.left - t.right).toBeCloseTo(0.01);
    expect(trimSideBy({ ...none, left: 0.5 }, 'right', 5).right).toBeCloseTo(0.49);
  });

  it('切っていない所より外側には戻らない', () => {
    expect(trimSideBy({ ...none, top: 0.2 }, 'top', -1).top).toBe(0);
  });

  it('中身を動かしても、残す大きさは変わらない', () => {
    const t = panTrim({ left: 0.2, right: 0.3, top: 0, bottom: 0 }, 0.1, 0.5);
    expect(t.left).toBeCloseTo(0.1);
    expect(t.right).toBeCloseTo(0.4);
    expect(t.top).toBe(0);
    // 素材の端より先には動かない
    expect(panTrim({ ...none, left: 0.2, right: 0.3 }, 9, 0).left).toBeCloseTo(0);
  });
});

describe('テキストの座標の点', () => {
  it('揃えの値から場所を求め、選んでいなければ中央にする', () => {
    expect(anchorDir('topLeft')).toEqual({ hx: -1, hy: -1 });
    expect(anchorDir('right')).toEqual({ hx: 1, hy: 0 });
    expect(anchorDir('bottom')).toEqual({ hx: 0, hy: 1 });
    expect(anchorDir('')).toEqual({ hx: 0, hy: 0 });
  });

  it('座標の点を軸に回した、枠の中心を求める', () => {
    const topLeft = anchorDir('topLeft');
    const at = (x: number, y: number, z: number) =>
      centerFromAnchor(topLeft, 200, 100, { x, y, z }).map((v) => Math.round(v) || 0);
    expect(at(0, 0, 0)).toEqual([100, 50, 0]);
    expect(at(0, 0, 90)).toEqual([-50, 100, 0]);
    // 描画の行列と同じ向き（Y 軸に 90° で、右側が手前（z が負）になる）
    expect(at(0, 90, 0)).toEqual([0, 50, -100]);
    expect(at(90, 0, 0)).toEqual([100, 0, 50]);
  });
});
