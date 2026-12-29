import { useEffect, useId, useRef, useState } from 'react';
import { TAG_SIZE_MAX, TAG_SIZE_MIN, toggleTag } from '../../core/text/tags';
import { t } from '../../i18n';
import { ColorInput } from '../common/ColorInput';
import { NumberInput } from '../common/NumberInput';
import { placePopover } from '../common/popover';

const SIMPLE = [
  { body: 'b', label: '太字' },
  { body: 'i', label: '斜体' },
  { body: 'u', label: '下線' },
  { body: 's', label: '取り消し線' },
];

/** 文字の欄で選んだ部分を、書式のタグで囲むボタン */
export function TextFormatButton({
  textRef,
  onChange,
  fonts,
  disabled,
}: {
  textRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (text: string) => void;
  fonts: string[];
  disabled?: boolean;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState('#ff0000');
  const [size, setSize] = useState(96);
  const [font, setFont] = useState('');

  useEffect(() => {
    if (!open || !popoverRef.current || !buttonRef.current) return;
    return placePopover(popoverRef.current, buttonRef.current);
  }, [open]);

  const apply = (body: string) => {
    popoverRef.current?.hidePopover();
    const el = textRef.current;
    if (!el) return;
    const next = toggleTag(el.value, el.selectionStart, el.selectionEnd, body);
    el.focus();
    el.select();
    // 手で打ったのと同じ扱いにして、欄の中の「元に戻す」も効くようにする
    if (!document.execCommand('insertText', false, next.text)) onChange(next.text);
    el.setSelectionRange(next.start, next.end);
  };

  const fontName = font.trim();
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="link-button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t('選んだ文字だけ、太字や色などを変えます')}
        onClick={() => popoverRef.current?.togglePopover()}
      >
        {t('書式 ▾')}
      </button>
      <div
        ref={popoverRef}
        popover="auto"
        className="palette text-format"
        role="dialog"
        aria-label={t('選んだ文字の書式')}
        onToggle={(e) => {
          // 中にある色の一覧の開閉も伝わってくるので、自分のものだけを見る
          if (e.target !== e.currentTarget) return;
          const next = e.newState === 'open';
          if (!next) e.currentTarget.style.visibility = '';
          setOpen(next);
        }}
        // 再生（Space）などのショートカットを動かさない
        onKeyDown={(e) => e.stopPropagation()}
      >
        {open && (
          <>
            <div className="text-format-simple">
              {SIMPLE.map(({ body, label }) => (
                <button key={body} type="button" onClick={() => apply(body)}>
                  {t(label)}
                </button>
              ))}
            </div>
            <label htmlFor={`${id}c`}>{t('色')}</label>
            <ColorInput id={`${id}c`} value={color} onChange={setColor} />
            <button
              type="button"
              aria-label={t('{0}を付ける', t('色'))}
              onClick={() => apply(color.toLowerCase())}
            >
              {t('付ける')}
            </button>
            <label htmlFor={`${id}s`}>{t('サイズ')}</label>
            <NumberInput
              id={`${id}s`}
              live
              min={TAG_SIZE_MIN}
              max={TAG_SIZE_MAX}
              value={size}
              onChange={(v) => setSize(Math.min(TAG_SIZE_MAX, Math.max(TAG_SIZE_MIN, v)))}
            />
            <button
              type="button"
              aria-label={t('{0}を付ける', t('サイズ'))}
              onClick={() => apply(`size=${size}`)}
            >
              {t('付ける')}
            </button>
            <label htmlFor={`${id}f`}>{t('フォント')}</label>
            <input
              id={`${id}f`}
              type="text"
              list={`${id}l`}
              value={font}
              onChange={(e) => setFont(e.target.value.replace(/["\n]/g, ''))}
            />
            <datalist id={`${id}l`}>
              {fonts.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <button
              type="button"
              aria-label={t('{0}を付ける', t('フォント'))}
              disabled={!fontName}
              onClick={() => apply(`font="${fontName}"`)}
            >
              {t('付ける')}
            </button>
          </>
        )}
      </div>
    </>
  );
}
