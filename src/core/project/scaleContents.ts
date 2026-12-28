import { isAnimated, isExpression } from '../animation/interpolate';
import { getEffectDef } from '../effects/definitions';
import type { Ease, ParamMap, ParamValue, Project, Scene, TimelineObject } from '../model/types';
import { getObjectDef } from '../objects/definitions';
import type { ParamDef } from '../params/defs';
import { clampNumber } from '../params/defs';
import { covers } from './crop';

/** 画面と同じ大きさで描かれる種類。画面と一緒に大きさが変わるので、拡大率は変えない */
const SCREEN_SIZED = ['solid', 'scene', 'framebuffer'];

/** 端数で値が読みにくくならないよう、0.01 単位にそろえる */
const round = (v: number) => Math.round(v * 100) / 100;

const scaleEase = (ease: Ease | undefined, f: number): Ease | undefined =>
  typeof ease === 'object' && 'amount' in ease && ease.amount !== undefined
    ? { ...ease, amount: round(ease.amount * f) }
    : ease;

/** params[id] を f 倍する（キーフレームの値も）。式で決めているときは変えられないので false */
function scaleParam(params: ParamMap, defs: ParamDef[], id: string, f: number): boolean {
  const def = defs.find((d) => d.id === id);
  if (def?.kind !== 'number') return true;
  const value: ParamValue | undefined = params[id];
  if (isExpression(value)) return false;
  const scaled = (v: number) => clampNumber(def, round(v * f));
  if (isAnimated(value)) {
    params[id] = {
      ...value,
      keys: value.keys.map((k) => {
        const ease = scaleEase(k.ease, f);
        return { ...k, v: scaled(k.v), ...(ease !== undefined ? { ease } : {}) };
      }),
    };
    return true;
  }
  const before = typeof value === 'number' ? value : def.default;
  const after = scaled(before);
  // 既定値のまま変わらないもの（0 など）は、書き足さない
  if (after !== before) params[id] = after;
  return true;
}

/** f 倍するパラメータ */
function targets(obj: TimelineObject, underCamera: boolean): string[] {
  switch (obj.type) {
    // 中のオブジェクトの側を拡大・縮小するので、グループは位置だけ
    case 'group':
      return ['x', 'y'];
    case 'camera':
      return ['eyeX', 'eyeY', 'eyeZ', 'targetX', 'targetY', 'targetZ', 'zoom'];
    case 'partialFilter':
      return ['x', 'y', 'width', 'height', 'feather'];
    default:
      return [
        'x',
        'y',
        ...(SCREEN_SIZED.includes(obj.type) ? [] : ['scale']),
        // カメラで撮るときは、空間ごと同じ割合で変える
        ...(underCamera ? ['z'] : []),
      ];
  }
}

function scaleScene(scene: Scene, f: number): number {
  const cameras = scene.objects.filter((o) => o.type === 'camera');
  let skipped = 0;
  for (const obj of scene.objects) {
    const defs = getObjectDef(obj.type).params;
    const ids = targets(
      obj,
      cameras.some((c) => covers(c, obj)),
    );
    let ok = ids.map((id) => scaleParam(obj.params, defs, id, f)).every(Boolean);
    // 拡大率を変えないものは、エフェクトの長さ（ぼかしの幅など）も画面に合わせる
    const resized = ids.includes('scale') && defs.some((d) => d.id === 'scale');
    if (!resized) {
      for (const effect of obj.effects) {
        const effectDefs = getEffectDef(effect.type)?.params ?? [];
        for (const def of effectDefs) {
          if (def.kind !== 'number' || def.unit !== 'px') continue;
          ok = scaleParam(effect.params, effectDefs, def.id, f) && ok;
        }
      }
    }
    if (!ok) skipped++;
  }
  return skipped;
}

/**
 * 解像度を変えたとき、中身も画面の中央を基準に拡大・縮小する。比率が変わるときは、はみ出さない方に合わせる。
 * project をその場で書き換える。戻り値は、式で決めているので変えられなかったオブジェクトの数
 */
export function scaleProjectContents(
  project: Project,
  from: { width: number; height: number },
  to: { width: number; height: number },
): number {
  const f = Math.min(to.width / from.width, to.height / from.height);
  if (!Number.isFinite(f) || f <= 0 || f === 1) return 0;
  return project.scenes.reduce((n, scene) => n + scaleScene(scene, f), 0);
}
