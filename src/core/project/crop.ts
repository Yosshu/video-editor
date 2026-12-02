import { isAnimated, isExpression } from '../animation/interpolate';
import type { ParamValue, Scene, TimelineObject } from '../model/types';
import { findParamDef } from '../objects/definitions';
import { rangesOverlap } from '../timeline/ops';

/** 画面の範囲（シーン座標。中心と大きさ） */
export interface CropRect {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

/** 書き出しで使えるよう偶数にそろえ、16〜8192 px に収める */
export function cropSize(value: number): number {
  return Math.min(8192, Math.max(16, Math.round(value / 2) * 2));
}

/** 制御オブジェクト（グループ・カメラ）が、そのオブジェクトにかかる時間があるか */
function covers(control: TimelineObject, obj: TimelineObject): boolean {
  const range = Number(control.params.range ?? 0);
  return (
    obj.layer > control.layer &&
    (range <= 0 || obj.layer <= control.layer + range) &&
    rangesOverlap(control.start, control.length, obj.start, obj.length)
  );
}

/** 値を d だけずらす（式はずらせないので false を返す） */
function shiftValue(obj: TimelineObject, id: string, d: number): boolean {
  const value: ParamValue | undefined = obj.params[id];
  if (isExpression(value)) return false;
  if (isAnimated(value)) {
    obj.params[id] = { ...value, keys: value.keys.map((k) => ({ ...k, v: k.v + d })) };
    return true;
  }
  const def = findParamDef(obj.type, id);
  const base = typeof value === 'number' ? value : def?.kind === 'number' ? def.default : 0;
  obj.params[id] = base + d;
  return true;
}

/**
 * 画面の範囲を rect に変えたとき、見えていたものが同じ場所に見えるようにシーンの中身をずらす
 * （rect の中心が新しい画面の中心になる）。scene をその場で書き換える。
 * - グループ制御・カメラ制御がかかるオブジェクトはずらさず、制御オブジェクトの側をずらす
 * - カメラ制御は、視点と注視点を rect の中心へ動かす
 * 戻り値は、位置が式なのでずらせなかったオブジェクトの数
 */
export function shiftSceneForCrop(scene: Scene, rect: CropRect): number {
  const dx = -rect.cx;
  const dy = -rect.cy;
  if (dx === 0 && dy === 0) return 0;
  const controls = scene.objects.filter((o) => o.type === 'group' || o.type === 'camera');
  let skipped = 0;
  for (const obj of scene.objects) {
    // ほかの制御オブジェクトがかかっているものは、そちらをずらせば一緒に動く
    if (controls.some((c) => c !== obj && covers(c, obj))) continue;
    if (obj.type === 'camera') {
      const ok = [
        shiftValue(obj, 'eyeX', -dx),
        shiftValue(obj, 'targetX', -dx),
        shiftValue(obj, 'eyeY', -dy),
        shiftValue(obj, 'targetY', -dy),
      ];
      if (ok.includes(false)) skipped++;
      continue;
    }
    if (!findParamDef(obj.type, 'x') || !findParamDef(obj.type, 'y')) continue;
    const okX = shiftValue(obj, 'x', dx);
    const okY = shiftValue(obj, 'y', dy);
    if (!okX || !okY) skipped++;
  }
  return skipped;
}
