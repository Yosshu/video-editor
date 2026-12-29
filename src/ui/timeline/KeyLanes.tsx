import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  addKeys,
  clearKeys,
  deleteKeys,
  moveKeys,
  stopKeys,
  type KeySelection,
} from '../../app/animationActions';
import { keysValueAt } from '../../core/animation/interpolate';
import { shiftKeysAt } from '../../core/animation/keys';
import { animatedParams, type AnimatedParam, type KeyLane } from '../../core/animation/lanes';
import { framesToSeconds } from '../../core/model/time';
import type { Rational, TimelineObject } from '../../core/model/types';
import { useEditor } from '../../state/store';
import { openContextMenu } from '../../state/ui';
import { t } from '../../i18n';
import { LANE_H } from './geometry';

/** 値の文字の行の高さ（折れ線はその下に描く） */
const TEXT_H = 14;
/** 折れ線の上下の余白（ひし形がはみ出さないように） */
const PAD = 6;
/** 値の文字どうしの最小の間隔（px） */
const LABEL_GAP = 46;

function formatValue({ def }: AnimatedParam, v: number): string {
  const decimals = def.step && def.step < 1 ? Math.min(3, Math.ceil(-Math.log10(def.step))) : 0;
  const f = 10 ** decimals;
  return `${Math.round(v * f) / f}${def.unit ? t(def.unit) : ''}`;
}

function paramName(p: AnimatedParam): string {
  return p.effectLabel ? `${t(p.effectLabel)}：${t(p.def.label)}` : t(p.def.label);
}

const paramsOfLane = (lane: KeyLane): AnimatedParam[] =>
  lane.kind === 'param' ? [lane.param] : lane.params;

const laneName = (lane: KeyLane): string =>
  lane.kind === 'param' ? paramName(lane.param) : t('変化しない値（{0} 項目）', lane.params.length);

/** 再生位置での値 */
function CurrentValue({ obj, param }: { obj: TimelineObject; param: AnimatedParam }) {
  const text = useEditor((s) => {
    const at = Math.min(Math.max(0, s.playhead - obj.start), obj.length - 1);
    return formatValue(param, keysValueAt(param.value.keys, at));
  });
  return <span className="lane-value">{text}</span>;
}

/** 左の見出し（値の名前と、再生位置での値） */
export function KeyLaneHeaders({
  obj,
  lanes,
  onToggleConstants,
}: {
  obj: TimelineObject;
  lanes: KeyLane[];
  onToggleConstants: () => void;
}) {
  return (
    <div className="tl-lane-headers">
      {lanes.map((lane) => (
        <div key={lane.id} className="tl-lane-header" style={{ height: LANE_H }}>
          {lane.kind === 'constant' ? (
            <button
              type="button"
              className="lane-toggle"
              aria-expanded={lane.expanded}
              title={lane.params.map(paramName).join(t('・'))}
              onClick={onToggleConstants}
            >
              {lane.expanded ? '▾' : '▸'} {laneName(lane)}
            </button>
          ) : (
            <>
              <span className="lane-name" title={laneName(lane)}>
                {laneName(lane)}
              </span>
              <CurrentValue obj={obj} param={lane.param} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** 行の中のキーフレーム 1 つ */
interface LaneKey {
  laneId: string;
  at: number;
}

const sameKey = (a: LaneKey, b: LaneKey) => a.laneId === b.laneId && a.at === b.at;
const hasTime = (p: AnimatedParam, at: number) => p.value.keys.some((k) => k.t === at);

/** 動きを付けたオブジェクトの下に出す、値ごとの行。値の変化を線で、キーフレームをひし形で表す */
export function KeyLanes({
  obj,
  lanes,
  ppf,
  fps,
  from,
  to,
  top,
  locked,
  snapTo,
  onSeek,
}: {
  obj: TimelineObject;
  lanes: KeyLane[];
  ppf: number;
  fps: Rational;
  /** 見えている範囲（フレーム） */
  from: number;
  to: number;
  top: number;
  locked: boolean;
  /** 吸着した後のフレーム（シーンの先頭から） */
  snapTo: (frame: number, extraPoints: number[], exclude: number) => number;
  onSeek: (frame: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  /** ドラッグ中の移動量（フレーム） */
  const [shift, setShift] = useState<number | null>(null);
  /** 選んでいるキーフレーム。最後のものにフォーカスを合わせる */
  const [picked, setPicked] = useState<LaneKey[]>([]);

  // 動かした後や元に戻した後は要素が作り直されるので、フォーカスを合わせ直す
  // （フォーカスが外れたままだと、Delete でオブジェクトの方が消えてしまう）
  useLayoutEffect(() => {
    const root = rootRef.current;
    const active = picked.at(-1);
    if (!root || !active || shift !== null) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !root.contains(focused)) return;
    const el = [...root.querySelectorAll<HTMLElement>('.lane-key')].find(
      (k) => k.dataset.lane === active.laneId && Number(k.dataset.at) === active.at,
    );
    (el ?? root).focus({ preventScroll: true });
  }, [picked, shift, obj]);

  // 行の外を操作したら、選択を外す
  useEffect(() => {
    const outside = (e: Event) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || rootRef.current?.contains(el) || el.closest('.context-menu')) return;
      setPicked((p) => (p.length > 0 ? [] : p));
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside);
    };
  }, []);

  /** 選んだキーフレームを、値ごとの時刻にまとめる（まとめた行と 1 つずつの行の重なりも除く） */
  const selectionOf = (keys: LaneKey[]): KeySelection[] => {
    const out: KeySelection[] = [];
    for (const { laneId, at } of keys) {
      const lane = lanes.find((l) => l.id === laneId);
      for (const p of lane ? paramsOfLane(lane) : []) {
        if (!hasTime(p, at)) continue;
        const entry = out.find((s) => s.paramId === p.paramId && s.effectId === p.effectId);
        if (!entry) out.push({ paramId: p.paramId, effectId: p.effectId, times: [at] });
        else if (!entry.times.includes(at)) entry.times.push(at);
      }
    }
    return out;
  };

  const frameAt = (clientX: number) =>
    Math.max(0, Math.round((clientX - rootRef.current!.getBoundingClientRect().left) / ppf));

  const remove = (keys: LaneKey[]) => {
    const selection = selectionOf(keys);
    if (locked || selection.length === 0) return;
    deleteKeys(obj.id, selection);
    // 続けて Delete を押しても、オブジェクトを消してしまわないようにする
    setPicked([]);
    rootRef.current?.focus({ preventScroll: true });
  };

  const startDrag = (e: React.PointerEvent<HTMLElement>, key: LaneKey) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const wasPicked = picked.some((k) => sameKey(k, key));
    // つかんだものを最後に置く（フォーカスを合わせるため）
    const keys = additive || wasPicked ? [...picked.filter((k) => !sameKey(k, key)), key] : [key];
    setPicked(keys);
    const selection = selectionOf(keys);
    // 吸着先：ほかのキーフレーム（一緒に動くものは除く）
    const others = animatedParams(obj).flatMap((p) => {
      const moving = selection.find((s) => s.paramId === p.paramId && s.effectId === p.effectId);
      return p.value.keys.filter((k) => !moving?.times.includes(k.t)).map((k) => obj.start + k.t);
    });
    const min = -Math.min(...keys.map((k) => k.at));
    const max = obj.length - 1 - Math.max(...keys.map((k) => k.at));
    const origin = obj.start + key.at;
    const x0 = e.clientX;
    let d = 0;
    let moved = false;
    // ドラッグ中はひし形の要素が作り直されるので、window で受け取る
    const move = (ev: PointerEvent) => {
      if (locked || (!moved && Math.abs(ev.clientX - x0) < 3)) return;
      moved = true;
      let frame = origin + Math.round((ev.clientX - x0) / ppf);
      // 動かす前の位置には吸着させない（少しだけ動かせるように）
      if (!ev.altKey) frame = snapTo(frame, others, origin);
      d = Math.min(max, Math.max(min, frame - origin));
      setShift(d);
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setShift(null);
      if (!commit) return;
      if (moved) {
        if (d !== 0) moveKeys(obj.id, selection, d);
        setPicked(keys.map((k) => ({ ...k, at: k.at + d })));
        onSeek(origin + d);
      } else if (additive) {
        if (wasPicked) setPicked(keys.filter((k) => !sameKey(k, key)));
      } else {
        setPicked([key]);
        onSeek(origin);
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  /** キーフレームのない所：クリック・ドラッグで再生位置を動かす（選択は外さない） */
  const startSeek = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setPicked([]);
    onSeek(frameAt(e.clientX));
    const move = (ev: PointerEvent) => onSeek(frameAt(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const stopItems = (lane: KeyLane, at: number) => [
    {
      label: t('ここで動きを止める（先のキーフレームを消す）'),
      disabled: locked || !paramsOfLane(lane).some((p) => p.value.keys.some((k) => k.t > at)),
      action: () => stopKeys(obj.id, paramsOfLane(lane), at),
    },
    {
      label: t('「{0}」のキーフレームをすべて削除', laneName(lane)),
      disabled: locked,
      action: () => clearKeys(obj.id, paramsOfLane(lane)),
    },
  ];

  const keyMenu = (e: React.MouseEvent, lane: KeyLane, at: number) => {
    e.preventDefault();
    e.stopPropagation();
    const key = { laneId: lane.id, at };
    const keys = picked.some((k) => sameKey(k, key)) ? picked : [key];
    setPicked(keys);
    openContextMenu(e.clientX, e.clientY, [
      { label: t('この時刻へ移動'), action: () => onSeek(obj.start + at) },
      {
        label: t('同じ時刻のキーフレームをすべて選ぶ'),
        action: () =>
          setPicked(
            lanes
              .filter((l) => paramsOfLane(l).some((p) => hasTime(p, at)))
              .map((l) => ({ laneId: l.id, at })),
          ),
      },
      {
        label:
          keys.length > 1
            ? t('選んだキーフレームを削除（{0} 個）', keys.length)
            : t('キーフレームを削除'),
        shortcut: 'Delete',
        disabled: locked,
        action: () => remove(keys),
      },
      'separator',
      ...stopItems(lane, at),
    ]);
  };

  const laneMenu = (e: React.MouseEvent, lane: KeyLane) => {
    e.preventDefault();
    e.stopPropagation();
    const at = frameAt(e.clientX) - obj.start;
    openContextMenu(e.clientX, e.clientY, [
      {
        label: t('ここにキーフレームを追加'),
        disabled: locked || at < 0 || at >= obj.length,
        action: () => {
          addKeys(obj.id, paramsOfLane(lane), at);
          setPicked([{ laneId: lane.id, at }]);
          onSeek(obj.start + at);
        },
      },
      'separator',
      ...stopItems(lane, at),
    ]);
  };

  /** ドラッグ中は、動かした後の状態を見せる */
  const moving = shift === null ? [] : selectionOf(picked);
  const shown = (p: AnimatedParam): AnimatedParam => {
    const s = moving.find((m) => m.paramId === p.paramId && m.effectId === p.effectId);
    return s && shift ? { ...p, value: shiftKeysAt(p.value, s.times, shift) } : p;
  };

  const first = Math.max(0, Math.floor(from) - obj.start);
  const last = Math.min(obj.length, Math.ceil(to) - obj.start);

  return (
    <div
      ref={rootRef}
      className="tl-lanes"
      data-testid="key-lanes"
      style={{ top, height: lanes.length * LANE_H }}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        e.preventDefault();
        e.stopPropagation();
        remove(picked);
      }}
    >
      {lanes.map((lane) => {
        const params = paramsOfLane(lane).map(shown);
        const single = lane.kind === 'param' ? params[0] : null;
        const times = [...new Set(params.flatMap((p) => p.value.keys.map((k) => k.t)))]
          .filter((k) => k >= first && k <= last && k < obj.length)
          .sort((a, b) => a - b);
        const values = single ? single.value.keys.map((k) => k.v) : [0];
        const min = Math.min(...values);
        const max = Math.max(...values);
        const yTop = TEXT_H + PAD;
        const yBottom = LANE_H - PAD;
        const yOf = (v: number) =>
          max === min
            ? (yTop + yBottom) / 2
            : Math.min(
                LANE_H - 2,
                Math.max(TEXT_H, yBottom - ((v - min) / (max - min)) * (yBottom - yTop)),
              );
        const valueAtFrame = (f: number) => (single ? keysValueAt(single.value.keys, f) : 0);
        const points: string[] = [];
        if (last > first) {
          const step = Math.max(1, 3 / ppf);
          const frames = [...times, last];
          for (let f = first; f < last; f += step) frames.push(Math.round(f));
          for (const f of [...new Set(frames)].sort((a, b) => a - b))
            points.push(`${(obj.start + f) * ppf},${yOf(valueAtFrame(f))}`);
        }
        let labelEnd = -Infinity;
        return (
          <div
            key={lane.id}
            className="tl-lane"
            style={{ height: LANE_H }}
            data-lane={lane.id}
            onPointerDown={startSeek}
            onContextMenu={(e) => laneMenu(e, lane)}
          >
            <span
              className="lane-range"
              style={{ left: obj.start * ppf, width: obj.length * ppf }}
            />
            <svg className="lane-line" aria-hidden="true">
              <polyline points={points.join(' ')} className={single ? '' : 'constant'} />
            </svg>
            {times.map((at) => {
              const x = (obj.start + at) * ppf;
              const text = single ? formatValue(single, valueAtFrame(at)) : '';
              const labelled = single !== null && x - labelEnd >= LABEL_GAP;
              if (labelled) labelEnd = x;
              const seconds = Math.round(framesToSeconds(at, fps) * 100) / 100;
              // ドラッグ中は、動かす前の時刻で選択を調べる
              const key = { laneId: lane.id, at: at - (shift ?? 0) };
              const isPicked = picked.some((k) => sameKey(k, key));
              return (
                <span key={at}>
                  {labelled && (
                    <span className="lane-label" style={{ left: x }}>
                      {text}
                    </span>
                  )}
                  <span
                    className={`lane-key ${isPicked ? 'picked' : ''} ${isPicked && shift !== null ? 'moving' : ''}`}
                    aria-pressed={isPicked}
                    role="button"
                    tabIndex={-1}
                    data-lane={lane.id}
                    data-at={at}
                    aria-label={
                      text
                        ? t('{0} 秒の{1}：{2}', seconds, laneName(lane), text)
                        : t('{0} 秒の{1}', seconds, laneName(lane))
                    }
                    title={`${laneName(lane)}${text ? `：${text}` : ''}\n${t('ドラッグで時刻を変更、Shift を押しながらクリックで複数選択、Delete で削除')}`}
                    style={{ left: x, top: yOf(valueAtFrame(at)) }}
                    onPointerDown={(e) => startDrag(e, { laneId: lane.id, at })}
                    onContextMenu={(e) => keyMenu(e, lane, at)}
                  />
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
