import { anchorDir } from '../../core/objects/geometry';
import type { ResolvedParams } from '../../core/evaluate/evaluate';
import type { Particle } from '../../core/particles/particles';
import { parseTaggedLines, parseTags, type TextStyle } from '../../core/text/tags';
import { parseColor } from '../render/gl';

/** テキスト・図形をビットマップにした結果 */
export interface Raster {
  canvas: OffscreenCanvas;
  /** シーン座標での大きさ */
  width: number;
  height: number;
}

/** contentWidth・contentHeight は、文字（枠があれば枠）の大きさ。縁取りや影の余白を含まない */
export interface TextRaster extends Raster {
  contentWidth: number;
  contentHeight: number;
}

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
]);

export function cssFontFamily(family: string): string {
  const names = family
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) =>
      GENERIC_FAMILIES.has(f) || /^["'].*["']$/.test(f) ? f : `"${f.replace(/"/g, '')}"`,
    );
  if (!names.some((n) => GENERIC_FAMILIES.has(n))) names.push('sans-serif');
  return names.join(', ');
}

export function textFont(p: ResolvedParams, scale: number): string {
  const size = Math.max(1, Number(p.size) * scale);
  return `${p.italic ? 'italic ' : ''}${p.bold ? 'bold ' : ''}${size}px ${cssFontFamily(String(p.font))}`;
}

/** タグで変えた部分も含めて、描画に使うすべてのフォント */
export function textFonts(p: ResolvedParams): string[] {
  const styles = parseTags(String(p.text)).map((r) => r.style);
  return [...new Set([textFont(p, 1), ...styles.map((s) => textFont(withStyle(p, s), 1))])];
}

/** 全体の設定に、タグで指定した書式を重ねる */
const withStyle = (p: ResolvedParams, style: TextStyle): ResolvedParams => ({ ...p, ...style });

function createCanvas(width: number, height: number): OffscreenCanvas {
  return new OffscreenCanvas(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height)));
}

/** テキストを描画する。中心は文字のまとまりの中心 */
export function rasterizeText(
  p: ResolvedParams,
  scale: number,
  /** 先頭から何文字まで表示するか（1 文字ずつ表示。配置は全文で決める） */
  visibleChars = Infinity,
): TextRaster {
  const baseSize = Number(p.size) * scale;
  const lineRatio = Number(p.lineHeight) / 100;
  const letterSpacing = Number(p.letterSpacing) * scale;
  const outline = Number(p.outlineWidth) * scale;
  const shadow = p.shadow === true;
  const shadowX = shadow ? Number(p.shadowX) * scale : 0;
  const shadowY = shadow ? Number(p.shadowY) * scale : 0;
  const shadowBlur = shadow ? Number(p.shadowBlur) * scale : 0;

  const measure = createCanvas(1, 1).getContext('2d')!;
  measure.letterSpacing = `${letterSpacing}px`;
  measure.textBaseline = 'alphabetic';
  /** 文字の上下の中央から、文字の下の線（ベースライン）までの長さ */
  const baselineDrop = (font: string, size: number) => {
    measure.font = font;
    const ascent = measure.measureText('x').fontBoundingBoxAscent;
    measure.textBaseline = 'middle';
    const fromMiddle = measure.measureText('x').fontBoundingBoxAscent;
    measure.textBaseline = 'alphabetic';
    return Number.isFinite(ascent - fromMiddle) ? ascent - fromMiddle : size * 0.35;
  };

  // 行ごとに、書式のまとまりを左から並べる。大きさが混ざる行は、一番大きい文字に高さを合わせ、下をそろえる
  let blockHeight = 0;
  const lines = parseTaggedLines(String(p.text)).map((runs) => {
    let width = 0;
    const parts = runs.map(({ text, style }) => {
      const q = withStyle(p, style);
      const font = textFont(q, scale);
      const size = Number(q.size) * scale;
      const drop = runs.length > 1 ? baselineDrop(font, size) : 0;
      measure.font = font;
      const x = width;
      width += measure.measureText(text).width;
      return { text, style: q, font, size, drop, x };
    });
    const tallest = parts.reduce<(typeof parts)[number] | null>(
      (a, b) => (a && a.size >= b.size ? a : b),
      null,
    );
    const height = (tallest?.size ?? baseSize) * lineRatio;
    const line = { parts, width, middle: blockHeight + height / 2, drop: tallest?.drop ?? 0 };
    blockHeight += Math.max(height, 1);
    return line;
  });
  const blockWidth = Math.max(1, ...lines.map((l) => l.width));
  const maxSize = Math.max(baseSize, ...lines.flatMap((l) => l.parts.map((r) => r.size)));

  const boxFill = p.boxFill === true;
  const boxLine = Number(p.boxLineWidth) * scale;
  const hasBox = (boxFill || boxLine > 0) && lines.some((l) => l.width > 0);
  const boxPadding = Number(p.boxPadding) * scale;

  // 縁取り・影・枠がはみ出す分の余白（中心を保つため上下左右で同じにする）
  const pad = Math.ceil(
    Math.max(
      outline +
        Math.max(Math.abs(shadowX), Math.abs(shadowY)) +
        shadowBlur * 2 +
        maxSize * 0.15 +
        2,
      hasBox ? boxPadding + boxLine + 2 : 0,
    ),
  );
  const canvas = createCanvas(blockWidth + pad * 2, blockHeight + pad * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.letterSpacing = `${letterSpacing}px`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // 行の寄せ方。揃えを選んでいない編集ファイルでは、align の値を使う
  const { hx } = anchorDir(p.anchor);
  const align = p.anchor ? (hx < 0 ? 'left' : hx > 0 ? 'right' : 'center') : String(p.align);
  const xFor = (w: number) => {
    if (align === 'left') return pad;
    if (align === 'right') return pad + blockWidth - w;
    return pad + (blockWidth - w) / 2;
  };

  // 表示する文字数を先頭から割り振る
  let remaining = visibleChars;
  const parts = lines.flatMap((line) =>
    line.parts.map((part) => {
      const chars = Array.from(part.text);
      const shown = chars.slice(0, Math.max(0, remaining)).join('');
      remaining -= chars.length;
      return {
        ...part,
        text: shown,
        x: xFor(line.width) + part.x,
        y: pad + line.middle + line.drop - part.drop,
      };
    }),
  );
  type Part = (typeof parts)[number];
  const drawPass = (fn: (part: Part) => void) => {
    for (const part of parts) {
      if (!part.text) continue;
      ctx.font = part.font;
      fn(part);
    }
  };

  if (hasBox) {
    // 枠線は、余白の外側に描く
    const grow = boxPadding + boxLine / 2;
    const w = blockWidth + grow * 2;
    const h = blockHeight + grow * 2;
    const radius = Number(p.boxRadius) * scale;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(
      pad - grow,
      pad - grow,
      w,
      h,
      radius > 0 ? Math.min(radius + boxLine / 2, w / 2, h / 2) : 0,
    );
    if (boxFill) {
      ctx.globalAlpha = Math.min(1, Math.max(0, Number(p.boxOpacity) / 100));
      ctx.fillStyle = String(p.boxColor);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (boxLine > 0) {
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = String(p.boxLineColor);
      ctx.lineWidth = boxLine;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 文字に沿って下線・取り消し線を引く。grow は縁取りの分だけ太らせる量 */
  const drawRules = ({ text, x, y, size, style }: Part, grow: number) => {
    // 文字の中央からの位置
    const offsets = [
      ...(style.underline === true ? [size * 0.46] : []),
      ...(style.strikethrough === true ? [size * 0.04] : []),
    ];
    if (offsets.length === 0) return;
    const height = Math.max(1, size * 0.06);
    const w = ctx.measureText(text).width;
    for (const offset of offsets)
      ctx.fillRect(x - grow, y + offset - height / 2 - grow, w + grow * 2, height + grow * 2);
  };
  const drawOutline = (part: Part) => {
    ctx.strokeText(part.text, part.x, part.y);
    drawRules(part, outline);
  };
  const drawFill = (part: Part) => {
    ctx.fillStyle = String(part.style.color);
    ctx.fillText(part.text, part.x, part.y);
    drawRules(part, 0);
  };
  /** 影を付けて描く。書式が分かれているときは、隣の文字に影がかぶるので、影の後に描き直す */
  const drawWithShadow = (fn: (part: Part) => void) => {
    if (shadow) {
      ctx.shadowColor = String(p.shadowColor);
      ctx.shadowOffsetX = shadowX;
      ctx.shadowOffsetY = shadowY;
      ctx.shadowBlur = shadowBlur;
    }
    drawPass(fn);
    ctx.shadowColor = 'transparent';
    if (shadow && lines.some((l) => l.parts.length > 1)) drawPass(fn);
  };

  if (outline > 0) {
    ctx.strokeStyle = String(p.outlineColor);
    ctx.lineWidth = outline * 2;
    ctx.fillStyle = String(p.outlineColor);
    drawWithShadow(drawOutline);
    drawPass(drawFill);
  } else {
    drawWithShadow(drawFill);
  }

  const edge = hasBox ? (boxPadding + boxLine) * 2 : 0;
  return {
    canvas,
    width: canvas.width / scale,
    height: canvas.height / scale,
    contentWidth: (blockWidth + edge) / scale,
    contentHeight: (blockHeight + edge) / scale,
  };
}

function polygonPoints(
  sides: number,
  w: number,
  h: number,
  cx: number,
  cy: number,
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
    pts.push([cx + (Math.cos(a) * w) / 2, cy + (Math.sin(a) * h) / 2]);
  }
  return pts;
}

function starPoints(
  w: number,
  h: number,
  cx: number,
  cy: number,
  inner: number,
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push([cx + (Math.cos(a) * w * r) / 2, cy + (Math.sin(a) * h * r) / 2]);
  }
  return pts;
}

/** 図形を描画する。中心は図形の中心 */
export function rasterizeShape(p: ResolvedParams, scale: number): Raster {
  const w = Math.max(1, Number(p.width) * scale);
  const h = Math.max(1, Number(p.height) * scale);
  const stroke = Number(p.strokeWidth) * scale;
  const pad = 2;
  const canvas = createCanvas(w + pad * 2, h + pad * 2);
  const ctx = canvas.getContext('2d')!;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  // ライン幅は図形の内側に収める
  const inset = stroke > 0 ? stroke / 2 : 0;
  const iw = Math.max(0, w - inset * 2);
  const ih = Math.max(0, h - inset * 2);

  ctx.beginPath();
  switch (String(p.shape)) {
    case 'ellipse':
      ctx.ellipse(cx, cy, iw / 2, ih / 2, 0, 0, Math.PI * 2);
      break;
    case 'triangle':
    case 'pentagon':
    case 'hexagon':
    case 'star': {
      const pts =
        p.shape === 'star'
          ? starPoints(iw, ih, cx, cy, Number(p.starInner) / 100)
          : polygonPoints(
              { triangle: 3, pentagon: 5, hexagon: 6 }[String(p.shape) as 'triangle'],
              iw,
              ih,
              cx,
              cy,
            );
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      break;
    }
    default: {
      const r = Math.min(Number(p.cornerRadius) * scale, iw / 2, ih / 2);
      ctx.roundRect(cx - iw / 2, cy - ih / 2, iw, ih, Math.max(0, r));
    }
  }
  if (stroke > 0) {
    ctx.strokeStyle = String(p.color);
    ctx.lineWidth = stroke;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    ctx.fillStyle = String(p.color);
    ctx.fill();
  }
  return { canvas, width: canvas.width / scale, height: canvas.height / scale };
}

/** 単色（シーン全体の大きさの四角形）。拡大しても色は変わらないので 1px で足りる */
export function rasterizeSolid(p: ResolvedParams): OffscreenCanvas {
  const canvas = createCanvas(1, 1);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = String(p.color);
  ctx.fillRect(0, 0, 1, 1);
  return canvas;
}

/** オブジェクトごとに直近の描画結果を覚えておき、内容が同じなら使い回す */
/** 波形の振幅データ（一定間隔ごとの最大値） */
export interface WavePeaks {
  data: Float32Array;
  /** 1 秒あたりの区間数 */
  rate: number;
}

/** 素材内の時刻 [from, to)（秒）の振幅の最大値 */
function peakBetween(peaks: WavePeaks, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from * peaks.rate));
  const b = Math.min(peaks.data.length, Math.max(a + 1, Math.ceil(to * peaks.rate)));
  let m = 0;
  for (let i = a; i < b; i++) if (peaks.data[i] > m) m = peaks.data[i];
  return m;
}

/**
 * 音声波形を描画する。time は素材内の今の時刻（秒）、speed はその素材の再生速度。
 * peaks がなければ（読み込み中など）枠の大きさだけの透明な画像にする
 */
export function rasterizeWave(
  p: ResolvedParams,
  scale: number,
  peaks: WavePeaks | undefined,
  time: number,
  speed: number,
): Raster {
  const w = Math.max(1, Number(p.width) * scale);
  const h = Math.max(1, Number(p.height) * scale);
  const canvas = createCanvas(w, h);
  const result = { canvas, width: Number(p.width), height: Number(p.height) };
  if (!peaks) return result;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = String(p.color);
  ctx.strokeStyle = String(p.color);
  const style = String(p.style);
  const count =
    style === 'line' ? Math.max(2, Math.round(w / 3)) : Math.max(2, Math.round(Number(p.bars)));
  // 表示する素材内の区間（再生速度の分だけ広がる）
  const span = Math.max(0.01, Number(p.window)) * Math.max(0.01, Math.abs(speed));
  const start = time - (p.align === 'end' ? span : span / 2);
  const gain = Number(p.sensitivity) / 100;
  const values = Array.from({ length: count }, (_, i) =>
    Math.min(
      1,
      peakBetween(peaks, start + (span * i) / count, start + (span * (i + 1)) / count) * gain,
    ),
  );
  const step = w / count;
  if (style === 'line') {
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    values.forEach((v, i) => ctx.lineTo((i + 0.5) * step, h / 2 - (v * h) / 2));
    ctx.lineTo(w, h / 2);
    for (let i = count - 1; i >= 0; i--) ctx.lineTo((i + 0.5) * step, h / 2 + (values[i] * h) / 2);
    ctx.closePath();
    ctx.fill();
    return result;
  }
  const barW = Math.max(1, step * 0.65);
  values.forEach((v, i) => {
    const x = i * step + (step - barW) / 2;
    const bh = Math.max(scale, v * h);
    if (style === 'mirror') ctx.fillRect(x, (h - bh) / 2, barW, bh);
    else ctx.fillRect(x, h - bh, barW, bh);
  });
  return result;
}

/** 粒子を描く範囲の上限（中心から上下左右それぞれ、px） */
const MAX_PARTICLE_EXTENT = 4096;

/**
 * パーティクルを描画する。画像の中心が発生位置になるよう、上下・左右に同じだけ広げた大きさにする
 */
export function rasterizeParticles(
  particles: Particle[],
  p: ResolvedParams,
  scale: number,
): Raster {
  let ex = 1;
  let ey = 1;
  for (const q of particles) {
    ex = Math.max(ex, Math.abs(q.x) + q.size);
    ey = Math.max(ey, Math.abs(q.y) + q.size);
  }
  ex = Math.min(ex, MAX_PARTICLE_EXTENT);
  ey = Math.min(ey, MAX_PARTICLE_EXTENT);
  const canvas = createCanvas(ex * 2 * scale, ey * 2 * scale);
  const result = { canvas, width: canvas.width / scale, height: canvas.height / scale };
  const ctx = canvas.getContext('2d')!;
  const c1 = parseColor(String(p.color)).map((v) => v * 255);
  const c2 = parseColor(String(p.color2)).map((v) => v * 255);
  const colorOf = (mix: number) =>
    `rgb(${c1.map((v, i) => Math.round(v + (c2[i] - v) * mix)).join(',')})`;
  const shape = String(p.shape);
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  for (const q of particles) {
    const r = (q.size * scale) / 2;
    if (r <= 0 || q.opacity <= 0) continue;
    const x = cx + q.x * scale;
    const y = cy + q.y * scale;
    const color = colorOf(q.mix);
    ctx.globalAlpha = Math.min(1, q.opacity);
    if (shape === 'glow') {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      continue;
    }
    ctx.fillStyle = color;
    if (shape === 'circle') {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((q.rotation * Math.PI) / 180);
    if (shape === 'star') {
      ctx.beginPath();
      starPoints(r * 2, r * 2, 0, 0, 0.45).forEach(([px, py], i) =>
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py),
      );
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(-r, -r, r * 2, r * 2);
    }
    ctx.restore();
  }
  return result;
}

export class RasterCache {
  private entries = new Map<string, { key: string; raster: Raster }>();

  get<T extends Raster>(objectId: string, key: string, create: () => T): T {
    const hit = this.entries.get(objectId);
    if (hit && hit.key === key) return hit.raster as T;
    const raster = create();
    this.entries.set(objectId, { key, raster });
    return raster;
  }

  prune(activeIds: ReadonlySet<string>): void {
    for (const id of this.entries.keys()) if (!activeIds.has(id)) this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
  }
}
