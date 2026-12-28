import { getEffectDef } from '../effects/definitions';
import type { Animated, ParamMap, TimelineObject } from '../model/types';
import { getObjectDef } from '../objects/definitions';
import type { NumberParamDef, ParamDef } from '../params/defs';
import { isAnimated, normalizeKeys } from './interpolate';

/** 動きの付いた値の場所（effectId があればエフェクトの値） */
export interface KeyTarget {
  paramId: string;
  effectId?: string;
}

export interface AnimatedParam extends KeyTarget {
  def: NumberParamDef;
  /** エフェクトの値なら、エフェクトの名前（日本語。表示するときに訳す） */
  effectLabel?: string;
  /** キーフレームは時刻順 */
  value: Animated;
}

/** タイムラインで、動きを付けたオブジェクトの下に出す行 */
export type KeyLane =
  | { kind: 'param'; id: string; param: AnimatedParam }
  /** 値が変わらないものをまとめた行 */
  | { kind: 'constant'; id: 'constant'; params: AnimatedParam[]; expanded: boolean };

/** 値が変わらないものがこの数以上あれば、1 行にまとめる */
const GROUP_CONSTANTS = 3;

function collect(
  defs: ParamDef[],
  params: ParamMap,
  extra: { effectId?: string; effectLabel?: string },
): AnimatedParam[] {
  return defs.flatMap((def) => {
    const value = params[def.id];
    if (def.kind !== 'number' || !isAnimated(value) || value.keys.length === 0) return [];
    return [
      { paramId: def.id, def, value: { ...value, keys: normalizeKeys(value.keys) }, ...extra },
    ];
  });
}

/** オブジェクトとエフェクトの、キーフレームのある値 */
export function animatedParams(obj: Pick<TimelineObject, 'type' | 'params' | 'effects'>) {
  return [
    ...collect(getObjectDef(obj.type).params, obj.params, {}),
    ...obj.effects.flatMap((e) => {
      const def = getEffectDef(e.type);
      return def ? collect(def.params, e.params, { effectId: e.id, effectLabel: def.label }) : [];
    }),
  ];
}

/** どのキーフレームでも同じ値か（揺れなどの特殊な変化は、同じ値の間でも動くことがある） */
export function isConstant(value: Animated): boolean {
  return value.keys.every((k) => k.v === value.keys[0].v && typeof k.ease !== 'object');
}

const laneId = (p: AnimatedParam) => `${p.effectId ?? ''}:${p.paramId}`;

/** 表示する行。値が変わらないものが多いときは、変わるものが埋もれないように 1 行にまとめる */
export function keyLanes(
  obj: Pick<TimelineObject, 'type' | 'params' | 'effects'>,
  expanded: boolean,
): KeyLane[] {
  const all = animatedParams(obj);
  const lane = (param: AnimatedParam): KeyLane => ({ kind: 'param', id: laneId(param), param });
  const constants = all.filter((p) => isConstant(p.value));
  if (constants.length < GROUP_CONSTANTS) return all.map(lane);
  return [
    ...all.filter((p) => !isConstant(p.value)).map(lane),
    { kind: 'constant', id: 'constant', params: constants, expanded },
    ...(expanded ? constants.map(lane) : []),
  ];
}
