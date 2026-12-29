import { expect, test } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, previewPixel, timelineObjects } from './helpers';

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
});

test('色の一覧から選べ、「その他の色」で細かく選べる', async ({ page }) => {
  await addObjectAt(page, '図形を追加', 1, 10);
  const swatch = page.getByRole('button', { name: '色', exact: true });
  const palette = page.getByRole('dialog', { name: '色の一覧' });
  await swatch.click();
  await expect(palette).toBeVisible();
  await expect(palette.getByRole('button', { name: '#4f8cff' })).toBeFocused();
  await palette.getByRole('button', { name: '#ff0000' }).click();
  await expect(palette).toBeHidden();
  await expect.poll(() => previewPixel(page, 0.5, 0.5)).toEqual([255, 0, 0]);

  // Esc は一覧を閉じるだけで、オブジェクトの選択は外れない
  await swatch.click();
  await expect(palette.getByRole('button', { name: '#ff0000' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(palette.getByRole('button', { name: '#ff8000' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(swatch).toBeVisible();
  await expect.poll(() => previewPixel(page, 0.5, 0.5)).toEqual([255, 0, 0]);

  // 「その他の色」は、ブラウザの細かく選ぶ画面を開く
  await swatch.click();
  const native = page.locator('.color-input', { has: swatch }).locator('input[type="color"]');
  await native.evaluate((el) => el.addEventListener('click', () => (el.dataset.opened = '1')));
  await palette.getByRole('button', { name: 'その他の色…' }).click();
  await expect(native).toHaveAttribute('data-opened', '1');
  await native.fill('#123456');
  await expect.poll(() => previewPixel(page, 0.5, 0.5)).toEqual([18, 52, 86]);
  await expect(timelineObjects(page)).toHaveCount(1);
});

test('ダイアログの中でも一覧が前に出て、Esc でダイアログは閉じない', async ({ page }) => {
  await page.getByRole('button', { name: 'プロジェクト設定' }).click();
  await page.locator('#ps-bg').click();
  const palette = page.getByRole('dialog', { name: '色の一覧' });
  await palette.getByRole('button', { name: '#00a040' }).click();
  await expect.poll(() => previewPixel(page, 0.5, 0.5)).toEqual([0, 160, 64]);
  await page.locator('#ps-bg').click();
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'プロジェクトの設定' })).toBeVisible();
});
