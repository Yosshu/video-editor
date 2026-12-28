import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../../i18n';

interface DialogProps {
  title: string;
  /** 見出しの部分に、title の文字の代わりに出す内容 */
  heading?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** 背景クリック・Esc で閉じない */
  modal?: boolean;
}

/** 画面中央に表示するダイアログ（ネイティブの dialog 要素を使う） */
export function Dialog({
  title,
  heading,
  onClose,
  children,
  footer,
  width = 480,
  modal = false,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      style={{ width }}
      onCancel={(e) => {
        e.preventDefault();
        if (!modal) onClose();
      }}
      onMouseDown={(e) => {
        if (!modal && e.target === ref.current) onClose();
      }}
      aria-label={title}
    >
      <header className="dialog-header">
        {heading ?? <h2>{title}</h2>}
        {!modal && (
          <button type="button" className="icon-button" onClick={onClose} aria-label={t('閉じる')}>
            ×
          </button>
        )}
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer className="dialog-footer">{footer}</footer>}
    </dialog>
  );
}
