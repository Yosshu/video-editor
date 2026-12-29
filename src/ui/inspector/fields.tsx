import { useId, useRef, useState } from 'react';
import type {
  BoolParamDef,
  ColorParamDef,
  FontParamDef,
  NumberParamDef,
  SceneParamDef,
  SelectParamDef,
  TextParamDef,
} from '../../core/params/defs';
import { arrowStep, clampNumber } from '../../core/params/defs';
import { roundToStep } from '../../core/params/numberText';
import { groupUntilPointerUp } from '../common/gesture';
import { ColorInput } from '../common/ColorInput';
import { NumberInput } from '../common/NumberInput';
import { TextFormatButton } from './TextFormatButton';
import { t } from '../../i18n';

const COMMON_FONTS = [
  'sans-serif',
  'serif',
  'monospace',
  'Noto Sans JP',
  'Noto Serif JP',
  'Yu Gothic',
  'Yu Mincho',
  'Meiryo',
  'BIZ UDPGothic',
  'Hiragino Sans',
  'Hiragino Mincho ProN',
  'Arial',
  'Helvetica',
  'Times New Roman',
  'Georgia',
  'Impact',
];

/** 読み込んだ PC のフォント */
let localFontsCache: string[] | null = null;

interface FieldProps<D, V> {
  def: D;
  value: V;
  onChange: (value: V) => void;
  disabled?: boolean;
  /** ラベルの右に出す追加ボタン（キーフレームなど） */
  extra?: React.ReactNode;
}

export function NumberField({
  def,
  value,
  onChange,
  disabled,
  extra,
}: FieldProps<NumberParamDef, number>) {
  const id = useId();
  const dragRef = useRef<{ x: number; value: number; moved: boolean } | null>(null);
  /** 直前の操作がドラッグだったか（クリックで入力欄へ移るのを止めるため） */
  const moved = useRef(false);
  const sliderMin = def.sliderMin ?? def.min;
  const sliderMax = def.sliderMax ?? def.max;
  const range = sliderMin !== undefined && sliderMax !== undefined ? sliderMax - sliderMin : 1000;
  const perPx = Math.max(def.step ?? 1, range / 600);

  const commit = (v: number) => {
    if (!Number.isFinite(v)) return;
    onChange(roundToStep(clampNumber(def, v), def.step));
  };

  return (
    <div className="field">
      <div className="field-label-row">
        <label
          htmlFor={id}
          className="field-label scrub"
          title={t('左右にドラッグして値を変更')}
          onPointerDown={(e) => {
            if (disabled || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            groupUntilPointerUp();
            dragRef.current = { x: e.clientX, value, moved: false };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d) return;
            const factor = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
            if (Math.abs(e.clientX - d.x) > 2) d.moved = true;
            commit(d.value + (e.clientX - d.x) * perPx * factor);
          }}
          onPointerUp={() => {
            moved.current = dragRef.current?.moved ?? false;
            dragRef.current = null;
          }}
          onPointerCancel={() => (dragRef.current = null)}
          onClick={(e) => {
            // ドラッグした後は入力欄へ移らない（続けて Ctrl+Z で元に戻せるように）
            if (moved.current) e.preventDefault();
            moved.current = false;
          }}
        >
          {t(def.label)}
        </label>
        {extra}
      </div>
      <div className="field-input-row">
        {sliderMin !== undefined && sliderMax !== undefined && (
          <input
            type="range"
            aria-label={t('{0}（スライダー）', t(def.label))}
            min={sliderMin}
            max={sliderMax}
            step={def.step ?? 1}
            value={Math.min(sliderMax, Math.max(sliderMin, value))}
            disabled={disabled}
            // スライダーをドラッグしている間の変更は 1 つの操作にまとめる
            onPointerDown={(e) => e.button === 0 && groupUntilPointerUp()}
            onChange={(e) => commit(Number(e.target.value))}
            onKeyDown={(e) => {
              const sign = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
              if (!sign || e.ctrlKey || e.metaKey || e.altKey) return;
              e.preventDefault();
              e.stopPropagation();
              const fine = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
              commit(value + sign * arrowStep(def, fine) * (e.shiftKey ? 10 : 1));
            }}
          />
        )}
        <NumberInput
          id={id}
          step={def.step}
          min={def.min}
          max={def.max}
          disabled={disabled}
          value={roundToStep(value, def.step)}
          onChange={commit}
        />
        {def.unit && <span className="unit">{t(def.unit)}</span>}
      </div>
    </div>
  );
}

export function ColorField({ def, value, onChange, disabled }: FieldProps<ColorParamDef, string>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {t(def.label)}
      </label>
      <div className="field-input-row">
        <ColorInput id={id} value={value} disabled={disabled} onChange={onChange} />
        <input
          type="text"
          className="color-text"
          aria-label={t('{0}（コード）', t(def.label))}
          value={value}
          disabled={disabled}
          onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

export function TextField({ def, value, onChange, disabled }: FieldProps<TextParamDef, string>) {
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="field">
      <div className="field-label-row">
        <label htmlFor={id} className="field-label">
          {t(def.label)}
        </label>
        {def.tags && (
          <TextFormatButton
            textRef={textRef}
            onChange={onChange}
            fonts={localFontsCache ?? COMMON_FONTS}
            disabled={disabled}
          />
        )}
      </div>
      {def.multiline ? (
        <textarea
          ref={textRef}
          id={id}
          rows={def.code ? 12 : 3}
          className={def.code ? 'code-input' : undefined}
          spellCheck={def.code ? false : undefined}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export function FontField({ def, value, onChange, disabled }: FieldProps<FontParamDef, string>) {
  const id = useId();
  const listId = useId();
  const [fonts, setFonts] = useState<string[]>(localFontsCache ?? COMMON_FONTS);
  return (
    <div className="field">
      <div className="field-label-row">
        <label htmlFor={id} className="field-label">
          {t(def.label)}
        </label>
        {window.queryLocalFonts && !localFontsCache && (
          <button
            type="button"
            className="link-button"
            onClick={async () => {
              try {
                const list = await window.queryLocalFonts!();
                localFontsCache = [
                  ...new Set([...COMMON_FONTS, ...list.map((f) => f.family)]),
                ].sort();
                setFonts(localFontsCache);
              } catch {
                // 許可されなかった場合は既定の一覧のまま
              }
            }}
          >
            {t('PC のフォントを読み込む')}
          </button>
        )}
      </div>
      <input
        id={id}
        type="text"
        list={listId}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {fonts.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
    </div>
  );
}

export function SelectField({
  def,
  value,
  onChange,
  disabled,
}: FieldProps<SelectParamDef, string>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {t(def.label)}
      </label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {def.options.map((o) => (
          <option key={o.value} value={o.value}>
            {t(o.label)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** 3 × 3 のボタンで場所を選ぶ */
export function GridField({ def, value, onChange, disabled }: FieldProps<SelectParamDef, string>) {
  const id = useId();
  const middle = def.options[4].value;
  const current = def.options.some((o) => o.value === value) ? value : middle;
  return (
    <div className="field">
      <span id={id} className="field-label">
        {t(def.label)}
      </span>
      <div className="anchor-grid" role="radiogroup" aria-labelledby={id}>
        {def.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === current}
            aria-label={t(o.label)}
            title={t(o.label)}
            disabled={disabled}
            onClick={() => onChange(o.value)}
          />
        ))}
      </div>
    </div>
  );
}

export function SceneField({
  def,
  value,
  onChange,
  disabled,
  options,
}: FieldProps<SceneParamDef, string> & { options: { id: string; name: string }[] }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {t(def.label)}
      </label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!options.some((o) => o.id === value) && (
          <option value={value}>{t('（選択してください）')}</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function BoolField({ def, value, onChange, disabled }: FieldProps<BoolParamDef, boolean>) {
  return (
    <label className="field checkbox-field">
      <input
        type="checkbox"
        checked={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {t(def.label)}
    </label>
  );
}
