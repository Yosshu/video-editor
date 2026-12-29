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

test('右クリックで、追加・削除・全削除ができる', async ({ page }) => {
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
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('menuitem', { name: /をすべて削除/ }).click();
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

test('Shift を押しながら選ぶと、値をまたいでまとめて動かし、まとめて消せる', async ({ page }) => {
  await animateX(page);
  await seekFrame(page, 0);
  await page.getByRole('button', { name: 'Yに動きを付ける' }).click();
  await seekFrame(page, 30);
  await spin(page, 'Y').fill('100');
  await expect(keys(page)).toHaveCount(4);
  // X と Y の 30 フレーム目を選び、一緒に動かす
  await keys(page).nth(1).click();
  await keys(page)
    .nth(3)
    .click({ modifiers: ['Shift'] });
  await expect(page.locator('.lane-key.picked')).toHaveCount(2);
  const b = (await keys(page).nth(3).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(keys(page).nth(1)).toHaveAttribute('data-at', '50');
  await expect(keys(page).nth(3)).toHaveAttribute('data-at', '50');
  await expect(page.locator('.lane-key.picked')).toHaveCount(2);
  // もう一度 Shift で押すと、選択から外れる
  await keys(page)
    .nth(3)
    .click({ modifiers: ['Shift'] });
  await expect(page.locator('.lane-key.picked')).toHaveCount(1);
  await keys(page)
    .nth(3)
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('Delete');
  await expect(keys(page)).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(keys(page)).toHaveCount(4);
  await expect(timelineObjects(page)).toHaveCount(1);
});

test('吸着が有効なら再生位置に吸着し、無効なら吸着しない', async ({ page }) => {
  await animateX(page);
  await seekFrame(page, 60);
  const dragTo = async (dx: number) => {
    const b = (await keys(page).nth(1).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 6 });
    await page.mouse.up();
  };
  // 59 フレーム目まで動かすと、60 に吸着する
  await dragTo(29 * 4);
  await expect(keys(page).nth(1)).toHaveAttribute('data-at', '60');
  await page.keyboard.press('Control+z');
  await seekFrame(page, 60);
  await page.locator('.timeline-toolbar').getByLabel('吸着').uncheck();
  await dragTo(29 * 4);
  await expect(keys(page).nth(1)).toHaveAttribute('data-at', '59');
});

test('「ここで動きを止める」は先だけを消し、「すべて削除」は全部を消す', async ({ page }) => {
  await animateX(page);
  await seekFrame(page, 60);
  await spin(page, 'X').fill('0');
  await expect(keys(page)).toHaveCount(3);
  await seekFrame(page, 45);
  await page.getByRole('button', { name: 'ここで動きを止める' }).click();
  await expect(keys(page)).toHaveCount(3);
  await expect(keys(page).nth(2)).toHaveAttribute('data-at', '45');
  await expect(page.getByRole('button', { name: 'ここで動きを止める' })).toBeDisabled();
  await seekFrame(page, 90);
  await expect(spin(page, 'X')).toHaveValue('150');
  await seekFrame(page, 15);
  await expect(spin(page, 'X')).toHaveValue('150');
  // 確認でキャンセルすれば、何も消えない
  let message = '';
  page.once('dialog', (d) => {
    message = d.message();
    void d.dismiss();
  });
  await page.getByRole('button', { name: 'すべて削除', exact: true }).click();
  expect(message).toContain('キーフレーム 3 個をすべて削除しますか？');
  await expect(keys(page)).toHaveCount(3);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'すべて削除', exact: true }).click();
  await expect(keys(page)).toHaveCount(0);
});

test('再生位置は時間目盛りでだけ動き、レイヤーのクリックでは動かない', async ({ page }) => {
  await animateX(page);
  await seekFrame(page, 15);
  const x = () => page.locator('.tl-playhead').evaluate((el) => el.getBoundingClientRect().x);
  const before = await x();
  const tracks = (await page.getByTestId('timeline-tracks').boundingBox())!;

  // キーフレームの行の空いている所：オブジェクトの選択はそのまま
  const lane = (await page.locator('.tl-lane').first().boundingBox())!;
  await page.mouse.click(lane.x + 300, lane.y + lane.height / 2);
  await expect(page.getByTestId('key-lanes')).toBeVisible();
  expect(await x()).toBe(before);

  // レイヤーの空いている所：選択だけが外れる
  const row = (await page.locator('.tl-layer-header[data-layer="2"]').boundingBox())!;
  await page.mouse.click(tracks.x + 300, row.y + row.height / 2);
  await expect(page.getByTestId('key-lanes')).toHaveCount(0);
  expect(await x()).toBe(before);

  // オブジェクト：選択だけされる
  await timelineObjects(page)
    .first()
    .click({ position: { x: 200, y: 10 } });
  await expect(page.getByTestId('key-lanes')).toBeVisible();
  expect(await x()).toBe(before);

  await seekFrame(page, 40);
  await expect.poll(x).toBe(before + 100);

  // キーフレームは、値を直せるようその時刻へ移る
  await page.locator('.lane-key').first().click();
  await expect.poll(x).toBe(before - 60);
});
