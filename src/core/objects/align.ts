import { resizeFactors, type HandleDir } from './geometry';

/** プレビューでの吸着（スマートガイド）。座標はどれもシーン座標 */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Axis = 'x' | 'y';

/** 吸着先の線。x なら縦線で、from〜to はその線が通る上下の範囲 */
export interface AlignLine {
  axis: Axis;
  pos: number;
  from: number;
  to: number;
}

/** 点を囲む、傾きのない四角 */
export function boundsOf(points: [number, number][]): Rect {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

export const moveRect = (r: Rect, dx: number, dy: number): Rect => ({
  left: r.left + dx,
  top: r.top + dy,
  right: r.right + dx,
  bottom: r.bottom + dy,
});

/** 四角の両端と中央の線 */
export function linesOf(r: Rect): AlignLine[] {
  return [
    ...[(r.left + r.right) / 2, r.left, r.right].map((pos) => ({
      axis: 'x' as const,
      pos,
      from: r.top,
      to: r.bottom,
    })),
    ...[(r.top + r.bottom) / 2, r.top, r.bottom].map((pos) => ({
      axis: 'y' as const,
      pos,
      from: r.left,
      to: r.right,
    })),
  ];
}

/** positions のどれかを、しきい値以内で最も近い線に合わせるための移動量（なければ null） */
function nearest(
  lines: AlignLine[],
  axis: Axis,
  positions: number[],
  threshold: number,
): number | null {
  let best: number | null = null;
  for (const line of lines) {
    if (line.axis !== axis) continue;
    for (const p of positions) {
      const d = line.pos - p;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  return best;
}

/** 動かしている四角 rect の両端・中央を、近い線に合わせる移動量 */
export function snapMove(rect: Rect, lines: AlignLine[], threshold: number): [number, number] {
  const [cx, l, r] = linesOf(rect).map((x) => x.pos);
  const [cy, t, b] = linesOf(rect)
    .slice(3)
    .map((y) => y.pos);
  return [
    nearest(lines, 'x', [cx, l, r], threshold) ?? 0,
    nearest(lines, 'y', [cy, t, b], threshold) ?? 0,
  ];
}

/**
 * つまみのドラッグ (dx, dy) を、引いている辺が近い線に合うように直す（傾いていないもの用）。
 * 角は縦横比を保つので、近いほうの線だけに合わせる。rect は大きさを変えた後の四角
 */
export function snapResize(
  start: Rect,
  dir: HandleDir,
  dx: number,
  dy: number,
  centered: boolean,
  lines: AlignLine[],
  threshold: number,
): { dx: number; dy: number; rect: Rect } {
  const width = start.right - start.left;
  const height = start.bottom - start.top;
  const reach = centered ? 0.5 : 1;
  const vx = dir.hx * width * reach;
  const vy = dir.hy * height * reach;
  const { fx, fy } = resizeFactors({ width, height, rotation: 0 }, dir, dx, dy, centered);
  let f = dir.hx !== 0 ? fx : fy;
  const edgeX = (k: number) => (dir.hx > 0 ? start.right : start.left) + vx * (k - 1);
  const edgeY = (k: number) => (dir.hy > 0 ? start.bottom : start.top) + vy * (k - 1);
  const steps: number[] = [];
  const add = (v: number, d: number | null) => {
    if (v !== 0 && d !== null) steps.push(d / v);
  };
  add(vx, nearest(lines, 'x', [edgeX(f)], threshold));
  add(vy, nearest(lines, 'y', [edgeY(f)], threshold));
  if (steps.length > 0) f += steps.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  const rect = { ...start };
  const mx = vx * (f - 1);
  const my = vy * (f - 1);
  if (dir.hx > 0 || (centered && dir.hx !== 0)) rect.right += Math.sign(vx) * mx;
  if (dir.hx < 0 || (centered && dir.hx !== 0)) rect.left -= Math.sign(vx) * mx;
  if (dir.hy > 0 || (centered && dir.hy !== 0)) rect.bottom += Math.sign(vy) * my;
  if (dir.hy < 0 || (centered && dir.hy !== 0)) rect.top -= Math.sign(vy) * my;
  return { dx: mx, dy: my, rect };
}

/** rect の両端・中央とそろっている線。相手と rect の両方にまたがる長さにする */
export function matchingLines(rect: Rect, lines: AlignLine[], tolerance: number): AlignLine[] {
  const out = new Map<string, AlignLine>();
  for (const own of linesOf(rect)) {
    for (const line of lines) {
      if (line.axis !== own.axis || Math.abs(line.pos - own.pos) > tolerance) continue;
      const key = `${line.axis}:${Math.round(line.pos)}`;
      const seen = out.get(key) ?? { ...line, from: own.from, to: own.to };
      out.set(key, {
        ...seen,
        from: Math.min(seen.from, line.from),
        to: Math.max(seen.to, line.to),
      });
    }
  }
  return [...out.values()];
}
