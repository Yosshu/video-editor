/** 色の一覧（色の欄を押したときに最初に出すもの） */

/** 白から黒まで */
const NEUTRALS = ['#ffffff', '#dcdee2', '#b4b8bf', '#80858e', '#44484f', '#000000'];

/** 濃淡のもとの色（虹の順） */
const HUES = [
  '#e5484d',
  '#f0803c',
  '#f2b705',
  '#3aa655',
  '#14a3a8',
  '#2fa8e0',
  '#4f8cff',
  '#8b5cf6',
  '#e0559b',
];

/** 標準の色（はっきりした色） */
export const STANDARD_COLORS = [
  '#c00000',
  '#ff0000',
  '#ff8000',
  '#ffff00',
  '#80e000',
  '#00a040',
  '#00c8ff',
  '#0060ff',
  '#001f7f',
  '#8000ff',
];

/** color に白（黒）を amount（0〜1）だけ混ぜる */
export function mixColor(color: string, target: 'white' | 'black', amount: number): string {
  const to = target === 'white' ? 255 : 0;
  const part = (i: number) => {
    const v = parseInt(color.slice(i, i + 2), 16);
    return Math.round(v + (to - v) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(1)}${part(3)}${part(5)}`;
}

/** 1 列分。どの列も、上から下へ明るい色から暗い色に並べる */
const shades = (color: string) => [
  mixColor(color, 'white', 0.8),
  mixColor(color, 'white', 0.55),
  mixColor(color, 'white', 0.28),
  color,
  mixColor(color, 'black', 0.3),
  mixColor(color, 'black', 0.55),
];

const columns = [NEUTRALS, ...HUES.map(shades)];

/** 1 行に並べる数 */
export const PALETTE_COLUMNS = columns.length;

/** 基本の色。行ごとに左から並べたもの */
export const BASIC_COLORS = NEUTRALS.flatMap((_, row) => columns.map((c) => c[row]));
