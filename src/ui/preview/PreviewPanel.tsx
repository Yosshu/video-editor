import { useEffect, useRef, useState } from 'react';
import { localFrameOf, setParamAtPlayhead } from '../../app/animationActions';
import { nudgeObjects, startHandleDrag } from '../../app/transformActions';
import { valueAt } from '../../core/animation/interpolate';
import { canTrim } from '../../core/objects/definitions';
import {
  boundsOf,
  linesOf,
  matchingLines,
  moveRect,
  snapMove,
  snapResize,
  type AlignLine,
} from '../../core/objects/align';
import { handleCursor, rotate, type HandleDir } from '../../core/objects/geometry';
import type { ComposedItem } from '../../engine/compose';
import { PreviewEngine } from '../../engine/preview/PreviewEngine';
import { getPreviewMedia } from '../../engine/preview/previewMediaInstance';
import { playback } from '../../engine/playback/Playback';
import {
  currentScene,
  getState,
  setSelection,
  useEditor,
  type PreviewQuality,
} from '../../state/store';
import { useUi } from '../../state/ui';
import { groupUntilPointerUp } from '../common/gesture';
import { FULLSCREEN_ATTR } from './fullscreen';
import { CropOverlay } from './CropOverlay';
import { HANDLE_DIRS, handleName } from './handles';
import { TrimFrame, TrimToolbar } from './TrimFrame';
import { TransportBar } from './TransportBar';
import { t } from '../../i18n';

/** 画面の範囲を決めるときのプレビューの縮め具合（周りの余白に範囲を広げられるように） */
const CROP_VIEW_SCALE = 0.6;
/** トリミング中に、上の操作の表示とつまみのために空ける余白（px） */
const TRIM_MARGIN = 52;
/** 辺がこれより短いと、中央のつまみは角と重なるので出さない（px） */
const MIN_EDGE = 40;

/** 吸着する距離と、クリックをドラッグとみなす距離（px） */
const SNAP_PX = 6;
const DRAG_PX = 3;

/** 矢印キーで動かす向き */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface Size {
  width: number;
  height: number;
}

/** 描画済みのオブジェクトの四隅（シーン座標） */
function corners(item: ComposedItem): [number, number][] {
  const d = item.draw;
  const w = (d.width * Math.abs(d.scaleX)) / 2;
  const h = (d.height * Math.abs(d.scaleY)) / 2;
  const r = (d.rotation * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ].map(([x, y]) => [d.x + x * c - y * s, d.y + x * s + y * c]);
}

/** 座標（X・Y）の点の場所（シーン座標） */
function anchorPoint(item: ComposedItem): [number, number] {
  const d = item.draw;
  const { hx, hy } = item.anchor ?? { hx: 0, hy: 0 };
  const [x, y] = rotate(
    (hx * d.width * Math.abs(d.scaleX)) / 2,
    (hy * d.height * Math.abs(d.scaleY)) / 2,
    d.rotation,
  );
  return [d.x + x, d.y + y];
}

function hitTest(items: ComposedItem[], x: number, y: number): ComposedItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const d = items[i].draw;
    if (d.opacity <= 0) continue;
    const r = (-d.rotation * Math.PI) / 180;
    const dx = x - d.x;
    const dy = y - d.y;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    if (
      Math.abs(lx) <= (d.width * Math.abs(d.scaleX)) / 2 &&
      Math.abs(ly) <= (d.height * Math.abs(d.scaleY)) / 2
    ) {
      return items[i];
    }
  }
  return null;
}

/** 吸着先の線：画面と、見えているほかのオブジェクトの両端・中央（表示中なら補助線も） */
function snapLines(
  items: ComposedItem[],
  movingId: string,
  sceneW: number,
  sceneH: number,
  guides: { grid: boolean; safeArea: boolean },
): AlignLine[] {
  const inset = (k: number) => ({
    left: sceneW * (k - 0.5),
    right: sceneW * (0.5 - k),
    top: sceneH * (k - 0.5),
    bottom: sceneH * (0.5 - k),
  });
  const screen = inset(0);
  const full = (line: AlignLine): AlignLine =>
    line.axis === 'x'
      ? { ...line, from: screen.top, to: screen.bottom }
      : { ...line, from: screen.left, to: screen.right };
  return [
    ...linesOf(screen),
    ...(guides.grid ? linesOf(inset(1 / 3)).map(full) : []),
    ...(guides.safeArea ? [0.035, 0.05].flatMap((k) => linesOf(inset(k)).map(full)) : []),
    ...items
      .filter((i) => i.objectId !== movingId && i.draw.opacity > 0 && !i.draw.camera)
      .flatMap((i) => linesOf(boundsOf(corners(i)))),
  ];
}

export function PreviewPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<PreviewEngine | null>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [items, setItems] = useState<ComposedItem[]>([]);
  const sceneW = useEditor((s) => currentScene(s).width);
  const sceneH = useEditor((s) => currentScene(s).height);
  const selection = useEditor((s) => s.selection);
  const quality = useEditor((s) => s.previewQuality);
  const [error, setError] = useState<string | null>(null);
  const guides = useUi((s) => s.previewGuides);
  const snapEnabled = useUi((s) => s.previewSnap);
  /** ドラッグ中に、そろっている所へ出す線 */
  const [alignLines, setAlignLines] = useState<AlignLine[]>([]);
  const crop = useUi((s) => s.crop);
  const picked = useUi((s) => s.previewPicked);
  const trim = useUi((s) => s.trim);
  const playing = useEditor((s) => s.playing);
  const lockedLayers = useEditor((s) =>
    currentScene(s)
      .layers.filter((l) => l.locked)
      .map((l) => l.index)
      .join(','),
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: PreviewEngine;
    try {
      engine = new PreviewEngine(canvas, getPreviewMedia());
    } catch (e) {
      // 描画を初期化できない環境では、理由を画面に出す
      queueMicrotask(() => setError(e instanceof Error ? e.message : String(e)));
      return;
    }
    engineRef.current = engine;
    const off = engine.onRendered(setItems);
    return () => {
      off();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBox({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const aspect = sceneW / sceneH;
  // 範囲を決めるときは、外側にも広げられるようプレビューを縮めて周りに余白を見せる
  const fitScale = crop ? CROP_VIEW_SCALE : 1;
  const margin = trim && !trim.momentary ? TRIM_MARGIN * 2 : 0;
  const displayW = Math.max(
    1,
    Math.floor(Math.min(box.width - margin, (box.height - margin) * aspect) * fitScale),
  );
  const displayH = Math.max(1, Math.floor(displayW / aspect));
  const toScreen = (x: number, y: number) => [
    (x / sceneW + 0.5) * displayW,
    (y / sceneH + 0.5) * displayH,
  ];

  /** ドラッグ操作の共通処理（ドラッグ全体を 1 つの操作として履歴に残す） */
  const track = (
    target: Element,
    pointerId: number,
    onMove: (ev: PointerEvent) => void,
    onEnd?: () => void,
  ) => {
    target.setPointerCapture(pointerId);
    groupUntilPointerUp();
    const up = () => {
      target.removeEventListener('pointermove', onMove as EventListener);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      onEnd?.();
    };
    target.addEventListener('pointermove', onMove as EventListener);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  /** プレビューの、画面の外（灰色の所）を押したら、選択を外す */
  const onAreaPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget || crop) return;
    if (trim) useUi.setState({ trim: null });
    else setSelection([]);
  };

  const onOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    onPointerDown(e);
    useUi.setState({ previewPicked: getState().selection });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const toScene = (cx: number, cy: number) => [
      ((cx - rect.left) / rect.width - 0.5) * sceneW,
      ((cy - rect.top) / rect.height - 0.5) * sceneH,
    ];
    const [sx, sy] = toScene(e.clientX, e.clientY);
    const state = getState();
    const scene = currentScene(state);
    const pxToScene = sceneW / rect.width;
    const threshold = SNAP_PX * pxToScene;

    // 拡大・回転のハンドル
    const handle = (e.target as Element).closest<SVGElement>('[data-handle]');
    if (handle) {
      const item = items.find((i) => i.objectId === handle.dataset.objectId);
      const obj = scene.objects.find((o) => o.id === handle.dataset.objectId);
      if (!item || !obj) return;
      playback.pause();
      const local = localFrameOf(obj, state.playhead);
      const [cx, cy] = anchorPoint(item);
      if (handle.dataset.handle === 'rotate') {
        const startAngle = Math.atan2(sy - cy, sx - cx);
        const startRot = valueAt(obj.params.rotation, local, 0);
        track(e.currentTarget, e.pointerId, (ev) => {
          const [mx, my] = toScene(ev.clientX, ev.clientY);
          let rot = startRot + ((Math.atan2(my - cy, mx - cx) - startAngle) * 180) / Math.PI;
          if (ev.shiftKey) rot = Math.round(rot / 15) * 15;
          setParamAtPlayhead(obj.id, 'rotation', Math.round(rot * 10) / 10);
        });
      } else {
        const dir = {
          hx: Number(handle.dataset.hx ?? 0),
          hy: Number(handle.dataset.hy ?? 0),
        } as HandleDir;
        const drag = startHandleDrag(item, dir);
        if (!drag) return;
        const kind = handle.dataset.handle;
        // Ctrl（⌘）を押しながらなら、その場でトリミングする
        const momentary = kind === 'size' && (e.ctrlKey || e.metaKey) && canTrim(obj.type);
        if (momentary) useUi.setState({ trim: { objectId: obj.id, momentary: true } });
        // 傾いているものや、引いた辺がポインターに付いてこないものは吸着させない
        const offCenter = item.anchor && (item.anchor.hx !== 0 || item.anchor.hy !== 0);
        const canSnap =
          snapEnabled &&
          kind === 'size' &&
          !momentary &&
          item.draw.rotation % 360 === 0 &&
          !item.draw.camera &&
          !(drag.fixed && offCenter);
        const lines = canSnap ? snapLines(items, obj.id, sceneW, sceneH, guides) : [];
        const bounds = boundsOf(corners(item));
        track(
          e.currentTarget,
          e.pointerId,
          (ev) => {
            const [mx, my] = toScene(ev.clientX, ev.clientY);
            // Shift（切りのよい値）と Ctrl・⌘ を押している間は吸着させない
            if (canSnap && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
              const snapped = snapResize(
                bounds,
                dir,
                mx - sx,
                my - sy,
                ev.altKey || drag.fixed,
                lines,
                threshold,
              );
              setAlignLines(matchingLines(snapped.rect, lines, 0.5));
              drag.resize(snapped.dx, snapped.dy, { step: false, fromCenter: ev.altKey });
              return;
            }
            setAlignLines([]);
            if (kind === 'trim-pan') drag.pan(mx - sx, my - sy);
            else if (kind === 'trim' || momentary) drag.trim(mx - sx, my - sy);
            else drag.resize(mx - sx, my - sy, { step: ev.shiftKey, fromCenter: ev.altKey });
          },
          () => {
            setAlignLines([]);
            if (momentary) useUi.setState({ trim: null });
          },
        );
      }
      return;
    }

    // トリミング中に枠の外を押したら、トリミングを終える
    if (trim) {
      useUi.setState({ trim: null });
      return;
    }

    const hit = hitTest(engineRef.current?.lastItems ?? items, sx, sy);
    if (!hit) {
      setSelection([]);
      return;
    }
    const multi = e.shiftKey || e.ctrlKey || e.metaKey;
    if (multi) {
      setSelection(
        state.selection.includes(hit.objectId)
          ? state.selection.filter((id) => id !== hit.objectId)
          : [...state.selection, hit.objectId],
      );
      return;
    }
    if (!state.selection.includes(hit.objectId)) setSelection([hit.objectId]);
    const obj = scene.objects.find((o) => o.id === hit.objectId);
    if (!obj || scene.layers.some((l) => l.index === obj.layer && l.locked)) return;
    playback.pause();
    const local = localFrameOf(obj, state.playhead);
    const startX = valueAt(obj.params.x, local, 0);
    const startY = valueAt(obj.params.y, local, 0);
    const lines =
      snapEnabled && !hit.draw.camera
        ? snapLines(engineRef.current?.lastItems ?? items, obj.id, sceneW, sceneH, guides)
        : [];
    const bounds = boundsOf(corners(hit));
    let moved = false;
    track(
      e.currentTarget,
      e.pointerId,
      (ev) => {
        // 押しただけのわずかなずれで、吸着して動いてしまわないようにする
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_PX) return;
        moved = true;
        const [mx, my] = toScene(ev.clientX, ev.clientY);
        let dx = mx - sx;
        let dy = my - sy;
        // Shift で水平・垂直方向に限定
        const lockX = ev.shiftKey && Math.abs(dx) <= Math.abs(dy);
        const lockY = ev.shiftKey && !lockX;
        if (lockX) dx = 0;
        if (lockY) dy = 0;
        // Alt（または Ctrl・⌘）を押している間は吸着させない
        const active = ev.altKey || ev.ctrlKey || ev.metaKey ? [] : lines;
        const [ox, oy] = snapMove(moveRect(bounds, dx, dy), active, threshold);
        if (!lockX) dx += ox;
        if (!lockY) dy += oy;
        setAlignLines(matchingLines(moveRect(bounds, dx, dy), active, 0.5));
        // グループ制御で拡大・回転しているときは、移動量をオブジェクト自身の座標に直す
        const [ownX, ownY] = rotate(dx, dy, -hit.outer.rotation);
        const k = hit.outer.scale || 1;
        setParamAtPlayhead(obj.id, 'x', Math.round(startX + ownX / k));
        setParamAtPlayhead(obj.id, 'y', Math.round(startY + ownY / k));
      },
      () => setAlignLines([]),
    );
  };

  // 画面の範囲を決めている間は、オブジェクトの選択の枠を出さない
  const selectedItems = crop ? [] : items.filter((i) => selection.includes(i.objectId));
  const single = selection.length === 1 ? selectedItems[0] : undefined;
  const singleLocked =
    single !== undefined && lockedLayers.split(',').includes(String(single.layer));
  const trimming = trim && single?.objectId === trim.objectId ? single : undefined;
  const anchorMark = single?.anchor ? toScreen(...anchorPoint(single)) : undefined;
  const singleCorners = single ? corners(single).map(([x, y]) => toScreen(x, y)) : [];

  // ほかの操作（選択の変更・再生・削除など）を始めたら、トリミングを終える
  const trimId = trim?.objectId;
  const trimValid = selection.length === 1 && selection[0] === trimId && !playing && !crop;
  useEffect(() => {
    if (trimId !== undefined && !trimValid) useUi.setState({ trim: null });
  }, [trimId, trimValid]);
  // Enter・Esc で終える
  useEffect(() => {
    if (trimId === undefined) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      if (e.key === 'Enter' && (e.target as Element).closest('input, textarea, select, button')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      useUi.setState({ trim: null });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [trimId]);

  // 矢印キーでの位置の調整：プレビューで触ったものを、選び続けている間だけ
  const locked = lockedLayers.split(',');
  const movable = selectedItems.filter((i) => !locked.includes(String(i.layer)));
  const nudging =
    !trim &&
    movable.length > 0 &&
    picked !== null &&
    picked.length === selection.length &&
    picked.every((id) => selection.includes(id));
  useEffect(() => {
    if (!picked) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && containerRef.current?.contains(e.target)) return;
      useUi.setState({ previewPicked: null });
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [picked]);
  useEffect(() => {
    if (!nudging) return;
    const onKey = (e: KeyboardEvent) => {
      const { dialog, contextMenu } = useUi.getState();
      if (dialog || contextMenu || e.isComposing) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
      const dir = ARROWS[e.key];
      if (dir) {
        playback.pause();
        const step = e.shiftKey ? 10 : 1;
        nudgeObjects(movable, dir[0] * step, dir[1] * step);
      } else if (e.key === 'Escape') {
        useUi.setState({ previewPicked: null });
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  /** 角と、上下左右の中央のつまみの位置。短い辺の中央は、角と重なるので出さない */
  const sizeHandles = (item: ComposedItem, pts: number[][]) => {
    const width = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    const height = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
    return HANDLE_DIRS.filter(
      ({ hx, hy }) =>
        (hx !== 0 && hy !== 0) ||
        (hx === 0 && width >= MIN_EDGE) ||
        (hy === 0 && height >= MIN_EDGE),
    ).map((dir) => {
      // pts は左上から時計回り。向きに応じて 4 つの角を混ぜる
      const u = (dir.hx + 1) / 2;
      const v = (dir.hy + 1) / 2;
      const mix = (i: number) =>
        pts[0][i] + (pts[1][i] - pts[0][i]) * u + (pts[3][i] - pts[0][i]) * v;
      return { dir, x: mix(0), y: mix(1), cursor: handleCursor(dir, item.draw.rotation) };
    });
  };

  /** 回転ハンドルの位置（上辺の中央から外側へ少し離す） */
  const rotateKnob = (item: ComposedItem, pts: number[][]): [number, number] => {
    const [cx, cy] = toScreen(item.draw.x, item.draw.y);
    const mx = (pts[0][0] + pts[1][0]) / 2;
    const my = (pts[0][1] + pts[1][1]) / 2;
    const len = Math.hypot(mx - cx, my - cy) || 1;
    const sign = item.draw.scaleY < 0 ? -1 : 1;
    return [mx + ((mx - cx) / len) * 22 * sign, my + ((my - cy) / len) * 22 * sign];
  };

  return (
    <section
      className="panel preview-panel"
      aria-label={t('プレビュー')}
      {...{ [FULLSCREEN_ATTR]: '' }}
    >
      <div className="preview-area" ref={containerRef} onPointerDown={onAreaPointerDown}>
        {error ? (
          <p className="error-text">{t('プレビューを表示できません：{0}', error)}</p>
        ) : (
          <div className="preview-stage" style={{ width: displayW, height: displayH }}>
            <canvas
              ref={canvasRef}
              className="preview-canvas"
              style={{ width: displayW, height: displayH }}
              data-testid="preview-canvas"
            />
            <div
              className={`preview-overlay ${nudging ? 'nudging' : ''}`}
              onPointerDown={onOverlayPointerDown}
            >
              <svg width={displayW} height={displayH}>
                {guides.grid && (
                  <g className="guide-grid">
                    {[1, 2].map((i) => (
                      <g key={i}>
                        <line
                          x1={(displayW * i) / 3}
                          y1={0}
                          x2={(displayW * i) / 3}
                          y2={displayH}
                        />
                        <line
                          x1={0}
                          y1={(displayH * i) / 3}
                          x2={displayW}
                          y2={(displayH * i) / 3}
                        />
                      </g>
                    ))}
                    <line
                      x1={displayW / 2 - 8}
                      y1={displayH / 2}
                      x2={displayW / 2 + 8}
                      y2={displayH / 2}
                    />
                    <line
                      x1={displayW / 2}
                      y1={displayH / 2 - 8}
                      x2={displayW / 2}
                      y2={displayH / 2 + 8}
                    />
                  </g>
                )}
                {guides.safeArea && (
                  <g className="guide-safe">
                    <rect
                      x={displayW * 0.035}
                      y={displayH * 0.035}
                      width={displayW * 0.93}
                      height={displayH * 0.93}
                    />
                    <rect
                      x={displayW * 0.05}
                      y={displayH * 0.05}
                      width={displayW * 0.9}
                      height={displayH * 0.9}
                    />
                  </g>
                )}
                {(trimming ? [] : selectedItems).map((i) => (
                  <polygon
                    key={i.objectId}
                    className="selection-outline"
                    points={corners(i)
                      .map(([x, y]) => toScreen(x, y).join(','))
                      .join(' ')}
                  />
                ))}
                {alignLines.map((l) => {
                  const [x1, y1] =
                    l.axis === 'x' ? toScreen(l.pos, l.from) : toScreen(l.from, l.pos);
                  const [x2, y2] = l.axis === 'x' ? toScreen(l.pos, l.to) : toScreen(l.to, l.pos);
                  return (
                    <line
                      key={`${l.axis}${l.pos}`}
                      className="align-line"
                      data-axis={l.axis}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                    />
                  );
                })}
                {trimming && !singleLocked && (
                  <TrimFrame item={trimming} toScreen={toScreen} scale={displayW / sceneW} />
                )}
                {single && !singleLocked && !trimming && (
                  <g className="handles">
                    <line
                      className="rotate-arm"
                      x1={(singleCorners[0][0] + singleCorners[1][0]) / 2}
                      y1={(singleCorners[0][1] + singleCorners[1][1]) / 2}
                      x2={rotateKnob(single, singleCorners)[0]}
                      y2={rotateKnob(single, singleCorners)[1]}
                    />
                    {sizeHandles(single, singleCorners).map(({ dir, x, y, cursor }) => (
                      <rect
                        key={handleName(dir)}
                        className="handle"
                        data-handle="size"
                        data-hx={dir.hx}
                        data-hy={dir.hy}
                        data-object-id={single.objectId}
                        data-testid={`size-handle-${handleName(dir)}`}
                        style={{ cursor }}
                        x={x - 5}
                        y={y - 5}
                        width={10}
                        height={10}
                      />
                    ))}
                    <circle
                      className="handle rotate-handle"
                      data-handle="rotate"
                      data-object-id={single.objectId}
                      cx={rotateKnob(single, singleCorners)[0]}
                      cy={rotateKnob(single, singleCorners)[1]}
                      r={6}
                    />
                    {anchorMark && (
                      <circle
                        className="anchor-mark"
                        data-testid="anchor-mark"
                        cx={anchorMark[0]}
                        cy={anchorMark[1]}
                        r={3.5}
                      />
                    )}
                  </g>
                )}
              </svg>
            </div>
          </div>
        )}
        {trim && !trim.momentary && <TrimToolbar objectId={trim.objectId} />}
        {crop && !error && box.width > 0 && (
          <CropOverlay
            sceneW={sceneW}
            sceneH={sceneH}
            scale={displayW / sceneW}
            areaW={box.width}
            areaH={box.height}
          />
        )}
      </div>
      <TransportBar
        quality={quality}
        onQuality={(q: PreviewQuality) => useEditor.setState({ previewQuality: q })}
      />
    </section>
  );
}
