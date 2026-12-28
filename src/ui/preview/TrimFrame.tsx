import { resetTrim } from '../../app/transformActions';
import { handleCursor, isTrimmed, trimOf, type HandleDir } from '../../core/objects/geometry';
import type { ComposedItem } from '../../engine/compose';
import { currentScene, useEditor } from '../../state/store';
import { useUi } from '../../state/ui';
import { t } from '../../i18n';
import { HANDLE_DIRS, handleName } from './handles';

/** つまみの太さと長さ（画面のピクセル） */
const THICK = 5;
const LONG = 18;

/** トリミング中の枠。切り落とす部分を暗くし、枠の内側に沿った太いつまみを出す */
export function TrimFrame({
  item,
  toScreen,
  scale,
}: {
  item: ComposedItem;
  toScreen: (x: number, y: number) => number[];
  /** シーン座標 1 あたりの画面のピクセル数 */
  scale: number;
}) {
  const { draw } = item;
  const full = item.full ?? draw;
  const [cx, cy] = toScreen(draw.x, draw.y);
  const [fx, fy] = toScreen(full.x, full.y);
  const w = draw.width * Math.abs(draw.scaleX) * scale;
  const h = draw.height * Math.abs(draw.scaleY) * scale;
  const fw = full.width * Math.abs(full.scaleX) * scale;
  const fh = full.height * Math.abs(full.scaleY) * scale;
  // 枠と同じ向きの座標（枠の中心が原点）での、全体の中心
  const r = (-draw.rotation * Math.PI) / 180;
  const ox = (fx - cx) * Math.cos(r) - (fy - cy) * Math.sin(r);
  const oy = (fx - cx) * Math.sin(r) + (fy - cy) * Math.cos(r);

  const shape = ({ hx, hy }: HandleDir): string => {
    const x = (hx * w) / 2;
    const y = (hy * h) / 2;
    const lx = Math.min(LONG, w / 3);
    const ly = Math.min(LONG, h / 3);
    if (hx === 0) return `M${-lx / 2} ${y}h${lx}v${-hy * THICK}h${-lx}Z`;
    if (hy === 0) return `M${x} ${-ly / 2}v${ly}h${-hx * THICK}v${-ly}Z`;
    return `M${x} ${y}h${-hx * lx}v${-hy * THICK}h${hx * (lx - THICK)}v${-hy * (ly - THICK)}h${hx * THICK}Z`;
  };

  return (
    <g
      className="trim-frame"
      data-testid="trim-frame"
      transform={`translate(${cx} ${cy}) rotate(${draw.rotation})`}
    >
      <path
        className="trim-shade"
        fillRule="evenodd"
        d={`M${ox - fw / 2} ${oy - fh / 2}h${fw}v${fh}h${-fw}Z M${-w / 2} ${-h / 2}h${w}v${h}h${-w}Z`}
      />
      <rect
        className="trim-full"
        x={ox - fw / 2}
        y={oy - fh / 2}
        width={fw}
        height={fh}
        fill="none"
      />
      <rect
        className="trim-area"
        data-handle="trim-pan"
        data-object-id={item.objectId}
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
      />
      {HANDLE_DIRS.map((dir) => (
        <g
          key={handleName(dir)}
          data-handle="trim"
          data-hx={dir.hx}
          data-hy={dir.hy}
          data-object-id={item.objectId}
          data-testid={`trim-handle-${handleName(dir)}`}
          style={{ cursor: handleCursor(dir, draw.rotation) }}
        >
          {/* 細くて押しにくいので、周りも押せるようにする */}
          <rect
            className="trim-hit"
            x={(dir.hx * w) / 2 - 11}
            y={(dir.hy * h) / 2 - 11}
            width={22}
            height={22}
          />
          <path className="trim-handle" d={shape(dir)} />
        </g>
      ))}
    </g>
  );
}

/** トリミング中に出す操作（リセットと完了） */
export function TrimToolbar({ objectId }: { objectId: string }) {
  const trimmed = useEditor((s) => {
    const obj = currentScene(s).objects.find((o) => o.id === objectId);
    // トリミングの値はアニメーションしないので、保存された値をそのまま見ればよい
    return !!obj && isTrimmed(trimOf(obj.params as Record<string, number>));
  });
  return (
    <div className="crop-toolbar" role="toolbar" aria-label={t('トリミング')}>
      <span>{t('枠をドラッグして、残す範囲を決めます')}</span>
      <button type="button" disabled={!trimmed} onClick={() => resetTrim(objectId)}>
        {t('リセット')}
      </button>
      <button type="button" className="primary" onClick={() => useUi.setState({ trim: null })}>
        {t('完了')}
      </button>
    </div>
  );
}
