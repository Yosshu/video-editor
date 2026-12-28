import { expect, test, type Page } from '@playwright/test';
import {
  addAssetToTimeline,
  addObjectAt,
  disableFileSystemAccess,
  previewPixel,
  timelineObjects,
} from './helpers';

const near = (a: number[], b: number[], tol = 30) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const BLACK = [0, 0, 0];

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const value = async (page: Page, name: string) => Number(await spin(page, name).inputValue());

/** つまみなどを、シーン座標で (dx, dy) だけドラッグする */
async function dragBy(page: Page, testId: string, dx: number, dy: number, key?: string) {
  const stage = (await page.getByTestId('preview-canvas').boundingBox())!;
  const scale = stage.width / 1920;
  const b = (await page.getByTestId(testId).boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  if (key) await page.keyboard.down(key);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * scale, y + dy * scale, { steps: 8 });
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

/** 左半分が緑・右半分が半透明の 64×64 の画像を、10 倍（640×640）で置く */
async function addImage(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '追加…', exact: true }).click();
  await (await chooser).setFiles(['tests/fixtures/image-green-half.png']);
  await addAssetToTimeline(page.locator('.asset-item').first());
  await expect(timelineObjects(page).filter({ hasText: 'image-green' })).toHaveCount(1);
  await spin(page, '拡大率').fill('1000');
  await spin(page, '拡大率').press('Enter');
}

const openTrimGroup = (page: Page) =>
  page.locator('.param-group summary', { hasText: 'トリミング' }).click();
const trimButton = (page: Page) => page.getByRole('button', { name: 'トリミング', exact: true });

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
});

test('画像は、左右のつまみで横だけ、角のつまみで縦横比を保って大きさが変わる', async ({ page }) => {
  await addImage(page);
  await dragBy(page, 'size-handle-e', 320, 100);
  // 640 → 960。左の端は動かないので、中心は右へ 160 動く
  expect(await value(page, '横の倍率')).toBeCloseTo(150, -1);
  await expect(spin(page, '縦の倍率')).toHaveValue('100');
  await expect(spin(page, '拡大率')).toHaveValue('1000');
  expect(Math.abs((await value(page, 'X')) - 160)).toBeLessThan(5);
  await expect(spin(page, 'Y')).toHaveValue('0');

  // 1 回の「元に戻す」で、大きさも位置も戻る
  await page.keyboard.press('Control+z');
  await expect(spin(page, '横の倍率')).toHaveValue('100');
  await expect(spin(page, 'X')).toHaveValue('0');

  await dragBy(page, 'size-handle-se', 160, 160);
  expect(Math.abs((await value(page, '拡大率')) - 1250)).toBeLessThan(15);
  await expect(spin(page, '横の倍率')).toHaveValue('100');
  expect(Math.abs((await value(page, 'X')) - 80)).toBeLessThan(5);
});

test('Alt を押しながらなら、中心を動かさずに大きさが変わる', async ({ page }) => {
  await addImage(page);
  await dragBy(page, 'size-handle-s', 0, 160, 'Alt');
  expect(await value(page, '縦の倍率')).toBeCloseTo(150, -1);
  await expect(spin(page, 'Y')).toHaveValue('0');
});

test('大きさにキーフレームがあるときは、位置を変えずにその時刻の大きさだけを変える', async ({
  page,
}) => {
  await addImage(page);
  await page
    .getByRole('button', { name: /^横の倍率/ })
    .first()
    .click();
  await dragBy(page, 'size-handle-e', 160, 0);
  expect(await value(page, '横の倍率')).toBeCloseTo(150, -1);
  await expect(spin(page, 'X')).toHaveValue('0');
});

test('グループ制御で縮小されていても、つまみはマウスについてくる', async ({ page }) => {
  await addObjectAt(page, /^グループ制御/, 1, 10);
  await spin(page, '拡大率').fill('50');
  await spin(page, '拡大率').press('Enter');
  await addImage(page);
  // 画面上では 320 の幅なので、160 動かすと 1.5 倍
  await dragBy(page, 'size-handle-e', 160, 0);
  expect(await value(page, '横の倍率')).toBeCloseTo(150, -1);
  expect(Math.abs((await value(page, 'X')) - 160)).toBeLessThan(6);
});

test('図形は、倍率ではなく幅・高さが変わる', async ({ page }) => {
  await addObjectAt(page, '図形を追加', 1, 10);
  await dragBy(page, 'size-handle-w', -100, 0);
  expect(Math.abs((await value(page, '幅')) - 400)).toBeLessThan(5);
  await expect(spin(page, '高さ')).toHaveValue('300');
  await expect(spin(page, '横の倍率')).toHaveValue('100');
  expect(Math.abs((await value(page, 'X')) + 50)).toBeLessThan(4);
  // 図形にトリミングはない
  await expect(trimButton(page)).toHaveCount(0);
});

test('「トリミング」を押すと、枠で残す範囲を決められ、切った部分は消える', async ({ page }) => {
  await addImage(page);
  // 画面の中央から左へ 250（緑の部分）
  const left = 0.5 - 250 / 1920;
  await expect.poll(async () => near(await previewPixel(page, left, 0.5), BLACK)).toBe(false);

  await trimButton(page).click();
  await expect(page.getByTestId('trim-frame')).toBeVisible();
  await dragBy(page, 'trim-handle-w', 160, 0);
  // トリミング中は、切る部分も（暗くして）見せる
  expect(near(await previewPixel(page, left, 0.5), BLACK)).toBe(false);
  await page.getByRole('button', { name: '完了' }).click();
  await expect(page.getByTestId('trim-frame')).toHaveCount(0);
  await expect.poll(async () => near(await previewPixel(page, left, 0.5), BLACK)).toBe(true);
  // 残った部分は動いていない
  expect(near(await previewPixel(page, 0.5 - 100 / 1920, 0.5), BLACK)).toBe(false);

  await openTrimGroup(page);
  expect(await value(page, '左')).toBeCloseTo(25, -1);
  expect(Math.abs((await value(page, 'X')) - 80)).toBeLessThan(4);

  // リセットで全体に戻る
  await trimButton(page).click();
  await page.getByRole('button', { name: 'リセット', exact: true }).click();
  await expect(spin(page, '左')).toHaveValue('0');
  expect(Math.abs(await value(page, 'X'))).toBeLessThan(0.05);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('trim-frame')).toHaveCount(0);
  await expect.poll(async () => near(await previewPixel(page, left, 0.5), BLACK)).toBe(false);
});

test('トリミング中に内側をドラッグすると、残す大きさのまま中身が動く', async ({ page }) => {
  await addImage(page);
  await trimButton(page).click();
  await dragBy(page, 'trim-handle-w', 160, 0);
  await dragBy(page, 'trim-handle-e', -160, 0);
  await openTrimGroup(page);
  const x = await value(page, 'X');
  const area = (await page.locator('.trim-area').boundingBox())!;
  const scale = (await page.getByTestId('preview-canvas').boundingBox())!.width / 1920;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width / 2 + 64 * scale, area.y + area.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  expect(await value(page, '左')).toBeCloseTo(15, -1);
  expect(Math.abs((await value(page, '左')) + (await value(page, '右')) - 50)).toBeLessThan(2);
  expect(await value(page, 'X')).toBe(x);
});

test('Ctrl を押しながらつまみをドラッグすると、その場でトリミングできる', async ({ page }) => {
  await addImage(page);
  await dragBy(page, 'size-handle-n', 0, 160, 'Control');
  await expect(page.getByTestId('trim-frame')).toHaveCount(0);
  await openTrimGroup(page);
  expect(await value(page, '上')).toBeCloseTo(25, -1);
  await expect(spin(page, '縦の倍率')).toHaveValue('100');
  await page.keyboard.press('Control+z');
  await expect(spin(page, '上')).toHaveValue('0');
  await expect(spin(page, 'Y')).toHaveValue('0');
});

test('ほかの所を選ぶ・枠の外を押すと、トリミングが終わる', async ({ page }) => {
  await addImage(page);
  await trimButton(page).click();
  const stage = (await page.getByTestId('preview-canvas').boundingBox())!;
  await page.mouse.click(stage.x + 10, stage.y + stage.height - 10);
  await expect(page.getByTestId('trim-frame')).toHaveCount(0);
  // 選択は外れない
  await expect(page.locator('.selection-outline')).toHaveCount(1);
});
