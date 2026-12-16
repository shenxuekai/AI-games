import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unzipSync, strFromU8 } from 'fflate';
import { gameTemplate } from '../src/server/game-template.mjs';
import { sdkSource, maxProofBytes } from '../src/shared/game-protocol.mjs';

function runSDK(search) {
  const events = [];
  const window = {};
  runInNewContext(sdkSource, {
    window, parent: { postMessage: (msg, origin) => events.push({ ...msg, origin }) },
    location: { search }, URLSearchParams, TextEncoder,
  });
  return { sdk: window.Youzuoji, events };
}

test('接入 SDK 限制消息顺序、目标地址、成绩和记录大小，允许零分和重玩', () => {
  const origin = 'http://localhost:4323';
  const { sdk, events } = runSDK('?parentOrigin=' + encodeURIComponent(origin));
  assert.throws(() => sdk.start());
  sdk.ready();
  assert.throws(() => sdk.ready());
  assert.throws(() => sdk.finish(1));
  sdk.start();
  assert.throws(() => sdk.start());
  for (const n of [-1, 0.1, '1', Infinity, 2 ** 53]) assert.throws(() => sdk.finish(n));
  assert.throws(() => sdk.finish(0, { n: '测试'.repeat(maxProofBytes / 4) }));
  assert.throws(() => sdk.finish(0, 'not an object'));
  sdk.finish(0, []);
  assert.throws(() => sdk.finish(0));
  sdk.start();
  sdk.finish(2);
  assert.deepEqual(events.map(x => x.type), ['ready', 'started', 'finished', 'started', 'finished']);
  assert.ok(events.every(e => e.origin === origin && e.version === 1 && e.channel === 'youxia'));
  assert.equal(events[2].value, 0);
  assert.equal(events[4].proof, undefined);
  for (const search of ['', '?parentOrigin=*', '?parentOrigin=https://example.com/path']) {
    const { sdk, events } = runSDK(search);
    sdk.ready();
    assert.equal(events.length, 0);
  }
});

test('生成的 HTML 与 ZIP 共享 SDK，标题只作为文字显示，命令行不会覆盖已有作品', async () => {
  const title = '<b>星园</b>';
  const html = strFromU8(gameTemplate(title));
  const parts = unzipSync(gameTemplate(title, 'zip'));
  assert.ok(html.includes(sdkSource));
  assert.equal(strFromU8(parts['youzuoji.js']), sdkSource);
  assert.ok(html.includes(strFromU8(parts['game.js'])));
  assert.ok(strFromU8(parts['index.html']).includes('&lt;b&gt;星园&lt;/b&gt;'));
  assert.throws(() => gameTemplate('', 'html'));
  assert.throws(() => gameTemplate('ok', 'js'));
  const dir = await mkdtemp(join(tmpdir(), 'arcade-template-'));
  try {
    const path = join(dir, 'game.html');
    const create = () => execFileSync(process.execPath, ['scripts/create-game.mjs', path, title], { stdio: 'pipe', windowsHide: true });
    create();
    assert.throws(create);
    assert.equal(await readFile(path, 'utf8'), html);
  } finally { await rm(dir, { recursive: true }); }
});
