import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, seekRuler, timelineObjects } from './helpers';

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const nudging = (page: Page) => page.locator('.preview-overlay.nudging');
const outline = (page: Page) => page.locator('.selection-outline');
const clickCenter = async (page: Page) => {
  const b = (await page.getByTestId('preview-canvas').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2 + 10, b.y + b.height / 2 + 10);
};
const playheadX = (page: Page) =>
  page.getByTestId('playhead').evaluate((el) => el.getBoundingClientRect().x);

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, '図形を追加', 1, 10);
  await seekRuler(page, 41);
});

test('プレビューで触った後だけ、矢印キーで位置を調整できる', async ({ page }) => {
  // 追加しただけなら、矢印キーは再生位置を動かす
  await expect(outline(page)).toHaveCount(1);
  await expect(nudging(page)).toHaveCount(0);
  const x0 = await playheadX(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => playheadX(page)).toBe(x0 + 4);
  await expect(spin(page, 'X')).toHaveValue('0');

  await clickCenter(page);
  await expect(nudging(page)).toHaveCount(1);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(spin(page, 'X')).toHaveValue('3');
  await expect(spin(page, 'Y')).toHaveValue('-10');
  expect(await playheadX(page)).toBe(x0 + 4);

  // 続けて動かした分は、まとめて元に戻る
  await page.keyboard.press('Control+z');
  await expect(spin(page, 'X')).toHaveValue('0');
  await expect(spin(page, 'Y')).toHaveValue('0');
  await expect(nudging(page)).toHaveCount(1);

  // 設定パネルやタイムラインを触ると、選択したまま普通の状態に戻る（設定パネルでは再生位置も動かない）
  await page.locator('.inspector-title').click({ position: { x: 5, y: 5 } });
  await expect(nudging(page)).toHaveCount(0);
  await expect(outline(page)).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');
  await expect(spin(page, 'X')).toHaveValue('0');
  expect(await playheadX(page)).toBe(x0 + 4);

  await clickCenter(page);
  await expect(nudging(page)).toHaveCount(1);
  await timelineObjects(page).first().click();
  await expect(nudging(page)).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => playheadX(page)).toBe(x0);

  // Esc は 1 回目で普通の状態に、2 回目で選択を外す
  await clickCenter(page);
  await page.keyboard.press('Escape');
  await expect(nudging(page)).toHaveCount(0);
  await expect(outline(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(outline(page)).toHaveCount(0);
});

test('プレビューの画面の外（灰色の所）を押すと、選択が外れる', async ({ page }) => {
  await clickCenter(page);
  await expect(outline(page)).toHaveCount(1);
  const area = (await page.locator('.preview-area').boundingBox())!;
  await page.mouse.click(area.x + 3, area.y + 3);
  await expect(outline(page)).toHaveCount(0);
  await expect(nudging(page)).toHaveCount(0);
});
