import { expect, test } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, previewPixel } from './helpers';

const BLACK = [0, 0, 0];
const BLUE = [79, 140, 255];
const WHITE = [255, 255, 255];

test('テキストの枠を塗りつぶし、枠線を付けられる', async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, 'テキストを追加', 1, 10);
  const spin = (name: string) => page.getByRole('spinbutton', { name, exact: true });
  // 1 行の高さは 100 × 120% = 120px。枠の上端は、中央から 60 + 余白
  await spin('サイズ').fill('100');
  const above = (px: number) => previewPixel(page, 0.5, 0.5 - px / 1080);

  // 余白や色は、枠を付けるまで出さない
  await expect(spin('余白')).toHaveCount(0);
  await expect.poll(() => above(80)).toEqual(BLACK);

  await page.getByLabel('塗りつぶし', { exact: true }).check();
  await spin('余白').fill('40');
  await expect.poll(() => above(90)).toEqual(BLUE);
  await expect.poll(() => above(108)).toEqual(BLACK);

  // 枠線は、余白の外側に付く
  await spin('枠線の太さ（0でなし）').fill('20');
  await expect.poll(() => above(90)).toEqual(BLUE);
  await expect.poll(() => above(110)).toEqual(WHITE);
  await expect.poll(() => above(130)).toEqual(BLACK);

  // 塗りつぶしだけを薄くできる
  await spin('塗りつぶしの不透明度').fill('0');
  await expect.poll(() => above(90)).toEqual(BLACK);
  await expect.poll(() => above(110)).toEqual(WHITE);
});

test('下線と取り消し線を引ける', async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, 'テキストを追加', 1, 10);
  await page.getByRole('spinbutton', { name: 'サイズ', exact: true }).fill('100');
  await expect.poll(() => previewPixel(page, 0.5, 0.5 + 46 / 1080)).toEqual(BLACK);
  await page.getByLabel('下線', { exact: true }).check();
  await expect.poll(() => previewPixel(page, 0.5, 0.5 + 46 / 1080)).toEqual(WHITE);
  await page.getByLabel('取り消し線', { exact: true }).check();
  for (const x of [-100, -50, 0, 50, 100])
    await expect.poll(() => previewPixel(page, 0.5 + x / 1920, 0.5 + 4 / 1080)).toEqual(WHITE);
});
