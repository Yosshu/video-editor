import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess } from './helpers';

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  // 画面の中央に図形を置く
  await addObjectAt(page, '図形を追加', 1, 10);
});

async function openCrop(page: Page) {
  await page.getByRole('button', { name: 'プロジェクト設定' }).click();
  await page.locator('#ps-preset').selectOption('free');
  await expect(page.getByTestId('crop-overlay')).toBeVisible();
}

async function dragHandle(page: Page, name: string, dx: number, dy: number) {
  const box = (await page.getByTestId(`crop-handle-${name}`).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

async function cropSize(page: Page): Promise<[number, number]> {
  const text = (await page.getByTestId('crop-size').textContent())!;
  const [w, h] = text.split('×').map((v) => Number(v.trim()));
  return [w, h];
}

async function projectSize(page: Page): Promise<[number, number]> {
  await page.getByRole('button', { name: 'プロジェクト設定' }).click();
  const size: [number, number] = [
    Number(await page.locator('#ps-width').inputValue()),
    Number(await page.getByRole('dialog').getByLabel('高さ', { exact: true }).inputValue()),
  ];
  await page.locator('.dialog-footer').getByRole('button', { name: '閉じる' }).click();
  return size;
}

test('プレビュー上で範囲をドラッグして切り抜くと、囲んだ部分が新しい画面になる', async ({
  page,
}) => {
  await openCrop(page);
  expect(await cropSize(page)).toEqual([1920, 1080]);
  // 左上の角を右下へ動かして、右下の部分だけを囲む
  await dragHandle(page, 'nw', 120, 60);
  const [w, h] = await cropSize(page);
  expect(w).toBeLessThan(1920);
  expect(h).toBeLessThan(1080);
  await page.getByRole('button', { name: '決定' }).click();
  await expect(page.getByTestId('crop-overlay')).toHaveCount(0);
  expect(await projectSize(page)).toEqual([w, h]);

  // 囲んだ範囲の中心が新しい中心になるので、中央にあった図形は左上へずれる
  const x = Number(await page.getByLabel('X', { exact: true }).inputValue());
  const y = Number(await page.getByLabel('Y', { exact: true }).inputValue());
  expect(Math.abs(x + (1920 - w) / 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(y + (1080 - h) / 2)).toBeLessThanOrEqual(2);

  // 1 回の「元に戻す」で、大きさも位置も元に戻る
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('0');
  expect(await projectSize(page)).toEqual([1920, 1080]);
});

test('元の画面の外側にも広げられ、縦横比を固定でき、キャンセルできる', async ({ page }) => {
  await openCrop(page);
  // 右の辺を外側へ広げる
  await dragHandle(page, 'e', 80, 0);
  const [w] = await cropSize(page);
  expect(w).toBeGreaterThan(1920);
  // 1:1 にすると正方形になる
  await page.getByRole('combobox', { name: '縦横比' }).selectOption('1:1');
  const [sw, sh] = await cropSize(page);
  expect(sw).toBe(sh);
  await dragHandle(page, 'se', -60, 0);
  const [sw2, sh2] = await cropSize(page);
  expect(Math.abs(sw2 - sh2)).toBeLessThanOrEqual(2);
  // キャンセル（Esc）すると何も変わらない
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('crop-overlay')).toHaveCount(0);
  expect(await projectSize(page)).toEqual([1920, 1080]);

  // 広げたまま決定すると、元より大きな画面になる
  await openCrop(page);
  await dragHandle(page, 'e', 80, 0);
  const [w2, h2] = await cropSize(page);
  await page.getByRole('button', { name: '決定' }).click();
  expect(await projectSize(page)).toEqual([w2, h2]);
  expect(w2).toBeGreaterThan(1920);
});
