/** 数値の欄に打たれた文字の読み取り（全角の変換と、足し算・引き算・掛け算・割り算） */

const HALF: [RegExp, string][] = [
  // 長音（全角・半角）、全角ハイフンマイナス、マイナス記号、各種のハイフン・ダッシュ
  // （日本語入力は、数字の前の「ー」を「−」に置き換えることがある）
  [/[ーｰ－−‐‑‒–—―]/g, '-'],
  [/＋/g, '+'],
  [/[＊×✕✖]/g, '*'],
  [/[／÷]/g, '/'],
  [/[．。]/g, '.'],
];

/** 全角の数字・記号を半角にし、数値と計算に使わない文字を除く */
export function normalizeNumberText(text: string): string {
  const half = HALF.reduce((s, [from, to]) => s.replace(from, to), text);
  return half
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9.+\-*/]/g, '');
}

/** 計算を含まない、ただの数字か */
export const isPlainNumber = (text: string) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text);

/** 計算が書かれているか（「-」だけなど、数字の打ち始めは含めない） */
export const isCalculation = (text: string) => /[^+-].*[+\-*/]|[*/]/.test(text);

/**
 * 計算する（掛け算・割り算が先）。書きかけ・0 での割り算など、答えの出ないものは null。
 * 途中では丸めない
 */
export function calculate(text: string): number | null {
  const tokens = text.match(/\d+\.?\d*|\.\d+|[+\-*/]/g) ?? [];
  // 「1.2.3」のように、数字として読めない部分が残っていないか
  if (tokens.join('') !== text) return null;
  let i = 0;
  const factor = (): number => {
    let sign = 1;
    while (tokens[i] === '-' || tokens[i] === '+') if (tokens[i++] === '-') sign = -sign;
    const token = tokens[i++];
    return token === undefined ? NaN : sign * Number(token);
  };
  const term = (): number => {
    let v = factor();
    while (tokens[i] === '*' || tokens[i] === '/')
      v = tokens[i++] === '*' ? v * factor() : v / factor();
    return v;
  };
  let v = term();
  while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + term() : v - term();
  return i === tokens.length && Number.isFinite(v) ? v : null;
}

/** step の細かさに四捨五入する（負の数は、符号を除いて四捨五入する） */
export function roundToStep(value: number, step = 1): number {
  const decimals = step < 1 ? Math.min(6, Math.ceil(-Math.log10(step))) : 0;
  const f = 10 ** decimals;
  // 1.005 * 100 = 100.49999… のような、計算の誤差で切り捨てにならないようにする
  const scaled = Number((Math.abs(value) * f).toPrecision(12));
  return (Math.sign(value) * Math.round(scaled)) / f || 0;
}
