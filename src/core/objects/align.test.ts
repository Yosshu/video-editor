import { describe, expect, it } from 'vitest';
import { linesOf, matchingLines, moveRect, snapMove, snapResize, type Rect } from './align';

const other: Rect = { left: 100, top: 0, right: 300, bottom: 100 };
const lines = linesOf(other);
const box: Rect = { left: 0, top: 0, right: 80, bottom: 80 };

describe('プレビューでの吸着', () => {
  it('両端・中央のうち、最も近いものを線に合わせる', () => {
    // 右端 97 → 100、下端 98 → 100
    expect(snapMove(moveRect(box, 17, 18), lines, 6)).toEqual([3, 2]);
    // 中央どうし（200, 50）
    expect(snapMove(moveRect(box, 158, 12), lines, 6)).toEqual([2, -2]);
    // しきい値より遠ければ動かさない
    expect(snapMove(moveRect(box, 500, 500), lines, 6)).toEqual([0, 0]);
  });

  it('大きさを変えるとき、引いている辺を線に合わせる', () => {
    const e = snapResize(box, { hx: 1, hy: 0 }, 17, 40, false, lines, 6);
    expect(e.dx).toBeCloseTo(20);
    expect(e.rect).toMatchObject({ left: 0, right: 100, top: 0, bottom: 80 });
    // 中心を固定するときは、反対側も同じだけ動く
    const c = snapResize(box, { hx: 1, hy: 0 }, 17, 0, true, lines, 6);
    expect(c.rect.left).toBeCloseTo(-20);
    expect(c.rect.right).toBeCloseTo(100);
  });

  it('角は縦横比を保ったまま、近いほうの線に合わせる', () => {
    const wide: Rect = { left: 0, top: 0, right: 80, bottom: 40 };
    const r = snapResize(wide, { hx: 1, hy: 1 }, 18, 9, false, lines, 6).rect;
    expect(r.right).toBeCloseTo(100);
    expect(r.bottom).toBeCloseTo(50);
  });

  it('そろっている線を、両方にまたがる長さで返す', () => {
    const found = matchingLines(moveRect(box, 100, 200), lines, 0.5);
    expect(found).toEqual([{ axis: 'x', pos: 100, from: 0, to: 280 }]);
  });
});
