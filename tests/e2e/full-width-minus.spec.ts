import { expect, test } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess } from './helpers';

test('数値の欄で、全角のマイナスを「-」として受け付ける', async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, '図形を追加', 1, 10);
  const x = page.getByRole('spinbutton', { name: 'X', exact: true });
  const cdp = await page.context().newCDPSession(page);
  /** 日本語入力で変換中の文字を出してから、確定する */
  const ime = async (text: string) => {
    const at = { selectionStart: text.length, selectionEnd: text.length };
    await cdp.send('Input.imeSetComposition', { text, ...at });
    await cdp.send('Input.insertText', { text });
  };

  // 長音と、日本語入力が置き換えるマイナス記号など
  for (const minus of ['ー', '−', '－', '―']) {
    await x.fill('50');
    await x.press('Control+a');
    await ime(`${minus}３６９`);
    await expect(x).toHaveValue('-369');
  }
  // 数字の前に、マイナスだけを足す
  await x.fill('50');
  await x.press('Home');
  await ime('−');
  await expect(x).toHaveValue('-50');
  // マイナスだけを先に確定し、続けて数字を打つ
  await x.press('Control+a');
  await x.press('Delete');
  await ime('−');
  await ime('１２');
  await expect(x).toHaveValue('-12');
  // ほかの文字は、これまでどおり除く
  await x.press('Control+a');
  await ime('あああ１位いい４おおdf５');
  await expect(x).toHaveValue('145');
  // 日本語入力を通さない入力（貼り付けなど）
  await x.press('Control+a');
  await page.keyboard.insertText('−７');
  await expect(x).toHaveValue('-7');
  // 入力欄を離れても、負の値のまま
  await x.press('Tab');
  await expect(x).toHaveValue('-7');
});
