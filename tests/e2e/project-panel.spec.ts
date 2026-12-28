import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, previewPixel, timelineObjects } from './helpers';

const BLUE: [number, number, number] = [79, 140, 255];
const BLACK: [number, number, number] = [0, 0, 0];

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const panel = (page: Page) => page.locator('.project-panel');

/** 選択を外して、動画全体の設定を出す */
async function deselect(page: Page) {
  const box = (await page.getByTestId('timeline-tracks').boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 100);
  await expect(panel(page)).toBeVisible();
}
const canvasRatio = async (page: Page) => {
  const b = (await page.getByTestId('preview-canvas').boundingBox())!;
  return b.width / b.height;
};

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
});

test('何も選んでいないときは動画全体の設定が出て、選ぶとその設定に切り替わる', async ({ page }) => {
  await expect(page.getByRole('heading', { name: '動画全体の設定' })).toBeVisible();
  await addObjectAt(page, '図形を追加', 1, 10);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
});

test('編集の途中で、中心を固定したまま解像度と比率を変えられ、元に戻せる', async ({ page }) => {
  await addObjectAt(page, '図形を追加', 1, 10);
  await deselect(page);
  // 300×300 の図形：1920 の画面では中央から 200 離れると黒
  const at = (w: number) => 0.5 + 200 / w;
  await expect.poll(() => previewPixel(page, at(1920), 0.5)).toEqual(BLACK);

  await page.locator('#pp-preset').selectOption('1280x720');
  await expect(spin(page, '幅')).toHaveValue('1280');
  // 大きさは変わらないので、映る範囲が狭まった分だけ大きく見える（画面の割合で同じ位置が青になる）
  await expect.poll(() => previewPixel(page, 0.5 + 140 / 1280, 0.5)).toEqual(BLUE);
  await expect.poll(() => previewPixel(page, at(1280), 0.5)).toEqual(BLACK);

  await page.locator('#pp-preset').selectOption('1080x1920');
  await expect.poll(() => canvasRatio(page)).toBeCloseTo(1080 / 1920, 1);
  await expect.poll(() => previewPixel(page, 0.5, 0.5)).toEqual(BLUE);

  await timelineObjects(page).first().click();
  await expect(spin(page, '拡大率')).toHaveValue('100');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await deselect(page);
  await expect(spin(page, '幅')).toHaveValue('1920');
  await expect(spin(page, '高さ')).toHaveValue('1080');
});

test('「中身も一緒に拡大・縮小する」なら、見た目の割合は変わらず、1 回で元に戻せる', async ({
  page,
}) => {
  await addObjectAt(page, '図形を追加', 1, 10);
  await spin(page, 'X').fill('600');
  await spin(page, 'X').press('Enter');
  await deselect(page);
  await page.getByLabel('中身も一緒に拡大・縮小する').check();
  await page.locator('#pp-preset').selectOption('1280x720');
  await expect.poll(() => previewPixel(page, 0.5 + 600 / 1920, 0.5)).toEqual(BLUE);
  await expect.poll(() => previewPixel(page, 0.5 + 800 / 1920, 0.5)).toEqual(BLACK);
  await timelineObjects(page).first().click();
  await expect(spin(page, 'X')).toHaveValue('400');
  await page.keyboard.press('Control+z');
  await expect(spin(page, 'X')).toHaveValue('600');
  await expect(spin(page, '拡大率')).toHaveValue('100');
});

test('幅・高さは、入力を終えたときに反映する', async ({ page }) => {
  const width = spin(page, '幅');
  await width.fill('800');
  await expect.poll(() => canvasRatio(page)).toBeCloseTo(1920 / 1080, 1);
  await width.press('Enter');
  await expect.poll(() => canvasRatio(page)).toBeCloseTo(800 / 1080, 1);
  await expect(page.locator('#pp-preset option:checked')).toHaveText('カスタム（800×1080）');
  // 小さすぎる値は、使える範囲に収める
  await width.fill('1');
  await width.press('Tab');
  await expect(width).toHaveValue('16');
});

test('「自由」でプレビュー上の範囲を決められ、フレームレートも変えられる', async ({ page }) => {
  await page.locator('#pp-preset').selectOption('free');
  await expect(page.locator('.crop-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.crop-overlay')).toHaveCount(0);
  await expect(page.locator('#pp-preset')).toHaveValue('1920x1080');

  await addObjectAt(page, '図形を追加', 1, 10);
  await expect(page.locator('#ins-length')).toHaveValue('150');
  await deselect(page);
  await page.locator('#pp-fps').selectOption('60');
  await timelineObjects(page).first().click();
  await expect(page.locator('#ins-length')).toHaveValue('300');
});
