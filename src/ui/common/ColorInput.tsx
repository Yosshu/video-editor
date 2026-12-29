import { useEffect, useRef, useState } from 'react';
import { BASIC_COLORS, PALETTE_COLUMNS, STANDARD_COLORS } from '../../core/params/palette';
import { t } from '../../i18n';

/** 一覧と色の欄の間、画面の端との間（px） */
const GAP = 4;

/**
 * 色の欄。押すと色の一覧を出し、「その他の色…」でブラウザの細かく選べる画面を開く。
 * 一覧は popover なので、ダイアログの上にも出せ、外を押すか Esc で閉じる
 */
export function ColorInput({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const nativeRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  // 開いたら、欄のすぐ下に置く（下に入りきらなければ上）
  useEffect(() => {
    if (!open) return;
    const pop = popoverRef.current;
    const button = buttonRef.current;
    if (!pop || !button) return;
    const b = button.getBoundingClientRect();
    const { width, height } = pop.getBoundingClientRect();
    const below = b.bottom + GAP;
    const top = below + height + GAP <= window.innerHeight ? below : b.top - GAP - height;
    pop.style.left = `${Math.max(GAP, Math.min(b.left, window.innerWidth - width - GAP))}px`;
    pop.style.top = `${Math.max(GAP, top)}px`;
    pop.style.visibility = 'visible';
    (
      pop.querySelector<HTMLElement>('[aria-pressed="true"]') ?? pop.querySelector('button')
    )?.focus();
    // 欄と離れてしまうので、スクロールしたら閉じる
    const close = () => pop.hidePopover();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const close = () => popoverRef.current?.hidePopover();

  const swatches = (colors: string[]) => (
    <div className="palette-grid">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          style={{ background: c }}
          aria-label={c}
          title={c}
          aria-pressed={c === value.toLowerCase()}
          onClick={() => {
            close();
            onChange(c);
          }}
        />
      ))}
    </div>
  );

  /** 矢印キーで隣の色へ移る */
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // 再生（Space）などのショートカットを動かさない
    e.stopPropagation();
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -PALETTE_COLUMNS,
      ArrowDown: PALETTE_COLUMNS,
    }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[Math.min(buttons.length - 1, Math.max(0, i + step))]?.focus();
  };

  return (
    <span className="color-input">
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className="color-swatch"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={value}
        onClick={() => popoverRef.current?.togglePopover()}
      >
        <span style={{ background: value }} />
      </button>
      {/* 細かく選ぶ画面は、この見えない欄の位置に開く */}
      <input
        ref={nativeRef}
        type="color"
        className="color-native"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <div
        ref={popoverRef}
        popover="auto"
        className="palette"
        role="dialog"
        aria-label={t('色の一覧')}
        onToggle={(e) => {
          const next = e.newState === 'open';
          if (!next) e.currentTarget.style.visibility = '';
          setOpen(next);
        }}
        onKeyDown={onKeyDown}
      >
        {open && (
          <>
            <h3>{t('基本の色')}</h3>
            {swatches(BASIC_COLORS)}
            <h3>{t('標準の色')}</h3>
            {swatches(STANDARD_COLORS)}
            <button
              type="button"
              className="palette-more"
              onClick={() => {
                close();
                nativeRef.current?.click();
              }}
            >
              <span className="palette-wheel" aria-hidden="true" />
              {t('その他の色…')}
            </button>
          </>
        )}
      </div>
    </span>
  );
}
