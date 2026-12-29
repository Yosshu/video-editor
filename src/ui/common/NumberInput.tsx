import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  calculate,
  isCalculation,
  isPlainNumber,
  normalizeNumberText,
  roundToStep,
} from '../../core/params/numberText';
import { groupUntilPointerUp } from './gesture';

interface Props {
  id?: string;
  'aria-label'?: string;
  className?: string;
  value: number;
  min?: number;
  max?: number;
  /** 上下ボタンで変わる量。計算の答えも、この細かさに丸める */
  step?: number;
  disabled?: boolean;
  /** false なら、打っている途中では反映せず、入力を終えたときに反映する */
  live?: boolean;
  onChange: (value: number) => void;
}

/**
 * 数値の入力欄。全角でも打て、`+ - * /` の計算もできる。
 * ただの数字は打つそばから反映し、計算は Enter を押すか欄を離れたときに答えにする。
 * ブラウザの数値の欄（type="number"）は計算の記号を受け付けないので、文字の欄で作る
 */
export function NumberInput({
  className = '',
  value,
  min,
  max,
  step = 1,
  disabled,
  live = true,
  onChange,
  ...rest
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLSpanElement>(null);
  /** 打っている途中の文字。null なら value を見せる */
  const [draft, setDraft] = useState<string | null>(null);
  /** 打ち始める前の値（計算だったときに戻す） */
  const original = useRef(value);
  /** 文字を直した後の、カーソルの位置 */
  const caret = useRef<number | null>(null);

  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  useLayoutEffect(() => {
    if (caret.current === null) return;
    inputRef.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const edit = (input: HTMLInputElement, composing: boolean) => {
    if (draft === null) original.current = value;
    // 日本語入力の変換中は、文字を直すと変換が途切れるので、確定を待つ
    if (composing) {
      setDraft(input.value);
      return;
    }
    const text = normalizeNumberText(input.value);
    if (text !== input.value) {
      const before = input.value.slice(0, input.selectionStart ?? input.value.length);
      caret.current = normalizeNumberText(before).length;
    }
    setDraft(text);
    if (!live) return;
    if (isPlainNumber(text)) onChange(Number(text));
    // 「8」まで打って反映した後に「8/2」になったら、答えが出るまで元の値にしておく
    else if (isCalculation(text) && value !== original.current) onChange(original.current);
  };

  const finish = () => {
    if (draft === null) return;
    setDraft(null);
    const text = normalizeNumberText(draft);
    const result = calculate(text);
    if (result === null) return;
    const plain = live && isPlainNumber(text);
    const next = clamp(plain ? result : roundToStep(result, step));
    // ただの数字は、範囲を超えたときのほかは反映済み
    if (plain ? next !== result : next !== value) onChange(next);
  };

  // ほかの所を押したら、その操作（再生位置の移動や選択の変更）より先に確定する
  useEffect(() => {
    if (draft === null) return;
    const outside = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) finish();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  });

  /** 上下ボタンと矢印キー。動かした後の値を返す */
  const nudge = (from: number, direction: 1 | -1) => {
    const next = clamp(roundToStep(from + direction * step, step));
    if (live) {
      setDraft(null);
      if (next !== from) latest.current(next);
    } else {
      setDraft(String(next));
    }
    return next;
  };
  const current = () => (draft === null ? null : calculate(normalizeNumberText(draft))) ?? value;

  const press = (e: React.PointerEvent, direction: 1 | -1) => {
    if (e.button !== 0 || disabled) return;
    // フォーカスを入力欄に置いたままにする
    e.preventDefault();
    inputRef.current?.focus();
    groupUntilPointerUp();
    let v = nudge(current(), direction);
    // 押し続けている間は、動かし続ける
    let timer = window.setTimeout(function repeat() {
      v = nudge(v, direction);
      timer = window.setTimeout(repeat, 60);
    }, 400);
    const stop = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerup', stop, true);
      window.removeEventListener('pointercancel', stop, true);
    };
    window.addEventListener('pointerup', stop, true);
    window.addEventListener('pointercancel', stop, true);
  };

  return (
    <span className="number-box" ref={boxRef}>
      <input
        {...rest}
        ref={inputRef}
        type="text"
        role="spinbutton"
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        autoComplete="off"
        spellCheck={false}
        className={`number-input ${className}`}
        disabled={disabled}
        value={draft ?? String(value)}
        onChange={(e) => edit(e.currentTarget, (e.nativeEvent as InputEvent).isComposing)}
        onCompositionEnd={(e) => edit(e.currentTarget, false)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') finish();
          else if (e.key === 'Escape' && !live) setDraft(null);
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            nudge(current(), e.key === 'ArrowUp' ? 1 : -1);
          }
        }}
      />
      {!disabled && (
        <span className="number-steps" aria-hidden="true">
          <span onPointerDown={(e) => press(e, 1)} />
          <span onPointerDown={(e) => press(e, -1)} />
        </span>
      )}
    </span>
  );
}
