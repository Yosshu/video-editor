import type { ResolvedParams } from '../evaluate/evaluate';

/** 素材の四辺を切り落とす割合（素材の幅・高さに対して 0〜1） */
export interface Trim {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type TrimSide = keyof Trim;

/** トリミングのパラメータの ID（値は %） */
export const TRIM_PARAM: Record<TrimSide, string> = {
  left: 'trimLeft',
  top: 'trimTop',
  right: 'trimRight',
  bottom: 'trimBottom',
};

/** パラメータ ID がトリミングのものなら、その辺 */
export function trimSideOf(paramId: string): TrimSide | undefined {
  return (Object.keys(TRIM_PARAM) as TrimSide[]).find((side) => TRIM_PARAM[side] === paramId);
}

/** トリミングしても残す割合 */
export const MIN_TRIM_REMAIN = 0.01;

const OPPOSITE: Record<TrimSide, TrimSide> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

/** パラメータからトリミングの割合を求める（切りすぎて何も残らないことがないように収める） */
export function trimOf(p: ResolvedParams): Trim {
  const read = (side: TrimSide) => {
    const v = Number(p[TRIM_PARAM[side]] ?? 0) / 100;
    return Number.isFinite(v) ? Math.min(1 - MIN_TRIM_REMAIN, Math.max(0, v)) : 0;
  };
  const left = read('left');
  const top = read('top');
  return {
    left,
    top,
    right: Math.min(read('right'), 1 - MIN_TRIM_REMAIN - left),
    bottom: Math.min(read('bottom'), 1 - MIN_TRIM_REMAIN - top),
  };
}

export function isTrimmed(t: Trim): boolean {
  return t.left > 0 || t.top > 0 || t.right > 0 || t.bottom > 0;
}

/** 辺 side を delta だけ余分に切る（負なら戻す） */
export function trimSideBy(t: Trim, side: TrimSide, delta: number): Trim {
  const max = 1 - MIN_TRIM_REMAIN - t[OPPOSITE[side]];
  return { ...t, [side]: Math.min(max, Math.max(0, t[side] + delta)) };
}

/** 残す範囲の大きさを保ったまま、素材の中で動かす（dx・dy は中身を右・下へ動かす量） */
export function panTrim(t: Trim, dx: number, dy: number): Trim {
  const mx = Math.min(t.left, Math.max(-t.right, dx));
  const my = Math.min(t.top, Math.max(-t.bottom, dy));
  return {
    left: t.left - mx,
    right: t.right + mx,
    top: t.top - my,
    bottom: t.bottom + my,
  };
}

/** つまみの位置。hx は左 -1・中央 0・右 1、hy は上 -1・中央 0・下 1（回転する前の向き） */
export interface HandleDir {
  hx: -1 | 0 | 1;
  hy: -1 | 0 | 1;
}

/** テキストの揃えの値から、座標の点の場所を求める（選んでいなければ中央） */
export function anchorDir(anchor: unknown): HandleDir {
  const a = String(anchor ?? '').toLowerCase();
  return {
    hx: a.endsWith('left') ? -1 : a.endsWith('right') ? 1 : 0,
    hy: a.startsWith('top') ? -1 : a.startsWith('bottom') ? 1 : 0,
  };
}

/** 座標の点から見た、枠の中心の位置（width・height は拡大率をかけた後の大きさ） */
export function centerFromAnchor(
  { hx, hy }: HandleDir,
  width: number,
  height: number,
  rotation: { x: number; y: number; z: number },
): [number, number, number] {
  const x = (-hx * width) / 2;
  // 描画と同じ順（X → Y → Z 軸）に回す
  const [y, z] = rotate((-hy * height) / 2, 0, rotation.x);
  const [zy, xy] = rotate(z, x, rotation.y);
  const [rx, ry] = rotate(xy, y, rotation.z);
  return [rx, ry, zy];
}

/** 表示しているオブジェクトの枠（拡大率をかけた後の大きさ） */
export interface Box {
  width: number;
  height: number;
  /** 度、時計回り */
  rotation: number;
}

export function rotate(x: number, y: number, degrees: number): [number, number] {
  const r = (degrees * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}

/**
 * つまみを (dx, dy) だけ動かしたときの、幅・高さの倍率。
 * 角は縦横比を保ち、上下左右はその向きだけ変える。fromCenter なら中心を固定して両側に伸縮する
 */
export function resizeFactors(
  box: Box,
  { hx, hy }: HandleDir,
  dx: number,
  dy: number,
  fromCenter: boolean,
): { fx: number; fy: number } {
  const [lx, ly] = rotate(dx, dy, -box.rotation);
  // 固定する点からつまみまでのベクトル
  const reach = fromCenter ? 0.5 : 1;
  const vx = hx * box.width * reach;
  const vy = hy * box.height * reach;
  const len = vx * vx + vy * vy;
  if (len === 0) return { fx: 1, fy: 1 };
  const f = Math.max(0, ((vx + lx) * vx + (vy + ly) * vy) / len);
  return { fx: hx === 0 ? 1 : f, fy: hy === 0 ? 1 : f };
}

/**
 * 枠の大きさを from から to に変えても、つまみの反対側が動かないようにするための中心の移動量。
 * 向きに座標の点の場所を足すと、中心ではなく座標の点の移動量になる
 */
export function anchorShift(
  from: Box,
  to: Pick<Box, 'width' | 'height'>,
  { hx, hy }: { hx: number; hy: number },
): [number, number] {
  return rotate(
    (hx * (to.width - from.width)) / 2,
    (hy * (to.height - from.height)) / 2,
    from.rotation,
  );
}

/** つまみの向きに合うカーソル */
export function handleCursor({ hx, hy }: HandleDir, rotation: number): string {
  const angle = (Math.atan2(hy, hx) * 180) / Math.PI + rotation;
  const i = ((Math.round(angle / 45) % 4) + 4) % 4;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][i];
}
