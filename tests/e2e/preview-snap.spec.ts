import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, timelineObjects } from './helpers';

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const lines = (page: Page) => page.locator('.align-line');

/** シーン座標 (x, y) から (dx, dy) だけドラッグする。during は離す直前に行う確認 */
async function drag(
  page: Page,
  [x, y]: number[],
  [dx, dy]: number[],
  during?: () => Promise<void>,
  key?: string,
) {
  const b = (await page.getByTestId('preview-canvas').boundingBox())!;
  const k = b.width / 1920;
  const at = (px: number, py: number) =>
    [b.x + b.width / 2 + px * k, b.y + b.height / 2 + py * k] as const;
  if (key) await page.keyboard.down(key);
  await page.mouse.move(...at(x, y));
  await page.mouse.down();
  await page.mouse.move(...at(x + dx, y + dy), { steps: 8 });
  await during?.();
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  // 300×300 の図形
  await addObjectAt(page, '図形を追加', 1, 10);
});

test('画面の端・中央に吸着して線が出て、Alt やチェックで外せる', async ({ page }) => {
  // 右端が 960 に吸着する位置は X = 810
  await drag(page, [0, 0], [803, 100], async () => {
    await expect(lines(page)).toHaveCount(1);
    await expect(lines(page)).toHaveAttribute('data-axis', 'x');
  });
  await expect(spin(page, 'X')).toHaveValue('810');
  await expect(lines(page)).toHaveCount(0);

  await spin(page, 'X').fill('300');
  await spin(page, 'Y').fill('200');
  await spin(page, 'Y').press('Enter');
  // 中央に戻すと、縦と横の両方の線が出る
  await drag(page, [300, 200], [-294, -206], () => expect(lines(page)).toHaveCount(2));
  await expect(spin(page, 'X')).toHaveValue('0');
  await expect(spin(page, 'Y')).toHaveValue('0');

  await drag(page, [0, 0], [803, 100], () => expect(lines(page)).toHaveCount(0), 'Alt');
  await expect(spin(page, 'X')).not.toHaveValue('810');
  await spin(page, 'X').fill('0');
  await spin(page, 'Y').fill('0');
  await spin(page, 'Y').press('Enter');
  await page.locator('.transport').getByLabel('吸着').uncheck();
  await drag(page, [0, 0], [803, 100]);
  await expect(spin(page, 'X')).not.toHaveValue('810');
});

test('ほかのオブジェクトの端にそろい、大きさを変えるときも吸着する', async ({ page }) => {
  await spin(page, 'X').fill('-500');
  await spin(page, 'Y').fill('-100');
  await spin(page, 'Y').press('Enter');
  await addObjectAt(page, '図形を追加', 1, 40);
  await expect(timelineObjects(page)).toHaveCount(2);
  await spin(page, '幅').fill('200');
  await spin(page, '高さ').fill('200');
  await spin(page, '高さ').press('Enter');
  // 上端を、もう 1 つの上端（-250）にそろえる → Y = -150
  await drag(page, [0, 0], [300, -144], () =>
    expect(page.locator('.align-line[data-axis="y"]')).toHaveCount(1),
  );
  await expect(spin(page, 'Y')).toHaveValue('-150');

  // 下の辺を引いて、もう 1 つの下端（50）にそろえる → 高さ 300
  const x = Number(await spin(page, 'X').inputValue());
  await drag(page, [x, -50], [0, 94]);
  await expect(spin(page, '高さ')).toHaveValue('300');
  await expect(spin(page, 'Y')).toHaveValue('-100');
});

test('押しただけでは、近くに吸着先があっても動かない', async ({ page }) => {
  await spin(page, 'X').fill('5');
  await spin(page, 'X').press('Enter');
  await drag(page, [0, 0], [2, 0]);
  await expect(spin(page, 'X')).toHaveValue('5');
});
