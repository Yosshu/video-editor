import { expect, test, type Page } from '@playwright/test';
import { addAssetToTimeline, disableFileSystemAccess, seekRuler, timelineObjects } from './helpers';

const VIDEO = 'tests/fixtures/sample-vp9-opus.webm';
const IMAGE = 'tests/fixtures/image-green-half.png';
const AUDIO = 'tests/fixtures/tone-1khz.wav';

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
});

async function importFiles(page: Page, files: string[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '追加…' }).click();
  await (await chooser).setFiles(files);
  await expect(page.locator('.asset-item')).toHaveCount(files.length);
}

const dialog = (page: Page) => page.getByRole('dialog', { name: /^素材の確認/ });
const item = (page: Page, i = 0) => page.locator('.asset-item').nth(i);
const videoState = (page: Page) =>
  page.getByTestId('asset-preview-video').evaluate((v: HTMLVideoElement) => ({
    paused: v.paused,
    time: v.currentTime,
    width: v.videoWidth,
    volume: v.volume,
  }));

test('動画をダブルクリックすると、タイムラインに置かずに確認画面で再生する', async ({ page }) => {
  await importFiles(page, [VIDEO]);
  await seekRuler(page, 20 * 4 + 1);
  const timecode = await page.locator('.transport').textContent();
  await item(page).dblclick();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText('320×180');
  // 開いたらすぐに再生が始まる
  await expect.poll(async () => (await videoState(page)).time).toBeGreaterThan(0.1);
  expect((await videoState(page)).width).toBe(320);

  // Space で停止・再生
  await page.keyboard.press('Space');
  await expect.poll(async () => (await videoState(page)).paused).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await videoState(page)).time).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await videoState(page)).time).toBeGreaterThan(0.1);
  // 再生位置と音量のつまみ
  await page.keyboard.press('Space');
  await page.getByLabel('素材の再生位置').fill('1.5');
  await expect.poll(async () => (await videoState(page)).time).toBeCloseTo(1.5, 1);
  await dialog(page).getByLabel('音量').fill('0.3');
  expect((await videoState(page)).volume).toBeCloseTo(0.3, 2);

  // 閉じても、タイムライン・編集中の再生位置は元のまま
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(timelineObjects(page)).toHaveCount(0);
  expect(await page.locator('.transport').textContent()).toBe(timecode);
});

test('開くと編集中の再生を止め、見ただけでは履歴に残らない', async ({ page }) => {
  await importFiles(page, [VIDEO]);
  await addAssetToTimeline(item(page));
  await page.getByRole('button', { name: '再生', exact: true }).click();
  await expect(page.locator('.transport').getByRole('button', { name: '停止' })).toBeVisible();
  await item(page)
    .getByRole('button', { name: /を確認$/ })
    .click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('.transport').getByLabel('再生', { exact: true })).toHaveCount(1);
  await dialog(page).locator('.dialog-footer').getByRole('button', { name: '閉じる' }).click();
  // 直前の操作（追加）が、1 回の「元に戻す」で戻る
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(timelineObjects(page)).toHaveCount(0);
});

test('画像と音声も確認でき、音声は波形を押した所から聞ける', async ({ page }) => {
  await importFiles(page, [IMAGE, AUDIO]);
  await item(page, 0).dblclick();
  const image = page.getByTestId('asset-preview-image');
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
    .toBe(64);
  // 外側（暗い部分）を押すと閉じる
  await page.mouse.click(5, 300);
  await expect(dialog(page)).toHaveCount(0);

  await item(page, 1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '素材を確認' }).click();
  const wave = page.getByTestId('asset-preview-wave');
  await expect(wave.locator('canvas')).toBeVisible();
  await expect.poll(async () => (await videoState(page)).time).toBeGreaterThan(0);
  await page.keyboard.press('Space');
  const box = (await wave.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const duration = Number(await page.getByLabel('素材の再生位置').getAttribute('max'));
  await expect.poll(async () => (await videoState(page)).time).toBeCloseTo(duration / 2, 1);
});

test('確認画面からタイムラインに追加すると閉じて、再生位置に置く', async ({ page }) => {
  await importFiles(page, [VIDEO]);
  await seekRuler(page, 20 * 4 + 1);
  await item(page).dblclick();
  await dialog(page).getByRole('button', { name: 'タイムラインに追加' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(timelineObjects(page)).toHaveCount(1);
  await expect(page.getByLabel('開始')).toHaveValue('20');
});

test('「＋」をすばやく 2 回押しても確認画面は開かず、ロックしたレイヤーは避けて置く', async ({
  page,
}) => {
  await importFiles(page, [IMAGE]);
  await page.getByRole('button', { name: 'レイヤー 1 のロック切り替え' }).click();
  await item(page)
    .getByRole('button', { name: /をタイムラインに追加$/ })
    .dblclick();
  await expect(timelineObjects(page)).toHaveCount(2);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('inspector-layer')).toHaveText('3');
});

test('ブラウザで再生できない形式は、最初のコマと案内を表示する', async ({ page }) => {
  await importFiles(page, [VIDEO]);
  await item(page).dblclick();
  // 再生できない形式のファイルの代わりに、動画の要素にエラーを起こす
  await page
    .getByTestId('asset-preview-video')
    .evaluate((v) => v.dispatchEvent(new Event('error')));
  await expect(dialog(page)).toContainText('ここでは再生できません');
  const frame = page.getByTestId('asset-preview-first-frame');
  // 最初のコマは赤
  await expect
    .poll(() =>
      frame.evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data;
        return d[0] > 200 && d[1] < 60 && d[2] < 60;
      }),
    )
    .toBe(true);
  await expect(dialog(page).getByRole('button', { name: 'タイムラインに追加' })).toBeEnabled();
});

test('ファイルが見つからない素材をダブルクリックすると、指定し直す画面を開く', async ({ page }) => {
  await importFiles(page, [VIDEO]);
  await addAssetToTimeline(item(page));
  await page.waitForTimeout(2500);
  await page.reload();
  await page.getByRole('button', { name: '復元する' }).click();
  const missing = page.getByRole('dialog', { name: '見つからない素材があります' });
  await expect(missing).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(missing).toHaveCount(0);
  await item(page).dblclick();
  await expect(missing).toBeVisible();
});
