import { useEffect, useRef, useState } from 'react';
import { cropProject } from '../../app/actions';
import { cropSize, type CropRect } from '../../core/project/crop';
import { notify, useEditor } from '../../state/store';
import { useUi } from '../../state/ui';
import { t } from '../../i18n';

/** 縦横比の選択肢（free は自由） */
const ASPECTS = [
  { value: 'free', label: '自由', ratio: 0 },
  { value: '16:9', label: '16:9（横長）', ratio: 16 / 9 },
  { value: '9:16', label: '9:16（縦型）', ratio: 9 / 16 },
  { value: '1:1', label: '1:1（正方形）', ratio: 1 },
  { value: '4:3', label: '4:3', ratio: 4 / 3 },
];

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof HANDLES)[number] | 'move';

/** 最小の大きさ（シーン座標） */
const MIN_SIZE = 16;

/**
 * プレビュー上で、画面の範囲（動画の大きさ）をドラッグで決める。
 * 範囲の外側にも広げられるよう、プレビューは縮めて表示し、周りの余白も操作できる
 */
export function CropOverlay({
  sceneW,
  sceneH,
  scale,
  areaW,
  areaH,
}: {
  sceneW: number;
  sceneH: number;
  /** シーン座標 1 あたりの画面のピクセル数 */
  scale: number;
  areaW: number;
  areaH: number;
}) {
  const [rect, setRect] = useState<CropRect>({ cx: 0, cy: 0, width: sceneW, height: sceneH });
  const [aspect, setAspect] = useState('free');
  const background = useEditor((s) => s.project.settings.backgroundColor);
  const dragRef = useRef<{ handle: Handle; x: number; y: number; start: CropRect } | null>(null);
  const ratio = ASPECTS.find((a) => a.value === aspect)?.ratio ?? 0;
  // 操作できる範囲（シーン座標）
  const boundX = areaW / 2 / scale;
  const boundY = areaH / 2 / scale;

  const toPx = (x: number, y: number) => [areaW / 2 + x * scale, areaH / 2 + y * scale];

  const close = () => useUi.setState({ crop: false });
  const confirm = () => {
    const skipped = cropProject(rect);
    if (skipped > 0) {
      notify(t('位置を式で決めている {0} 個のオブジェクトはずらせませんでした。', skipped));
    }
    close();
  };

  // Enter で決定、Esc でやめる（範囲が変わるたびに、今の範囲で決定するよう登録し直す）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        e.stopPropagation();
        confirm();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  /** 範囲が操作できる領域からはみ出さないようにする */
  const fit = (r: CropRect): CropRect => {
    const w = Math.min(r.width, boundX * 2, 8192);
    const h = Math.min(r.height, boundY * 2, 8192);
    return {
      width: w,
      height: h,
      cx: Math.min(boundX - w / 2, Math.max(-boundX + w / 2, r.cx)),
      cy: Math.min(boundY - h / 2, Math.max(-boundY + h / 2, r.cy)),
    };
  };

  const changeAspect = (value: string) => {
    setAspect(value);
    const r = ASPECTS.find((a) => a.value === value)?.ratio ?? 0;
    if (!r) return;
    // 今の範囲に収まる、その縦横比のいちばん大きな範囲にする
    const width = Math.min(rect.width, rect.height * r);
    setRect(fit({ ...rect, width, height: width / r }));
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const handle = (e.target as Element).closest<SVGElement>('[data-crop]')?.dataset.crop as
      Handle | undefined;
    if (!handle) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { handle, x: e.clientX, y: e.clientY, start: rect };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / scale;
    const dy = (e.clientY - d.y) / scale;
    const s = d.start;
    if (d.handle === 'move') {
      setRect(fit({ ...s, cx: s.cx + dx, cy: s.cy + dy }));
      return;
    }
    let left = s.cx - s.width / 2;
    let right = s.cx + s.width / 2;
    let top = s.cy - s.height / 2;
    let bottom = s.cy + s.height / 2;
    const h = d.handle;
    if (h.includes('w')) left = Math.max(-boundX, Math.min(right - MIN_SIZE, left + dx));
    if (h.includes('e')) right = Math.min(boundX, Math.max(left + MIN_SIZE, right + dx));
    if (h.includes('n')) top = Math.max(-boundY, Math.min(bottom - MIN_SIZE, top + dy));
    if (h.includes('s')) bottom = Math.min(boundY, Math.max(top + MIN_SIZE, bottom + dy));
    if (ratio) {
      // 縦横比を保つ。角は幅に合わせて動かした角の側へ、左右の辺は幅に合わせて上下に、
      // 上下の辺は高さに合わせて左右に、それぞれ伸び縮みさせる
      if (h === 'n' || h === 's') {
        const width = (bottom - top) * ratio;
        left = s.cx - width / 2;
        right = left + width;
      } else if (h === 'e' || h === 'w') {
        const height = (right - left) / ratio;
        top = s.cy - height / 2;
        bottom = top + height;
      } else {
        const height = (right - left) / ratio;
        if (h.includes('n')) top = bottom - height;
        else bottom = top + height;
      }
    }
    setRect(
      fit({
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
        width: right - left,
        height: bottom - top,
      }),
    );
  };

  const endDrag = () => (dragRef.current = null);

  const [x0, y0] = toPx(rect.cx - rect.width / 2, rect.cy - rect.height / 2);
  const w = rect.width * scale;
  const h = rect.height * scale;
  const [canvasX, canvasY] = toPx(-sceneW / 2, -sceneH / 2);
  const handlePos: Record<(typeof HANDLES)[number], [number, number]> = {
    nw: [x0, y0],
    n: [x0 + w / 2, y0],
    ne: [x0 + w, y0],
    e: [x0 + w, y0 + h / 2],
    se: [x0 + w, y0 + h],
    s: [x0 + w / 2, y0 + h],
    sw: [x0, y0 + h],
    w: [x0, y0 + h / 2],
  };

  return (
    <div className="crop-overlay" data-testid="crop-overlay">
      <svg
        width={areaW}
        height={areaH}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {/* 元の画面の外に広げた部分は、決定すると背景色になるので背景色で見せる */}
        <clipPath id="crop-clip">
          <rect x={x0} y={y0} width={w} height={h} />
        </clipPath>
        <path
          className="crop-extension"
          fill={background}
          fillRule="evenodd"
          clipPath="url(#crop-clip)"
          d={`M${x0} ${y0}h${w}v${h}h${-w}Z M${canvasX} ${canvasY}h${sceneW * scale}v${sceneH * scale}h${-sceneW * scale}Z`}
        />
        {/* 範囲の外を暗くする */}
        <path
          className="crop-shade"
          fillRule="evenodd"
          d={`M0 0H${areaW}V${areaH}H0Z M${x0} ${y0}h${w}v${h}h${-w}Z`}
        />
        <rect
          className="crop-frame"
          data-crop="move"
          data-testid="crop-frame"
          x={x0}
          y={y0}
          width={w}
          height={h}
        />
        {HANDLES.map((name) => (
          <rect
            key={name}
            className={`crop-handle crop-${name}`}
            data-crop={name}
            data-testid={`crop-handle-${name}`}
            x={handlePos[name][0] - 6}
            y={handlePos[name][1] - 6}
            width={12}
            height={12}
          />
        ))}
        <text className="crop-size" x={x0 + 6} y={y0 + 18} data-testid="crop-size">
          {cropSize(rect.width)} × {cropSize(rect.height)}
        </text>
      </svg>
      <div className="crop-toolbar">
        <label>
          {t('縦横比')}
          <select value={aspect} onChange={(e) => changeAspect(e.target.value)}>
            {ASPECTS.map((a) => (
              <option key={a.value} value={a.value}>
                {t(a.label)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={close}>
          {t('キャンセル')}
        </button>
        <button type="button" className="primary" onClick={confirm}>
          {t('決定')}
        </button>
      </div>
    </div>
  );
}
