import type { AssetKind } from '../model/types';

/**
 * パラメータ定義。
 * 設定パネルの入力欄、保存形式の既定値、アニメーションの可否はすべてこの定義から決まる。
 */

interface ParamDefBase {
  id: string;
  label: string;
  /** 設定パネルでの見出し */
  group?: string;
  /** 他のパラメータの値によって表示を切り替える */
  visibleIf?: (values: Record<string, unknown>) => boolean;
}

export interface NumberParamDef extends ParamDefBase {
  kind: 'number';
  default: number;
  min?: number;
  max?: number;
  /** スライダーで操作する範囲（入力欄では min/max まで入力できる） */
  sliderMin?: number;
  sliderMax?: number;
  step?: number;
  unit?: string;
  /** キーフレームで変化させられるか */
  animatable?: boolean;
}

export interface ColorParamDef extends ParamDefBase {
  kind: 'color';
  default: string;
}

export interface TextParamDef extends ParamDefBase {
  kind: 'text';
  default: string;
  multiline?: boolean;
  /** プログラムのコード（等幅の大きな入力欄にする） */
  code?: boolean;
  /** 一部の文字の書式を変えるタグ（<b> など）を使える */
  tags?: boolean;
}

export interface FontParamDef extends ParamDefBase {
  kind: 'font';
  default: string;
}

export interface SelectParamDef extends ParamDefBase {
  kind: 'select';
  default: string;
  options: { value: string; label: string }[];
  /** grid なら、3 × 3 のボタンで選ぶ（選択肢は左上から順。どれでもない値は中央として見せる） */
  layout?: 'grid';
}

/** 同じプロジェクト内のシーンを選ぶ（値はシーン ID） */
export interface SceneParamDef extends ParamDefBase {
  kind: 'scene';
  default: string;
}

/** プロジェクトの素材を選ぶ（値は素材 ID。LUT など） */
export interface AssetParamDef extends ParamDefBase {
  kind: 'asset';
  default: string;
  assetKind: AssetKind;
}

export interface BoolParamDef extends ParamDefBase {
  kind: 'boolean';
  default: boolean;
}

export type ParamDef =
  | NumberParamDef
  | ColorParamDef
  | TextParamDef
  | FontParamDef
  | SelectParamDef
  | SceneParamDef
  | AssetParamDef
  | BoolParamDef;

export type ResolvedValue = number | string | boolean;

export function clampNumber(def: NumberParamDef, value: number): number {
  let v = value;
  if (def.min !== undefined) v = Math.max(def.min, v);
  if (def.max !== undefined) v = Math.min(def.max, v);
  return v;
}

/**
 * スライダーを矢印キーで動かすときの 1 回分。
 * ↑ ↓ は 1、← → はパラメータごとの刻み（0.1 より細かいものは、押す回数が多くなりすぎるので 0.1）
 */
export function arrowStep(def: NumberParamDef, fine: boolean): number {
  return Math.max(def.step ?? 1, fine ? 0.1 : 1);
}
