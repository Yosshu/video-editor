import { useState } from 'react';
import { updateProjectSettings } from '../../app/actions';
import { FPS_PRESETS, fpsValue } from '../../core/model/time';
import { RESOLUTION_PRESETS } from '../../core/project/factory';
import { getState, notify, useEditor } from '../../state/store';
import { openDialog, useUi } from '../../state/ui';
import { ScaleContentsCheck } from '../common/ScaleContentsCheck';
import { t } from '../../i18n';

const MIN_SIZE = 16;
const MAX_SIZE = 8192;

/** 入力を終えたとき（Enter・ほかの所を押す）に反映する。途中の数字で画面が変わらないようにするため */
function SizeInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const finish = () => {
    const v = Math.round(Number(text));
    if (text !== null && text.trim() !== '' && Number.isFinite(v)) {
      const next = Math.min(MAX_SIZE, Math.max(MIN_SIZE, v));
      if (next !== value) onCommit(next);
    }
    setText(null);
  };
  return (
    <input
      aria-label={label}
      type="number"
      min={MIN_SIZE}
      max={MAX_SIZE}
      value={text ?? value}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish();
        if (e.key === 'Escape') setText(null);
      }}
    />
  );
}

/** 何も選んでいないときに出す、動画全体の設定。変えるとすぐに反映する */
export function ProjectPanel() {
  const settings = useEditor((s) => s.project.settings);
  const { width, height, fps } = settings;
  const resize = (w: number, h: number) =>
    updateProjectSettings({
      width: w,
      height: h,
      scaleContents: useUi.getState().scaleContents,
    });
  const preset = RESOLUTION_PRESETS.some((p) => p.width === width && p.height === height);
  const fpsPreset = FPS_PRESETS.find((p) => p.fps.num === fps.num && p.fps.den === fps.den);

  return (
    <div className="project-panel">
      <div>
        <label htmlFor="pp-preset" className="field-label">
          {t('解像度')}
        </label>
        <select
          id="pp-preset"
          value={`${width}x${height}`}
          onChange={(e) => {
            if (e.target.value === 'free') {
              useUi.setState({ crop: true });
              return;
            }
            const [w, h] = e.target.value.split('x').map(Number);
            if (w && h) resize(w, h);
          }}
        >
          {RESOLUTION_PRESETS.map((p) => (
            <option key={p.label} value={`${p.width}x${p.height}`}>
              {t(p.label)}
            </option>
          ))}
          {!preset && (
            <option value={`${width}x${height}`}>
              {t('カスタム')}（{width}×{height}）
            </option>
          )}
          <option value="free">{t('自由（プレビュー上で範囲を決める）')}</option>
        </select>
        <div className="inline">
          <SizeInput label={t('幅')} value={width} onCommit={(w) => resize(w, height)} />
          <span>×</span>
          <SizeInput label={t('高さ')} value={height} onCommit={(h) => resize(width, h)} />
          <span>px</span>
        </div>
        <ScaleContentsCheck />
      </div>
      <div>
        <label htmlFor="pp-fps" className="field-label">
          {t('フレームレート')}
        </label>
        <select
          id="pp-fps"
          value={fpsPreset?.label ?? 'current'}
          onChange={(e) => {
            const next = FPS_PRESETS.find((p) => p.label === e.target.value)?.fps;
            if (!next) return;
            const hasObjects = getState().project.scenes.some((s) => s.objects.length > 0);
            updateProjectSettings({ fps: next });
            if (hasObjects) {
              notify(
                t(
                  'オブジェクトの位置と長さ、キーフレームなどを、新しいフレームレートに換算しました。「元に戻す」で戻せます。',
                ),
              );
            }
          }}
        >
          {!fpsPreset && (
            <option value="current">
              {t('{0} fps（現在）', Math.round(fpsValue(fps) * 1000) / 1000)}
            </option>
          )}
          {FPS_PRESETS.map((p) => (
            <option key={p.label} value={p.label}>
              {t(p.label)} fps
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="pp-bg" className="field-label">
          {t('背景色')}
        </label>
        <input
          id="pp-bg"
          type="color"
          value={settings.backgroundColor}
          onChange={(e) => updateProjectSettings({ backgroundColor: e.target.value })}
        />
      </div>
      <button
        type="button"
        className="link-button"
        onClick={() => openDialog({ type: 'projectSettings' })}
      >
        {t('そのほかの設定（音声のサンプリングレート）…')}
      </button>
      <p className="empty-hint">
        {t('タイムラインの動画や文字などを選ぶと、ここがその設定に切り替わります。')}
      </p>
    </div>
  );
}
