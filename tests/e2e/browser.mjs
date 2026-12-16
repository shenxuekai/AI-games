import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  launchBrowser, setUpAdmin, upload, publish, openGame, assertRank, metronome, tide,
  playTide, verifyPlayerLogin, verifyAdminLogin,
} from './game-flow.mjs';
import { withTestSite } from './site.mjs';
import { checkFullscreen } from './fullscreen.mjs';
import { checkRateLimits } from './rate-limits.mjs';
import { checkDashboard, checkLocalGame } from './dashboard.mjs';
import { gardenSolution } from '../garden-solution.mjs';

const clouds = { title: '云端叠叠', slug: 'cloud-stack', bundle: 'cloud-stack.zip' };
const garden = { title: '花房巡线', slug: 'garden-flow', bundle: 'garden-flow.zip' };

test('游戏发布、游客上榜和数据重启恢复', { timeout: 180_000 }, async (t) => {
  const browser = await launchBrowser();
  try {
    await withTestSite(async ({ site, gameOrigin, databaseFile, restart }) => {
      const health = execFileSync(process.execPath, ['scripts/healthcheck.mjs'], {
        env: { ...process.env, AIGAMES_FRONTEND_URL: site, AIGAMES_GAME_URL: gameOrigin },
        encoding: 'utf8', windowsHide: true, timeout: 12_000,
      });
      assert.match(health, /site OK/);
      assert.match(health, /assets OK/);
      t.diagnostic('主站和独立资源地址的 SQLite 健康检查通过。');
      const admin = await browser.newPage({ reducedMotion: 'reduce' });
      const adminPassword = randomUUID();
      await setUpAdmin(admin, site, adminPassword);
      const player = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1600, height: 900 } });
      await checkLocalGame({ site, admin, player });
      t.diagnostic('未登录不能查看数据，普通游戏只在公开加载和重开时计次，预览和详情访问不计。');
      const firstVersion = await upload(admin, site, metronome);
      await admin.getByRole('button', { name: '试玩预览', exact: true }).click();
      await admin.frameLocator('iframe').getByRole('button', { name: '开始挑战', exact: true }).waitFor();
      assert.equal(new URL(await admin.locator('iframe').getAttribute('src')).origin, gameOrigin);
      await publish(admin);

      await openGame(player, site, metronome);
      await player.locator('[data-launch]').click();
      await player.locator('[data-player-state=ready]').waitFor();
      await checkFullscreen(player, 'canvas');
      const revisedTitle = '节拍摆新版';
      assert.notEqual(await upload(admin, site, metronome, revisedTitle), firstVersion);
      await publish(admin);
      await openGame(player, site, metronome, revisedTitle);
      await admin.goto(firstVersion);
      await publish(admin, '恢复此版本');
      await openGame(player, site, metronome);
      t.diagnostic('ZIP 已从独立资源地址预览、发布，并恢复到上一版本。');

      await upload(admin, site, tide);
      await publish(admin);
      const frame = player.frameLocator('iframe');
      const { nickname, password, result, body, submitUrl } = await playTide(player, site);
      const repeated = await player.request.post(submitUrl, { headers: { Origin: site }, data: body });
      assert.equal(repeated.status(), 200);
      assert.deepEqual(await repeated.json(), result);

      // The boards already show only each player's best score. Check the saved attempts for duplicates.
      const database = new DatabaseSync(databaseFile, { readOnly: true });
      try {
        assert.equal(database.prepare('SELECT count(*) AS total FROM ranked_scores').get().total, 1);
      } finally {
        database.close();
      }
      t.diagnostic('游客使用真实操作结算并注册上榜。重复提交返回原成绩，SQLite 中只有一条有效记录。');

      for (const game of [clouds, garden]) {
        await upload(admin, site, game);
        await publish(admin);
        await openGame(player, site, game);
        await player.locator('[data-launch]').click();
        await player.locator('[data-player-state=ready]').waitFor();
        await checkFullscreen(player, 'main');
        if (game === clouds) {
          await frame.getByRole('button', { name: '开始搭建' }).press('Enter');
          await player.keyboard.press('Space');
          await frame.getByRole('heading', { name: '1 层' }).waitFor();
          await player.keyboard.press('Space');
        } else {
          for (const [level, moves] of gardenSolution.entries()) {
            await frame.locator('#level').filter({ hasText: `${level + 1}/3` }).waitFor();
            for (const cell of moves) await frame.locator(`[data-cell="${cell}"]`).press('Enter');
          }
        }
        await player.getByRole('button', { name: '提交成绩', exact: true }).click();
        await assertRank(player, '本周成绩', nickname, game === clouds ? 1 : 65);
        await frame.getByRole('button', { name: '再玩一局' }).press('Enter');
        assert.equal(await frame.getByRole('button', { name: '再玩一局' }).count(), 0);
      }
      t.diagnostic('两款新游戏均已全屏、结算、上榜并重玩。');

      await restart();
      const returningPlayer = await browser.newPage({ reducedMotion: 'reduce' });
      await openGame(returningPlayer, site, metronome);
      await returningPlayer.getByRole('button', { name: '开始游戏', exact: true }).click();
      await returningPlayer.frameLocator('iframe').getByRole('button', { name: '开始挑战', exact: true }).waitFor();
      await verifyPlayerLogin(returningPlayer, site, { nickname, password, result });

      const returningAdmin = await browser.newPage({ reducedMotion: 'reduce' });
      await verifyAdminLogin(returningAdmin, site, adminPassword);
      await returningAdmin.goto(firstVersion);
      await returningAdmin.getByRole('link', { name: '查看已发布游戏', exact: true }).waitFor();
      t.diagnostic('重启后，已发布包、管理员与玩家账号、历史成绩均可读取。');

      await checkRateLimits({ site, databaseFile, restart, page: returningPlayer, nickname, password, body });
      t.diagnostic('五项限额、并发登录、游客限流试玩、异常成绩日志、幂等重试和代理地址隔离均已验证。');
      await checkDashboard({ site, databaseFile, admin: returningAdmin, player: returningPlayer, adminPassword });
      t.diagnostic('看板四项统计、指标排序、异常分页、时间切换、窄屏显示和登录跳转通过。');
    });
  } finally {
    await browser.close();
  }
});
