import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, seekRuler, timelineObjects } from './helpers';

const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const seekFrame = (page: Page, frame: number) => seekRuler(page, frame * 4 + 1);
const keys = (page: Page) => page.locator('.lane-key');

/** X を 0 フレームで 0、30 フレームで 300 にする */
async function animateX(page: Page) {
  await seekFrame(page, 0);
  await page.getByRole('button', { name: 'Xに動きを付ける' }).click();
  await seekFrame(page, 30);
  await spin(page, 'X').fill('300');
  await expect(keys(page)).toHaveCount(2);
}

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, '図形を追加', 10, 10);
  await page.getByLabel('開始').fill('0');
});

test('動きを付けると、値の名前・変化・値が、帯の下の行に出る', async ({ page }) => {
  await expect(page.getByTestId('key-lanes')).toHaveCount(0);
  await seekFrame(page, 0);
  await page.getByRole('button', { name: 'Xに動きを付ける' }).click();
  // 1 つだけのうちは、次に何をすればよいかを案内する
  await expect(page.getByText('まだ動きません')).toBeVisible();
  await seekFrame(page, 30);
  await spin(page, 'X').fill('300');
  await expect(page.getByText('時間で変化中（キーフレーム 2 個）')).toBeVisible();
  await expect(page.locator('.lane-name')).toHaveText('X');
  await expect(page.locator('.lane-label')).toHaveText(['0px', '300px']);
  // 見出しには、再生位置での値が出る
  await seekFrame(page, 15);
  await expect(page.locator('.lane-value')).toHaveText('150px');

  // 選択を外すと行は消え、帯の印だけが残る
  await page.keyboard.press('Control+Shift+A');
  const box = (await page.getByTestId('timeline-tracks').boundingBox())!;
  await page.mouse.click(box.x + 700, box.y + 10);
  await expect(page.getByTestId('key-lanes')).toHaveCount(0);
  await expect(page.locator('.tl-key')).toHaveCount(2);
});

test('キーフレームをドラッグで動かせ、1 回で元に戻せる', async ({ page }) => {
  await animateX(page);
  const b = (await keys(page).nth(1).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(keys(page).nth(1)).toHaveAttribute('data-at', '60');
  await expect(page.getByTestId('timecode')).toContainText('00:00:02.00');
  await seekFrame(page, 30);
  await expect(spin(page, 'X')).toHaveValue('150');
  await page.keyboard.press('Control+z');
  await expect(keys(page).nth(1)).toHaveAttribute('data-at', '30');
});

test('Delete で、オブジェクトではなくキーフレームが消える', async ({ page }) => {
  await animateX(page);
  await keys(page).nth(1).click();
  await page.keyboard.press('Delete');
  await expect(keys(page)).toHaveCount(1);
  // 続けて押しても、オブジェクトは消えない
  await page.keyboard.press('Delete');
  await expect(timelineObjects(page)).toHaveCount(1);
  await expect(keys(page)).toHaveCount(1);
});

test('右クリックで、追加・削除・動きをやめることができる', async ({ page }) => {
  await animateX(page);
  const lane = (await page.locator('.tl-lane').boundingBox())!;
  await page.mouse.click(lane.x + 15 * 4, lane.y + 4, { button: 'right' });
  await page.getByRole('menuitem', { name: 'ここにキーフレームを追加' }).click();
  await expect(keys(page)).toHaveCount(3);
  await expect(page.locator('.lane-value')).toHaveText('150px');

  await keys(page).nth(2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'キーフレームを削除' }).click();
  await expect(keys(page)).toHaveCount(2);

  await keys(page).nth(0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /動きをやめる/ }).click();
  await expect(page.getByTestId('key-lanes')).toHaveCount(0);
  await expect(spin(page, 'X')).toHaveValue('150');
});

test('変化しない値は 1 行にまとまり、開ける', async ({ page }) => {
  await seekFrame(page, 30);
  await page.getByRole('button', { name: 'キーフレームをまとめて追加' }).click();
  await spin(page, 'X').fill('300');
  await expect(page.locator('.tl-lane')).toHaveCount(2);
  await page.locator('.lane-toggle').click();
  expect(await page.locator('.tl-lane').count()).toBeGreaterThan(5);
});

test('行が開いていても、下のレイヤーの操作はマウスの位置どおりになる', async ({ page }) => {
  await animateX(page);
  // レイヤー 2（行 1 つ分だけ下にずれている）に図形を置く
  const header = page.locator('.tl-layer-header[data-layer="2"]');
  const h = (await header.boundingBox())!;
  const tracks = (await page.getByTestId('timeline-tracks').boundingBox())!;
  await page.mouse.click(tracks.x + 20, h.y + h.height / 2, { button: 'right' });
  await page.getByRole('menuitem', { name: '図形を追加' }).click();
  await expect(page.locator('.timing-grid')).toContainText('2');
  // 動きのある方を選び直し、行が出た状態でレイヤー 2 の図形を右へ動かす：レイヤーは変わらない
  await timelineObjects(page)
    .nth(0)
    .click({ position: { x: 100, y: 10 } });
  await expect(page.getByTestId('key-lanes')).toBeVisible();
  const b = (await timelineObjects(page).nth(1).boundingBox())!;
  expect(Math.abs(b.y - (await header.boundingBox())!.y)).toBeLessThan(4);
  await page.mouse.move(b.x + 100, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 180, b.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.timing-grid')).toContainText('2');
  await expect(page.getByTestId('key-lanes')).toHaveCount(0);
  expect(Number(await page.getByLabel('開始').inputValue())).toBeGreaterThan(15);
});
