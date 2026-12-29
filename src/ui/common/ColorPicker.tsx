import { useState } from 'react';
import {
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
  type Hsv,
  type Rgb,
} from '../../core/params/color';
import { t } from '../../i18n';
import { groupUntilPointerUp } from './gesture';
import { NumberInput } from './NumberInput';

/** 画面の色を拾うブラウザの機能（対応しているブラウザだけ） */
type EyeDropperClass = new () => { open(): Promise<{ sRGBHex: string }> };
const EyeDropper = (window as { EyeDropper?: EyeDropperClass }).EyeDropper;

const unit = (v: number) => Math.min(1, Math.max(0, v));

/** 色を細かく決める画面。変えるとすぐに反映する */
export function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  // 灰色や黒にしても色相を忘れないよう、HSV で持っておく
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(hexToRgb(value)));
  const rgb = hsvToRgb(hsv);

  const change = (next: Hsv) => {
    setHsv(next);
    onChange(rgbToHex(hsvToRgb(next)));
  };
  const changeRgb = (next: Rgb) => {
    setHsv(rgbToHsv(next, hsv.h));
    onChange(rgbToHex(next));
  };

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    change({
      h: hsv.h,
      s: unit((e.clientX - r.left) / r.width),
      v: 1 - unit((e.clientY - r.top) / r.height),
    });
  };

  return (
    <div className="color-picker">
      <div
        className="color-area"
        role="slider"
        tabIndex={0}
        aria-label={t('彩度と明るさ')}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={t(
          '彩度 {0}%、明るさ {1}%',
          Math.round(hsv.s * 100),
          Math.round(hsv.v * 100),
        )}
        style={{ backgroundColor: rgbToHex(hsvToRgb({ h: hsv.h, s: 1, v: 1 })) }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          groupUntilPointerUp();
          pick(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pick(e)}
        onKeyDown={(e) => {
          const move = {
            ArrowLeft: [-0.02, 0],
            ArrowRight: [0.02, 0],
            ArrowUp: [0, 0.02],
            ArrowDown: [0, -0.02],
          }[e.key];
          if (!move) return;
          e.preventDefault();
          change({ h: hsv.h, s: unit(hsv.s + move[0]), v: unit(hsv.v + move[1]) });
        }}
      >
        <span
          className="color-thumb"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            background: rgbToHex(rgb),
          }}
        />
      </div>
      <input
        type="range"
        className="color-hue"
        aria-label={t('色相')}
        min={0}
        max={360}
        value={hsv.h}
        onPointerDown={(e) => e.button === 0 && groupUntilPointerUp()}
        onChange={(e) => change({ ...hsv, h: Number(e.target.value) })}
      />
      <div className="color-values">
        <span className="color-preview" style={{ background: rgbToHex(rgb) }} />
        {(['R', 'G', 'B'] as const).map((name, i) => (
          <label key={name}>
            {name}
            <NumberInput
              aria-label={name}
              min={0}
              max={255}
              value={rgb[i]}
              onChange={(v) => changeRgb(rgb.map((x, j) => (j === i ? v : x)) as Rgb)}
            />
          </label>
        ))}
      </div>
      {EyeDropper && (
        <button
          type="button"
          onClick={() => {
            new EyeDropper()
              .open()
              .then(({ sRGBHex }) => changeRgb(hexToRgb(sRGBHex)))
              // Esc でやめたとき
              .catch(() => undefined);
          }}
        >
          {t('画面から色を拾う')}
        </button>
      )}
    </div>
  );
}
