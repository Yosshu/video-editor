import { describe, expect, it } from 'vitest';
import { escapeTags, parseTaggedLines, parseTags, plainText, toggleTag } from './tags';

const only = (text: string) => [{ text, style: {} }];

describe('テキストの書式のタグ', () => {
  it('7 種類のタグを読む', () => {
    const styleOf = (text: string) => parseTags(text)[0];
    expect(styleOf('<b>a</b>')).toEqual({ text: 'a', style: { bold: true } });
    expect(styleOf('<i>a</i>')).toEqual({ text: 'a', style: { italic: true } });
    expect(styleOf('<u>a</u>')).toEqual({ text: 'a', style: { underline: true } });
    expect(styleOf('<s>a</s>')).toEqual({ text: 'a', style: { strikethrough: true } });
    expect(styleOf('<#FF0000>a</#>')).toEqual({ text: 'a', style: { color: '#ff0000' } });
    expect(styleOf('<size=96>a</size>')).toEqual({ text: 'a', style: { size: 96 } });
    expect(styleOf('<font="Noto Sans JP">a</font>')).toEqual({
      text: 'a',
      style: { font: 'Noto Sans JP' },
    });
  });

  it('書き方が違うものや、相手のないものは文字のまま', () => {
    for (const s of [
      '<font=Noto Sans JP>a</font>',
      '<font=“Noto Sans JP”>a</font>',
      "<font='Arial'>a</font>",
      '<font="">a</font>',
      '<size=大>a</size>',
      '<size=0>a</size>',
      '<size=96px>a</size>',
      '<#f00>a</#>',
      '<B>a</B>',
      '< b>a</b>',
      '<b>a',
      'a</b>',
      '</b>a<b>',
      '1 < 2 <3',
    ])
      expect(parseTags(s), s).toEqual(only(s));
  });

  it('重ねられて、閉じる順番は問わない。同じ種類なら内側が勝つ', () => {
    expect(parseTags('<b>あ<i>い</b>う</i>え')).toEqual([
      { text: 'あ', style: { bold: true } },
      { text: 'い', style: { bold: true, italic: true } },
      { text: 'う', style: { italic: true } },
      { text: 'え', style: {} },
    ]);
    expect(parseTags('<#ff0000>あ<#0000ff>い</#>う</#>').map((r) => r.style.color)).toEqual([
      '#ff0000',
      '#0000ff',
      '#ff0000',
    ]);
  });

  it('\\ を付けると、タグの形の文字を表示できる', () => {
    expect(plainText('\\<b>a\\</b>')).toBe('<b>a</b>');
    expect(plainText('a\\b')).toBe('a\\b');
    for (const s of ['<b>a</b>', '\\<b>', '<b>', 'ただの文字', '<b><i>x</b> \\<u></u>'])
      expect(plainText(escapeTags(s))).toBe(s);
    expect(escapeTags('1 < 2 <b>')).toBe('1 < 2 <b>');
  });

  it('行をまたげる', () => {
    expect(parseTaggedLines('a<b>b\r\n\nc</b>')).toEqual([
      [
        { text: 'a', style: {} },
        { text: 'b', style: { bold: true } },
      ],
      [],
      [{ text: 'c', style: { bold: true } }],
    ]);
  });

  it('選んだ範囲を囲み、もう一度で外す。色などは書き換える', () => {
    const bold = toggleTag('今日は特別な日', 3, 6, 'b');
    expect(bold).toEqual({ text: '今日は<b>特別な</b>日', start: 6, end: 9 });
    const red = toggleTag(bold.text, bold.start, bold.end, '#ff0000');
    expect(red.text).toBe('今日は<b><#ff0000>特別な</#></b>日');
    const blue = toggleTag(red.text, red.start, red.end, '#0000ff');
    expect(blue.text).toBe('今日は<b><#0000ff>特別な</#></b>日');
    const off = toggleTag(blue.text, blue.start, blue.end, 'b');
    expect(off.text).toBe('今日は<#0000ff>特別な</#>日');
    expect(off.text.slice(off.start, off.end)).toBe('特別な');
  });
});
