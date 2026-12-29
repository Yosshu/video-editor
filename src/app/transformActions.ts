import { isAnimated, isExpression } from '../core/animation/interpolate';
import { setValueAt, shiftedValue } from '../core/animation/keys';
import { resolveParams, type ResolvedParams } from '../core/evaluate/evaluate';
import type { TimelineObject } from '../core/model/types';
import { findParamDef } from '../core/objects/definitions';
import {
  anchorShift,
  panTrim,
  resizeFactors,
  rotate,
  TRIM_PARAM,
  trimOf,
  trimSideBy,
  type HandleDir,
  type Trim,
  type TrimSide,
} from '../core/objects/geometry';
import { clampNumber } from '../core/params/defs';
import type { ComposedItem } from '../engine/compose';
import { commit, currentScene, getState } from '../state/store';
import { t } from '../i18n';
import { localFrameOf } from './animationActions';

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const roundShift = ([x, y]: [number, number], digits: number): [number, number] => [
  round(x, digits),
  round(y, digits),
];
/** 保存する桁数（0.01%）にそろえる。位置のずれも、そろえた後の値から求める */
const roundTrim = (trim: Trim): Trim => ({
  left: round(trim.left, 4),
  top: round(trim.top, 4),
  right: round(trim.right, 4),
  bottom: round(trim.bottom, 4),
});

function paramsAt(obj: TimelineObject): ResolvedParams {
  const state = getState();
  const local = localFrameOf(obj);
  return resolveParams(obj, local, {
    fps: state.project.settings.fps,
    scene: currentScene(state),
    sceneFrame: obj.start + local,
  });
}

/**
 * start（操作を始めたときのオブジェクト）を基準に、values の値と位置のずれ shift をまとめて反映する。
 * アニメーション中の値は再生位置にキーを打ち、位置のずれは動き全体（すべてのキー）にかける
 */
function commitTransform(
  start: TimelineObject,
  at: number,
  label: string,
  values: Record<string, number>,
  shift: [number, number],
): void {
  const { sceneId } = getState();
  commit(
    label,
    (draft) => {
      const o = draft.scenes.find((s) => s.id === sceneId)?.objects.find((x) => x.id === start.id);
      if (!o) return;
      for (const [id, v] of Object.entries(values)) {
        const def = findParamDef(start.type, id);
        o.params[id] = setValueAt(
          start.params[id],
          at,
          def?.kind === 'number' ? clampNumber(def, v) : v,
        );
      }
      (['x', 'y'] as const).forEach((id, i) => {
        const before = start.params[id];
        const next = shift[i] === 0 ? before : shiftedValue(before, shift[i], 0);
        if (next === undefined) delete o.params[id];
        else if (next !== null) o.params[id] = next;
      });
    },
    { mergeKey: `transform:${start.id}` },
  );
}

/** 画面上で (dx, dy) だけ動かす。続けて動かした分は 1 つの操作にまとめる */
export function nudgeObjects(items: ComposedItem[], dx: number, dy: number): void {
  const state = getState();
  const { sceneId, playhead } = state;
  const objects = currentScene(state).objects;
  commit(
    t('位置の調整'),
    (draft) => {
      const scene = draft.scenes.find((s) => s.id === sceneId);
      for (const item of items) {
        const start = objects.find((o) => o.id === item.objectId);
        const o = scene?.objects.find((x) => x.id === item.objectId);
        if (!start || !o) continue;
        const p = paramsAt(start);
        // グループ制御で拡大・回転しているときは、移動量をオブジェクト自身の座標に直す
        const own = rotate(dx, dy, -item.outer.rotation);
        (['x', 'y'] as const).forEach((id, i) => {
          const shift = round(own[i] / (item.outer.scale || 1), 2);
          // 式で決めている位置は変えない
          if (shift === 0 || isExpression(start.params[id])) return;
          o.params[id] = setValueAt(
            start.params[id],
            localFrameOf(start),
            round(Number(p[id]) + shift, 2),
          );
        });
      }
    },
    { mergeKey: `nudge:${playhead}:${items.map((i) => i.objectId).join(',')}` },
  );
}

function trimValues(trim: Trim): Record<string, number> {
  return Object.fromEntries(
    (Object.keys(TRIM_PARAM) as TrimSide[]).map((side) => [
      TRIM_PARAM[side],
      round(trim[side] * 100, 2),
    ]),
  );
}

export interface HandleDrag {
  /** 位置をずらせず、座標の点を固定したまま大きさが変わるか */
  fixed: boolean;
  /** 大きさを変える。step なら切りのよい値にそろえ、fromCenter なら中心を固定する */
  resize(dx: number, dy: number, options: { step: boolean; fromCenter: boolean }): void;
  /** つまみの側の辺を切る（内側へ動かすと切れ、外側へ動かすと戻る） */
  trim(dx: number, dy: number): void;
  /** 残す範囲はそのまま、中身を動かす */
  pan(dx: number, dy: number): void;
}

/**
 * プレビューのつまみのドラッグを始める。戻り値の各関数には、始めた位置からの移動量（画面＝シーン座標）を渡す。
 * 値はいつも始めたときの状態から計算するので、行き来しても誤差がたまらない
 */
export function startHandleDrag(item: ComposedItem, dir: HandleDir): HandleDrag | null {
  const start = currentScene().objects.find((o) => o.id === item.objectId);
  if (!start) return null;
  const at = localFrameOf(start);
  const p = paramsAt(start);
  const { draw } = item;
  const scale = Number(p.scale) / 100;
  const sx = scale * (Number(p.scaleX) / 100);
  const sy = scale * (Number(p.scaleY) / 100);
  // グループ制御などで画面上ではさらに拡大・回転しているので、移動量をオブジェクト自身の座標に直す
  const outerScale = Math.abs(sx) > 1e-6 ? Math.abs(draw.scaleX / sx) || 1 : 1;
  const outerRotation = draw.rotation - Number(p.rotation);
  const toOwn = (dx: number, dy: number): [number, number] => {
    const [x, y] = rotate(dx, dy, -outerRotation);
    return [x / outerScale, y / outerScale];
  };
  const box = {
    width: draw.width * Math.abs(sx),
    height: draw.height * Math.abs(sy),
    rotation: Number(p.rotation),
  };
  const trim = trimOf(p);
  const flipX = p.flipH ? -1 : 1;
  const flipY = p.flipV ? -1 : 1;
  /** 切る前の大きさ（表示の大きさ） */
  const fullW = box.width / (1 - trim.left - trim.right);
  const fullH = box.height / (1 - trim.top - trim.bottom);
  /** 座標の点の場所（テキスト以外は中心） */
  const anchor = item.anchor ?? { hx: 0, hy: 0 };
  const positionFixed = isExpression(start.params.x) || isExpression(start.params.y);

  // 大きさがアニメーションしているときに位置もずらすと、ほかの時刻の見え方まで変わるので、座標の点を固定する
  const corner = dir.hx !== 0 && dir.hy !== 0;
  const sized = findParamDef(start.type, 'width') !== undefined;
  const ids = corner
    ? ['scale']
    : dir.hx !== 0
      ? [sized ? 'width' : 'scaleX']
      : [sized ? 'height' : 'scaleY'];
  const id = ids[0];
  const fixed = positionFixed || isAnimated(start.params[id]);

  return {
    fixed,
    resize(dx, dy, { step, fromCenter }) {
      const centered = fromCenter || fixed;
      const { fx, fy } = resizeFactors(box, dir, ...toOwn(dx, dy), centered);
      const f = corner || dir.hx !== 0 ? fx : fy;
      const def = findParamDef(start.type, id);
      const clamp = (v: number) => (def?.kind === 'number' ? clampNumber(def, v) : v);
      const before = Number(p[id]);
      let value: number;
      /** 丸めた後の、実際の倍率 */
      let actual: number;
      if (!corner && sized) {
        // 図形などは、縁取りや角の丸みがゆがまないよう、倍率ではなく幅・高さを変える
        const drawn = dir.hx !== 0 ? draw.width : draw.height;
        const pad = drawn - before;
        const unit = step ? 10 : 1;
        value = clamp(Math.max(1, Math.round((drawn * f - pad) / unit) * unit));
        actual = (value + pad) / drawn;
      } else {
        const raw = before * f;
        value = clamp(Math.max(1, step ? Math.round(raw / 10) * 10 : round(raw, corner ? 1 : 2)));
        actual = before > 0 ? value / before : 1;
      }
      const to = {
        width: box.width * (dir.hx === 0 ? 1 : actual),
        height: box.height * (dir.hy === 0 ? 1 : actual),
      };
      commitTransform(
        start,
        at,
        t('大きさの変更'),
        { [id]: value },
        fixed
          ? [0, 0]
          : roundShift(
              anchorShift(box, to, {
                hx: (centered ? 0 : dir.hx) + anchor.hx,
                hy: (centered ? 0 : dir.hy) + anchor.hy,
              }),
              1,
            ),
      );
    },

    trim(dx, dy) {
      const [lx, ly] = rotate(...toOwn(dx, dy), -box.rotation);
      let next = trim;
      if (dir.hx !== 0 && fullW > 0) {
        const side = dir.hx * flipX > 0 ? 'right' : 'left';
        next = trimSideBy(next, side, (-dir.hx * lx) / fullW);
      }
      if (dir.hy !== 0 && fullH > 0) {
        const side = dir.hy * flipY > 0 ? 'bottom' : 'top';
        next = trimSideBy(next, side, (-dir.hy * ly) / fullH);
      }
      next = roundTrim(next);
      const to = {
        width: fullW * (1 - next.left - next.right),
        height: fullH * (1 - next.top - next.bottom),
      };
      commitTransform(
        start,
        at,
        t('トリミング'),
        trimValues(next),
        roundShift(anchorShift(box, to, dir), 2),
      );
    },

    pan(dx, dy) {
      const [lx, ly] = rotate(...toOwn(dx, dy), -box.rotation);
      const next = panTrim(trim, (lx / fullW) * flipX, (ly / fullH) * flipY);
      commitTransform(start, at, t('トリミング'), trimValues(next), [0, 0]);
    },
  };
}

/** 素材の切る前の大きさに、拡大率をかけたもの（オブジェクト自身の座標。左右・上下反転なら負） */
function fullSize(obj: TimelineObject, p: ResolvedParams): [number, number] {
  const asset = getState().project.assets.find((a) => a.id === obj.assetId);
  const scale = Number(p.scale) / 100;
  return [
    (asset?.width ?? 0) * scale * (Number(p.scaleX) / 100) * (p.flipH ? -1 : 1),
    (asset?.height ?? 0) * scale * (Number(p.scaleY) / 100) * (p.flipV ? -1 : 1),
  ];
}

/** トリミングの割合を変える（残った部分が画面の同じ場所に見えるよう、位置もずらす） */
export function setTrim(objectId: string, patch: Partial<Trim>): void {
  const obj = currentScene().objects.find((o) => o.id === objectId);
  if (!obj) return;
  const p = paramsAt(obj);
  const before = trimOf(p);
  let next = before;
  for (const [side, v] of Object.entries(patch) as [TrimSide, number][]) {
    next = trimSideBy(next, side, v - next[side]);
  }
  next = roundTrim(next);
  const [w, h] = fullSize(obj, p);
  const shift = rotate(
    ((next.left - next.right - before.left + before.right) / 2) * w,
    ((next.top - next.bottom - before.top + before.bottom) / 2) * h,
    Number(p.rotation),
  );
  commitTransform(obj, localFrameOf(obj), t('トリミング'), trimValues(next), roundShift(shift, 2));
}

export function resetTrim(objectId: string): void {
  setTrim(objectId, { left: 0, top: 0, right: 0, bottom: 0 });
}
