import { expect, test, type Page } from '@playwright/test';
import { addObjectAt, disableFileSystemAccess, previewPixel, timelineObjects } from './helpers';

const text = (page: Page) => page.getByRole('textbox', { name: '文字', exact: true });
const at = (page: Page, x: number, y: number) => previewPixel(page, 0.5 + x / 1920, 0.5 + y / 1080);
const format = async (page: Page, name: string) => {
  await page.getByRole('button', { name: '書式 ▾' }).click();
  await page
    .getByRole('dialog', { name: '選んだ文字の書式' })
    .getByRole('button', { name, exact: true })
    .click();
};
const select = (page: Page, from: number, to: number) =>
  text(page).evaluate(
    (el, [a, b]) => (el as HTMLTextAreaElement).setSelectionRange(a, b),
    [from, to],
  );

test.beforeEach(async ({ page }) => {
  await disableFileSystemAccess(page);
  await page.goto('./');
  await addObjectAt(page, 'テキストを追加', 1, 10);
  await page.getByRole('spinbutton', { name: 'サイズ', exact: true }).fill('200');
});

test('タグで一部の色と大きさが変わり、書き方が違えば文字のまま出る', async ({ page }) => {
  // ■ は塗りつぶされた文字なので、色を確かめられる
  await text(page).fill('■<#ff0000>■</#>');
  await expect.poll(() => at(page, -100, 0)).toEqual([255, 255, 255]);
  await expect.poll(() => at(page, 100, 0)).toEqual([255, 0, 0]);
  await expect(timelineObjects(page).first()).toContainText('■■');

  // 全体の文字色を変えても、タグの部分は変わらない
  await page.locator('input.color-text').first().fill('#0000ff');
  await expect.poll(() => at(page, -100, 0)).toEqual([0, 0, 255]);
  await expect.poll(() => at(page, 100, 0)).toEqual([255, 0, 0]);

  await text(page).fill('<size=600>■</size>');
  await expect.poll(() => at(page, 120, 0)).toEqual([0, 0, 255]);
  await text(page).fill('■');
  await expect.poll(() => at(page, 120, 0)).toEqual([0, 0, 0]);

  await text(page).fill('<size=大>あ</size>');
  await expect(timelineObjects(page).first()).toContainText('<size=大>あ</size>');
});

test('「書式」で、選んだ文字をタグで囲める', async ({ page }) => {
  await text(page).fill('今日は特別な日');
  await select(page, 3, 6);
  await format(page, '太字');
  await expect(text(page)).toHaveValue('今日は<b>特別な</b>日');
  await expect(text(page)).toBeFocused();

  // 選んだままなので、続けて重ねられ、もう一度選ぶと外れる
  await format(page, '色を付ける');
  await expect(text(page)).toHaveValue('今日は<b><#ff0000>特別な</#></b>日');
  await format(page, '太字');
  await expect(text(page)).toHaveValue('今日は<#ff0000>特別な</#>日');

  await page.getByRole('button', { name: '書式 ▾' }).click();
  const dialog = page.getByRole('dialog', { name: '選んだ文字の書式' });
  await expect(dialog.getByRole('button', { name: 'フォントを付ける' })).toBeDisabled();
  await dialog.getByLabel('フォント', { exact: true }).fill('Noto Sans JP');
  await dialog.getByRole('button', { name: 'フォントを付ける' }).click();
  await expect(text(page)).toHaveValue('今日は<#ff0000><font="Noto Sans JP">特別な</font></#>日');

  // 色の一覧を開いても、書式の画面は閉じない
  await page.getByRole('button', { name: '書式 ▾' }).click();
  await dialog.getByRole('button', { name: '色', exact: true }).click();
  await page
    .getByRole('dialog', { name: '色の一覧' })
    .getByRole('button', { name: '#0060ff' })
    .click();
  await dialog.getByRole('button', { name: '色を付ける' }).click();
  await expect(text(page)).toHaveValue('今日は<#0060ff><font="Noto Sans JP">特別な</font></#>日');

  // 欄の中の「元に戻す」が効く
  await page.keyboard.press('Control+z');
  await expect(text(page)).toHaveValue('今日は<#ff0000><font="Noto Sans JP">特別な</font></#>日');
});
