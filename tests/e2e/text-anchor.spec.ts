import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, previewPixel, timelineObjects } from './helpers';

const BLACK = [0, 0, 0];
const BLUE = [79, 140, 255];

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const anchor = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
/** 画面の中央から (x, y) だけ離れた所の色 */
const at = (page: Page, x: number, y: number) => previewPixel(page, 0.5 + x / 1920, 0.5 + y / 1080);

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, 'テキストを追加', 1, 10);
  await spin(page, 'サイズ').fill('100');
  await page.getByLabel('塗りつぶし', { exact: true }).check();
});

test('揃えで選んだ場所が座標の点になり、X・Y の値は変わらない', async ({ page }) => {
  await expect(anchor(page, '中央')).toBeChecked();
  for (const [x, y] of [
    [-10, -70],
    [10, 70],
  ])
    await expect.poll(() => at(page, x, y)).toEqual(BLUE);

  await anchor(page, '左上').click();
  await expect(anchor(page, '左上')).toBeChecked();
  await expect.poll(() => at(page, 5, 5)).toEqual(BLUE);
  for (const [x, y] of [
    [-5, 5],
    [5, -5],
  ])
    await expect.poll(() => at(page, x, y)).toEqual(BLACK);
  await expect(spin(page, 'X')).toHaveValue('0');

  // 文字を増やしても、左上の角は動かない
  await page.getByRole('textbox', { name: '文字', exact: true }).fill('長いテキスト\n2 行目');
  await expect.poll(() => at(page, 5, 5)).toEqual(BLUE);
  await expect.poll(() => at(page, 5, 250)).toEqual(BLUE);
  await expect.poll(() => at(page, -5, 5)).toEqual(BLACK);

  // 拡大・回転も、左上の角が軸になる
  await spin(page, '拡大率').fill('50');
  await expect.poll(() => at(page, 5, 5)).toEqual(BLUE);
  await spin(page, '回転').fill('180');
  await expect.poll(() => at(page, -5, -5)).toEqual(BLUE);
  await expect.poll(() => at(page, 5, 5)).toEqual(BLACK);
  await spin(page, '回転').fill('0');

  await anchor(page, '右下').click();
  await expect.poll(() => at(page, -5, -5)).toEqual(BLUE);
  await expect.poll(() => at(page, 5, 5)).toEqual(BLACK);
});

test('印が座標の点に出て、つまみで大きさを変えても反対側の角は動かない', async ({ page }) => {
  await anchor(page, '左上').click();
  const center = async (id: string) => {
    const b = (await page.getByTestId(id).boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const near = async (id: string, to: number[]) =>
    expect
      .poll(async () => {
        const c = await center(id);
        return Math.hypot(c[0] - to[0], c[1] - to[1]);
      })
      .toBeLessThan(1.5);
  const canvas = (await page.getByTestId('preview-canvas').boundingBox())!;
  const middle = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
  await near('anchor-mark', middle);
  await near('size-handle-nw', middle);

  const drag = async (id: string, dx: number, dy: number) => {
    const [x, y] = await center(id);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  // 右下を引く：左上（座標の点）は動かず、X も変わらない
  await drag('size-handle-se', 60, 30);
  await expect(spin(page, '拡大率')).not.toHaveValue('100');
  await expect(spin(page, 'X')).toHaveValue('0');
  await near('size-handle-nw', middle);
  // 左上を引く：右下は動かず、座標の点が動く
  const se = await center('size-handle-se');
  await drag('size-handle-nw', -40, -20);
  await expect(spin(page, 'X')).not.toHaveValue('0');
  await near('size-handle-se', se);
  await expect(timelineObjects(page)).toHaveCount(1);
});
