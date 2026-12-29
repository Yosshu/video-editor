import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, seekRuler, timelineObjects } from './helpers';

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const slider = (page: Page, name: string) => page.getByRole('slider', { name });
const playheadX = (page: Page) =>
  page.getByTestId('playhead').evaluate((el) => el.getBoundingClientRect().x);

test('設定パネルを触った後の矢印キーは、再生位置ではなくスライダーの値を動かす', async ({
  page,
}) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, '図形を追加', 1, 10);
  await seekRuler(page, 81);
  const x0 = await playheadX(page);

  // 見出しなど、値のない所を押しただけでも動かない
  await page.locator('.inspector-title').click({ position: { x: 5, y: 5 } });
  for (const key of ['ArrowRight', 'Shift+ArrowRight', 'ArrowLeft', 'ArrowLeft'])
    await page.keyboard.press(key);
  expect(await playheadX(page)).toBe(x0);

  await spin(page, 'ライン幅（0で塗りつぶし）').fill('7.5');
  await slider(page, 'ライン幅（0で塗りつぶし）（スライダー）').focus();
  // ← → は細かく、↑ ↓ は 1 ずつ、Shift を押しながらで 10 倍
  for (const [key, value] of [
    ['ArrowRight', '8'],
    ['ArrowUp', '9'],
    ['ArrowLeft', '8.5'],
    ['ArrowDown', '7.5'],
    ['Shift+ArrowUp', '17.5'],
    ['Shift+ArrowLeft', '12.5'],
  ]) {
    await page.keyboard.press(key);
    await expect(spin(page, 'ライン幅（0で塗りつぶし）')).toHaveValue(value);
  }

  // 秒は 0.1 ずつ
  await slider(page, 'フェードイン（スライダー）').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(spin(page, 'フェードイン')).toHaveValue('0.2');
  expect(await playheadX(page)).toBe(x0);

  // タイムラインを触ると、今までどおり再生位置が動く
  await timelineObjects(page).first().click();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => playheadX(page)).toBe(x0 + 4);
});
