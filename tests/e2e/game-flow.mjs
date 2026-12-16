import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkFullscreen } from './fullscreen.mjs';

export const metronome = { title: '节拍摆', slug: 'metronome', bundle: 'metronome.zip' };
export const tide = { title: '潮汐信标', slug: 'tide-beacon', bundle: 'tide-beacon.html' };

export async function launchBrowser(args = []) {
  try {
    return await chromium.launch({ args });
  } catch (error) {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    return chromium.launch({ channel: 'chrome', args }).catch(() => { throw error; });
  }
}

export async function setUpAdmin(page, site, password) {
  await page.goto(`${site}/admin/login`);
  await page.getByLabel('管理员口令', { exact: true }).fill(password);
  await page.getByLabel('确认口令', { exact: true }).fill(password);
  await page.getByRole('button', { name: '设置并登录', exact: true }).click();
  await page.getByRole('heading', { name: '管理后台', exact: true }).waitFor();
}

export async function upload(page, site, game, title = game.title) {
  await page.goto(`${site}/admin`);
  await page.getByRole('link', { name: `填入《${game.title}》资料`, exact: true }).click();
  await page.locator(`input[name=slug][value="${game.slug}"]`).waitFor();
  await page.getByLabel('游戏名称', { exact: true }).fill(title);
  const bundle = fileURLToPath(new URL(`../../examples/${game.bundle}`, import.meta.url));
  await page.locator('input[type=file]').setInputFiles(bundle);
  await page.getByRole('button', { name: '上传并预览', exact: true }).click();
  await page.getByText(`草稿 · ${game.bundle}`, { exact: true }).waitFor();
  return page.url();
}

export async function publish(page, button = '确认发布') {
  await page.getByRole('button', { name: button, exact: true }).click();
  await page.getByRole('link', { name: '查看已发布游戏', exact: true }).waitFor();
}

export async function openGame(page, site, game, title = game.title) {
  await page.goto(`${site}/games/${game.slug}`);
  await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
}

export async function assertRank(page, label, nickname, score) {
  const table = page.getByRole('table', { name: label, exact: true });
  const row = table.getByRole('row').filter({ hasText: nickname });
  await row.getByRole('cell', { name: nickname, exact: true }).waitFor();
  assert.equal(await row.getByRole('cell').last().innerText(), String(score));
  assert.equal(await row.count(), 1);
}

export async function playTide(player, site, registerEmail) {
  await openGame(player, site, tide);
  await player.getByRole('button', { name: '开始游戏', exact: true }).click();
  const frame = player.frameLocator('iframe');
  for (const cell of [1, 2, 7, 8, 13, 14, 19]) {
    await frame.locator(`[data-cell="${cell}"]`).click();
    if (cell === 1) await checkFullscreen(player, '.deck');
  }

  const nickname = '回归玩家';
  const password = randomUUID();
  await player.getByRole('button', { name: '登录后提交', exact: true }).click();
  const dialog = player.getByRole('dialog');
  await dialog.getByRole('button', { name: '注册', exact: true }).click();
  if (registerEmail) await registerEmail(dialog);
  await dialog.getByLabel('昵称', { exact: true }).fill(nickname);
  await dialog.getByLabel('口令', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: '注册并登录', exact: true }).click();

  const submitUrl = `${site}/api/play/submit`;
  const response = player.waitForResponse((response) => response.url() === submitUrl && response.request().method() === 'POST');
  await player.getByRole('button', { name: '提交成绩', exact: true }).click();
  const submitted = await response;
  assert.equal(submitted.status(), 200);
  const result = await submitted.json();
  assert.equal(result.score, 7);
  await assertRank(player, '本周成绩', nickname, result.score);
  await player.getByRole('button', { name: '总榜', exact: true }).click();
  await assertRank(player, '总榜成绩', nickname, result.score);

  const body = submitted.request().postDataJSON();
  return { nickname, password, result, body, submitUrl };
}

export async function verifyPlayerLogin(returningPlayer, site, { nickname, password, result }) {
  await openGame(returningPlayer, site, tide);
  await returningPlayer.getByRole('button', { name: '总榜', exact: true }).click();
  await assertRank(returningPlayer, '总榜成绩', nickname, result.score);
  await returningPlayer.getByRole('button', { name: '登录查看我的成绩', exact: true }).click();
  const login = returningPlayer.getByRole('dialog');
  await login.getByLabel('昵称', { exact: true }).fill(nickname);
  await login.getByLabel('口令', { exact: true }).fill(password);
  await login.locator('form').getByRole('button', { name: '登录', exact: true }).click();
  await returningPlayer.getByText('我的最佳 7 步 · 第 1 名', { exact: true }).waitFor();
}

export async function verifyAdminLogin(returningAdmin, site, adminPassword) {
  await returningAdmin.goto(`${site}/admin/login`);
  await returningAdmin.getByRole('heading', { name: '管理员登录', exact: true }).waitFor();
  await returningAdmin.getByLabel('管理员口令', { exact: true }).fill(adminPassword);
  await returningAdmin.getByRole('button', { name: '登录', exact: true }).click();
  await returningAdmin.getByRole('heading', { name: '管理后台', exact: true }).waitFor();
}
