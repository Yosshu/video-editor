import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  addAssetToTimeline,
  disableFileSystemAccess,
  previewPixel,
  timelineObjects,
} from './helpers';

// 最初のフレームが 0 秒ちょうどではなく 0.1 秒から始まる動画（緑 0.5 秒 → 紫 0.5 秒）
const VIDEO = 'tests/fixtures/offset-start.webm';
const isGreen = ([r, g, b]: number[]) => g > 200 && r < 60 && b < 60;

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
});

test('タイムラインに動画を投下した直後から、再生位置のフレームがプレビューに出る', async ({
  page,
}) => {
  const bytes = [...(await readFile(VIDEO))];
  const dt = await page.evaluateHandle((data) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(data)], 'offset-start.webm', { type: 'video/webm' }));
    return d;
  }, bytes);
  const tracks = page.getByTestId('timeline-tracks');
  const box = (await tracks.boundingBox())!;
  await tracks.dispatchEvent('drop', {
    dataTransfer: dt,
    clientX: box.x + 1,
    clientY: box.y + 10,
  });
  await expect(timelineObjects(page)).toHaveCount(1);
  // 再生位置（0 フレーム目）を動かさなくても、最初のフレームが表示される
  await expect.poll(async () => isGreen(await previewPixel(page, 0.5, 0.5))).toBe(true);
});

test('最初のフレームが 0 秒から始まらない動画でも、書き出しの最初が黒くならない', async ({
  page,
}) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '追加…' }).click();
  await (await chooser).setFiles(VIDEO);
  await addAssetToTimeline(page.locator('.asset-item').first());
  await page.getByRole('button', { name: '書き出し', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '静止画（PNG）' }).click();
  const png = await readFile(await (await download).path());
  const pixel = await page.evaluate(
    async (data) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return [...ctx.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data];
    },
    [...png],
  );
  expect(isGreen(pixel)).toBe(true);
});
