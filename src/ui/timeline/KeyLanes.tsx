import { useLayoutEffect, useRef, useState } from 'react';
import { addKeys, deleteKeys, moveKeys, stopAnimation } from '../../app/animationActions';
import { keysValueAt } from '../../core/animation/interpolate';
import { moveMidpoint } from '../../core/animation/keys';
import {
  animatedParams,
  type AnimatedParam,
  type KeyLane,
  type KeyTarget,
} from '../../core/animation/lanes';
import { framesToSeconds } from '../../core/model/time';
import type { Animated, Rational, TimelineObject } from '../../core/model/types';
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

interface Drag {
  laneId: string;
  from: number;
  to: number;
  /** Shift を押していれば、同じ時刻のほかの値も一緒に動かす */
  all: boolean;
}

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
  onSeek: (frame: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** 選んでいるキーフレーム（Delete の対象） */
  const [picked, setPicked] = useState<{ laneId: string; at: number } | null>(null);

  // 動かした後は要素が作り直されるので、選んでいるものにフォーカスを合わせ直す
  useLayoutEffect(() => {
    if (!picked || drag) return;
    const el = [...(rootRef.current?.querySelectorAll<HTMLElement>('.lane-key') ?? [])].find(
      (k) => k.dataset.lane === picked.laneId && Number(k.dataset.at) === picked.at,
    );
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
  }, [picked, drag]);

  const frameAt = (clientX: number) =>
    Math.max(0, Math.round((clientX - rootRef.current!.getBoundingClientRect().left) / ppf));
  const clampLocal = (local: number) => Math.min(obj.length - 1, Math.max(0, local));

  const remove = (lane: KeyLane, at: number) => {
    if (locked) return;
    deleteKeys(
      obj.id,
      paramsOfLane(lane).filter((p) => hasTime(p, at)),
      at,
    );
    // 続けて Delete を押しても、オブジェクトを消してしまわないようにする
    setPicked(null);
    rootRef.current?.focus({ preventScroll: true });
  };

  const startDrag = (e: React.PointerEvent<HTMLElement>, lane: KeyLane, at: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const x0 = e.clientX;
    let next = at;
    let moved = false;
    let all = e.shiftKey;
    // ドラッグ中はひし形の要素が作り直されるので、window で受け取る
    const move = (ev: PointerEvent) => {
      if (locked || (!moved && Math.abs(ev.clientX - x0) < 3)) return;
      moved = true;
      all = ev.shiftKey;
      next = clampLocal(at + Math.round((ev.clientX - x0) / ppf));
      setDrag({ laneId: lane.id, from: at, to: next, all });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setDrag(null);
      if (!commit) return;
      if (moved && next !== at) {
        const targets: KeyTarget[] = all ? animatedParams(obj) : paramsOfLane(lane);
        moveKeys(obj.id, targets, at, next);
      }
      setPicked({ laneId: lane.id, at: next });
      onSeek(obj.start + next);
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
    setPicked(null);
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

  const stopItem = (lane: KeyLane) => ({
    label: t('動きをやめる（今の値に固定）'),
    disabled: locked,
    action: () => stopAnimation(obj.id, paramsOfLane(lane)),
  });

  const keyMenu = (e: React.MouseEvent, lane: KeyLane, at: number) => {
    e.preventDefault();
    e.stopPropagation();
    setPicked({ laneId: lane.id, at });
    openContextMenu(e.clientX, e.clientY, [
      { label: t('この時刻へ移動'), action: () => onSeek(obj.start + at) },
      {
        label: t('キーフレームを削除'),
        shortcut: 'Delete',
        disabled: locked,
        action: () => remove(lane, at),
      },
      'separator',
      stopItem(lane),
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
          setPicked({ laneId: lane.id, at });
          onSeek(obj.start + at);
        },
      },
      'separator',
      stopItem(lane),
    ]);
  };

  /** ドラッグ中は、動かした後の状態を見せる */
  const shown = (lane: KeyLane, p: AnimatedParam): AnimatedParam => {
    if (!drag || (drag.laneId !== lane.id && !drag.all)) return p;
    const moved = moveMidpoint({ v: p.value }, drag.from, drag.to).v as Animated;
    return { ...p, value: moved };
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
        const lane = lanes.find((l) => l.id === picked?.laneId);
        if (lane && picked) remove(lane, picked.at);
      }}
    >
      {lanes.map((lane) => {
        const params = paramsOfLane(lane).map((p) => shown(lane, p));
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
              const moving = drag && drag.to === at && (drag.laneId === lane.id || drag.all);
              return (
                <span key={at}>
                  {labelled && (
                    <span className="lane-label" style={{ left: x }}>
                      {text}
                    </span>
                  )}
                  <span
                    className={`lane-key ${moving ? 'moving' : ''}`}
                    role="button"
                    tabIndex={-1}
                    data-lane={lane.id}
                    data-at={at}
                    aria-label={
                      text
                        ? t('{0} 秒の{1}：{2}', seconds, laneName(lane), text)
                        : t('{0} 秒の{1}', seconds, laneName(lane))
                    }
                    title={`${laneName(lane)}${text ? `：${text}` : ''}\n${t('ドラッグで時刻を変更、右クリックか Delete で削除')}`}
                    style={{ left: x, top: yOf(valueAtFrame(at)) }}
                    onPointerDown={(e) => startDrag(e, lane, drag ? drag.from : at)}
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
