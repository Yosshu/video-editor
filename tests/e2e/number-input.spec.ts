import { expect, test, type Page } from '@playwright/test';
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

test.describe('数値の欄で計算する', () => {
  test.beforeEach(async ({ page }) => {
    await disableFileSystemAccess(page);
    await page.goto('./');
    await addObjectAt(page, '図形を追加', 1, 10);
  });

  const enter = async (page: Page, name: string, text: string) => {
    const field = page.getByRole('spinbutton', { name, exact: true });
    await field.click();
    await field.press('Control+a');
    await page.keyboard.type(text);
    await field.press('Enter');
    return field;
  };

  test('Enter で答えになり、欄の細かさと範囲に合わせる', async ({ page }) => {
    await expect(await enter(page, 'X', '2+3*4')).toHaveValue('14');
    await expect(await enter(page, 'X', '1000/3')).toHaveValue('333');
    await expect(await enter(page, 'X', '３×−５')).toHaveValue('-15');
    await expect(await enter(page, '拡大率', '100/3')).toHaveValue('33.3');
    await expect(await enter(page, '不透明度', '50*3')).toHaveValue('100');
  });

  test('答えの出ない計算は、元の値に戻す', async ({ page }) => {
    await enter(page, 'X', '50');
    for (const bad of ['8/0', '5+', '7//2'])
      await expect(await enter(page, 'X', bad)).toHaveValue('50');
  });

  test('打っている間は元の値のままで、ほかの所を押すと、その前の時刻に反映する', async ({
    page,
  }) => {
    const x = await enter(page, 'X', '50');
    await page.getByRole('button', { name: 'Xに動きを付ける' }).click();
    await x.click();
    await x.press('Control+a');
    await page.keyboard.type('20*4');
    await expect(page.getByRole('slider', { name: 'X（スライダー）', exact: true })).toHaveValue(
      '50',
    );
    // 再生位置を動かしても、キーフレームは増えず、元の時刻の値が変わる
    const ruler = (await page.getByTestId('timeline-ruler').boundingBox())!;
    await page.mouse.click(ruler.x + 200, ruler.y + 10);
    await expect(page.locator('.lane-key')).toHaveCount(1);
    await expect(x).toHaveValue('80');
  });

  test('上下ボタンと矢印キーで 1 段ずつ変えられる', async ({ page }) => {
    const x = await enter(page, 'X', '50');
    await x.press('ArrowUp');
    await expect(x).toHaveValue('51');
    await x.press('ArrowDown');
    await x.press('ArrowDown');
    await expect(x).toHaveValue('49');
    const up = page.locator('.number-box', { has: x }).locator('.number-steps span').first();
    await up.click();
    await expect(x).toHaveValue('50');
  });
});

test('動画全体の幅も、計算で決められる', async ({ page }) => {
  await page.goto('./');
  const width = page.getByRole('spinbutton', { name: '幅', exact: true });
  await width.fill('1920/2');
  await width.press('Tab');
  await expect(width).toHaveValue('960');
});
