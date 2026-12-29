/**
 * 数値の入力欄で、全角のマイナスとして打たれる記号を「-」として受け付ける。
 * 全角の数字はブラウザが半角に直すが、横棒は種類によって捨てられてしまう
 * （日本語入力は、数字の前の「ー」を「−」に置き換えることがある）。
 */

/** 長音（全角・半角）、全角ハイフンマイナス、マイナス記号、各種のハイフン・ダッシュ */
const MINUS = /[ーｰ－−‐‑‒–—―]/g;

/** 全角の数字・記号を半角にし、数値に使わない文字を除く */
export function toHalfWidthNumber(text: string): string {
  return text
    .replace(MINUS, '-')
    .replace(/[０-９．＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9.+-]/g, '');
}

const numberInput = (e: Event) =>
  e.target instanceof HTMLInputElement && e.target.type === 'number' ? e.target : null;

/** 手で打ったときと同じように、カーソルの位置（選択していれば置き換え）に入れる */
const insert = (text: string) => document.execCommand('insertText', false, text);

export function acceptFullWidthMinus(): void {
  // 日本語入力の確定：ブラウザが横棒を捨てていたら補う
  document.addEventListener('compositionend', (e) => {
    const input = numberInput(e);
    if (!input) return;
    const typed = toHalfWidthNumber(e.data);
    // 「-」が残っていれば、値が負になっているか、「-」だけで数値として読めない状態になっている
    if (!typed.startsWith('-') || input.validity.badInput || input.value.startsWith('-')) return;
    // 捨てられた分だけカーソルがずれているので、全体を「-」付きに置き換える
    const value = input.value;
    input.select();
    insert(`-${value}`);
  });
  // 日本語入力を通さない入力と貼り付け
  document.addEventListener('beforeinput', (e) => {
    if (!numberInput(e) || e.isComposing || !e.cancelable) return;
    const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
    if (text.search(MINUS) < 0) return;
    e.preventDefault();
    insert(toHalfWidthNumber(text));
  });
}
