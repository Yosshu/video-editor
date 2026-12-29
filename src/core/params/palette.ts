/** 色の一覧（色の欄を押したときに最初に出すもの） */

/** 基本の色。左から並べ、それぞれの下に濃淡を出す */
const BASE = [
  '#ffffff',
  '#000000',
  '#8a8f98',
  '#1f3a5f',
  '#4f8cff',
  '#14a3a8',
  '#3aa655',
  '#f2b705',
  '#e5484d',
  '#8b5cf6',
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

/** 1 行に並べる数 */
export const PALETTE_COLUMNS = BASE.length;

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

function shades(color: string): string[] {
  // 白は暗くするだけ、黒は明るくするだけ
  if (color === '#ffffff')
    return [0.05, 0.15, 0.25, 0.35, 0.45].map((k) => mixColor(color, 'black', k));
  if (color === '#000000')
    return [0.5, 0.35, 0.25, 0.15, 0.05].map((k) => mixColor(color, 'white', k));
  return [
    ...[0.8, 0.6, 0.4].map((k) => mixColor(color, 'white', k)),
    ...[0.25, 0.5].map((k) => mixColor(color, 'black', k)),
  ];
}

const columns = BASE.map((c) => [c, ...shades(c)]);

/** 基本の色と濃淡。行ごとに左から並べたもの */
export const BASIC_COLORS = columns[0].flatMap((_, row) => columns.map((c) => c[row]));
