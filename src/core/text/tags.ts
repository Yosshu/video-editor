/**
 * テキストの中に書く書式のタグ。
 *
 * <b> <i> <u> <s> <#ff0000> <size=96> <font="フォント名"> で始め、</b> や </#> で閉じる。
 * 書き方が少しでも違うもの、相手のないものは、タグとして扱わず文字のまま表示する。
 * どれも範囲を表すだけなので、閉じる順番は問わない。\<b> と書くと、<b> という文字になる
 */

export type TagKind = 'b' | 'i' | 'u' | 's' | '#' | 'size' | 'font';

export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  color?: string;
  size?: number;
  font?: string;
}

/** 同じ書式の、ひとまとまりの文字 */
export interface TextRun {
  text: string;
  style: TextStyle;
}

export const TAG_SIZE_MIN = 1;
export const TAG_SIZE_MAX = 2000;

const OPEN = '[bius]|#[0-9a-fA-F]{6}|size=\\d+(?:\\.\\d+)?|font="[^"\\n]+"';
const CLOSE = '/(?:[bius#]|size|font)';

interface Tag {
  kind: TagKind;
  close: boolean;
  start: number;
  end: number;
  style: TextStyle;
  /** 前に \ が付いていて、文字として表示するもの */
  escaped: boolean;
}

/** タグの中身（< と > の間）を読む。値が範囲の外なら null */
function readTag(body: string): Pick<Tag, 'kind' | 'close' | 'style'> | null {
  if (body[0] === '/') return { kind: body.slice(1) as TagKind, close: true, style: {} };
  const open = (kind: TagKind, style: TextStyle) => ({ kind, close: false, style });
  if (body[0] === '#') return open('#', { color: body.toLowerCase() });
  if (body.startsWith('size=')) {
    const size = Number(body.slice(5));
    return size >= TAG_SIZE_MIN && size <= TAG_SIZE_MAX ? open('size', { size }) : null;
  }
  if (body.startsWith('font=')) return open('font', { font: body.slice(6, -1) });
  switch (body) {
    case 'b':
      return open('b', { bold: true });
    case 'i':
      return open('i', { italic: true });
    case 'u':
      return open('u', { underline: true });
    default:
      return open('s', { strikethrough: true });
  }
}

function findTags(text: string): Tag[] {
  const tags: Tag[] = [];
  for (const m of text.matchAll(new RegExp(`(\\\\?)<(${OPEN}|${CLOSE})>`, 'g'))) {
    const tag = readTag(m[2]);
    if (tag)
      tags.push({ ...tag, start: m.index, end: m.index + m[0].length, escaped: m[1] !== '' });
  }
  return tags;
}

/** 開始と終了がそろっているタグだけを選ぶ（終了は、直前の同じ種類の開始と組にする） */
function pairedTags(tags: Tag[]): Map<Tag, Tag> {
  const pairs = new Map<Tag, Tag>();
  const opened = new Map<TagKind, Tag[]>();
  for (const tag of tags) {
    if (tag.escaped) continue;
    const stack = opened.get(tag.kind) ?? [];
    opened.set(tag.kind, stack);
    if (!tag.close) {
      stack.push(tag);
      continue;
    }
    const start = stack.pop();
    if (start) pairs.set(tag, start).set(start, tag);
  }
  return pairs;
}

/** 文字を、同じ書式のまとまりに分ける */
export function parseTags(text: string): TextRun[] {
  if (!text.includes('<')) return [{ text, style: {} }];
  const tags = findTags(text);
  const pairs = pairedTags(tags);
  const runs: TextRun[] = [];
  let active: Tag[] = [];
  const push = (s: string) => {
    if (s) runs.push({ text: s, style: Object.assign({}, ...active.map((a) => a.style)) });
  };
  let from = 0;
  for (const tag of tags) {
    if (tag.escaped) {
      // \ だけを取り除く
      push(text.slice(from, tag.start));
      from = tag.start + 1;
      continue;
    }
    const pair = pairs.get(tag);
    if (!pair) continue;
    push(text.slice(from, tag.start));
    from = tag.end;
    active = tag.close ? active.filter((a) => a !== pair) : [...active, tag];
  }
  push(text.slice(from));
  return runs;
}

/** タグを除いた、実際に表示する文字 */
export function plainText(text: string): string {
  return parseTags(text)
    .map((r) => r.text)
    .join('');
}

/** 行ごとに分ける */
export function parseTaggedLines(text: string): TextRun[][] {
  const lines: TextRun[][] = [[]];
  for (const run of parseTags(text.replace(/\r\n?/g, '\n')))
    run.text.split('\n').forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ text: part, style: run.style });
    });
  return lines;
}

/** タグの形をした部分があっても、そのまま文字として表示されるようにする */
export function escapeTags(text: string): string {
  if (plainText(text) === text) return text;
  let out = '';
  let from = 0;
  for (const tag of findTags(text)) {
    out += `${text.slice(from, tag.start)}\\`;
    from = tag.start;
  }
  return out + text.slice(from);
}

export interface TagEdit {
  text: string;
  /** 書式を付けた文字の範囲（タグを含まない） */
  start: number;
  end: number;
}

/**
 * start〜end の文字をタグで囲む。すぐ外側に同じ種類のタグがあれば、
 * 値のないもの（太字など）は外し、値のあるもの（色など）は書き換える
 */
export function toggleTag(text: string, start: number, end: number, body: string): TagEdit {
  const kind = readTag(body)!.kind;
  const pairs = pairedTags(findTags(text));
  // すぐ外側に続いているタグを、内側から順に調べる
  let left = start;
  let right = end;
  const opens: Tag[] = [];
  const closes: Tag[] = [];
  for (let found = true; found;) {
    found = false;
    for (const tag of pairs.keys()) {
      if (!tag.close && tag.end === left) {
        opens.push(tag);
        left = tag.start;
        found = true;
      } else if (tag.close && tag.start === right) {
        closes.push(tag);
        right = tag.end;
        found = true;
      }
    }
  }
  const open = opens.find((o) => o.kind === kind && closes.includes(pairs.get(o)!));
  if (open) {
    const close = pairs.get(open)!;
    const hasValue = kind === '#' || kind === 'size' || kind === 'font';
    const nextOpen = hasValue ? `<${body}>` : '';
    const nextClose = hasValue ? `</${kind}>` : '';
    const shift = nextOpen.length - (open.end - open.start);
    return {
      text:
        text.slice(0, open.start) +
        nextOpen +
        text.slice(open.end, close.start) +
        nextClose +
        text.slice(close.end),
      start: start + shift,
      end: end + shift,
    };
  }
  const head = `<${body}>`;
  return {
    text: `${text.slice(0, start)}${head}${text.slice(start, end)}</${kind}>${text.slice(end)}`,
    start: start + head.length,
    end: end + head.length,
  };
}
