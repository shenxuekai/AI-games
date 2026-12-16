import assert from 'node:assert/strict';

// Check the actual board inside the sandbox. A screen-sized iframe alone is insufficient.
export async function checkFullscreen(page, selector) {
  const stage = page.locator('[data-stage]');
  const frame = page.frame({ url: await page.locator('.player-frame').getAttribute('src') });
  assert.ok(frame);
  const board = frame.locator(selector);
  await board.waitFor();
  const before = await board.boundingBox();
  await page.getByRole('button', { name: '全屏', exact: true }).click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  const viewport = page.viewportSize();
  await frame.waitForFunction(height => innerHeight >= height - 1, viewport.height);
  const after = await board.boundingBox();
  assert.ok(after.height > before.height * 1.25 && after.height >= viewport.height * 0.8,
    `${selector} height ${before.height} → ${after.height} on a ${viewport.height}px screen`);
  assert.ok(after.x >= -1 && after.y >= -1 && after.x + after.width <= viewport.width + 1
    && after.y + after.height <= viewport.height + 1, 'The entire playing area should be visible');
  await stage.getByRole('button', { name: '退出全屏' }).click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await frame.waitForFunction(({ selector, height }) =>
    Math.abs(document.querySelector(selector).getBoundingClientRect().height - height) < 2,
    { selector, height: before.height });
}
