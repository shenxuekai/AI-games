import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once, EventEmitter } from 'node:events';
import { parseEnv } from 'node:util';
import { probe, transition, notify } from '../scripts/monitor.mjs';
import { checkDeployment } from '../scripts/preflight.mjs';
import { observeRequest } from '../src/server/access.mjs';

test('上线预检区分示例、无解析、错误指向和正式配置', async () => {
  const example = parseEnv(readFileSync(new URL('../.env.production.example',import.meta.url), 'utf8'));
  const noDNS = async () => assert.fail('示例域名不应对外查 DNS');
  assert.deepEqual(await checkDeployment(example, { example:true, lookup:noDNS }), []);
  assert.equal((await checkDeployment(example, {lookup:noDNS})).length, 2);
  const ip = '192.0.2.5';
  const env = {...example, BETA_SITE_HOST:'play.mydomain.cn', BETA_GAME_HOST:'files.mydomain.cn', DEPLOY_EXPECTED_IP: ip};
  assert.deepEqual(await checkDeployment(env, { lookup: async () => [ip] }), []);
  const errors = await checkDeployment(env, { lookup: async host => host.startsWith('play.') ? [] : ['192.0.2.6'] });
  assert.match(errors[0], /没有可解析/);
  assert.match(errors[1], /预期地址/);
  const invalid = {...env, BETA_GAME_HOST:env.BETA_SITE_HOST.toUpperCase(), BETA_BACKUP_DIR:'/', BETA_TLS_ISSUER:'internal',
    MONITOR_INTERVAL:'0', ALERT_WEBHOOK_URL:'http://example.org/secret'};
  const rejected = await checkDeployment(invalid,{lookup: async () => [ip]});
  assert.equal(rejected.length,5);
  assert.ok(!rejected.join('').includes('secret'));
});

test('服务异常和恢复只在状态变化时通知一次，未配置告警地址时不发送', async () => {
  let prev;
  const events = ['ok','timeout','ok','timeout','http_502','unreachable','timeout','ok','ok'].map((result,i) => {
    const { state, event } = transition(prev,result,3,'t'+i);
    if (i === 6) assert.equal(state.since,'t5');
    prev = state;
    return event;
  });
  assert.deepEqual(events.filter(Boolean), ['outage','recovery']);
  assert.deepEqual(prev,{result:'ok',failures:0,down:false,since:null});
  const sent = [];
  const stub = async (url, opts) => { sent.push([opts.redirect, JSON.parse(opts.body)]); return {ok:true}; };
  const msg = {event:'outage',service:'site'};
  await notify('',msg,stub);
  await assert.rejects(notify('http://example.org',msg,stub),/HTTPS/);
  await notify('https://example.org',msg,stub);
  assert.deepEqual(sent,[['error',msg]]);
  await assert.rejects(notify('https://example.org',msg,async () => ({ok:false})),/notification failed/);
});

test('监测识别服务类型、数据库故障、错误状态码和异常正文', async t => {
  const server = createServer((req,res) => {
    const host = req.headers.host;
    if (host === 'down') res.statusCode = 503;
    const service = req.url === '/api/health' ? 'site' : 'assets';
    res.end(host === 'bad' ? 'not-json' : JSON.stringify({
      status:'ok', database:host === 'db' ? 'failed' : 'ok', service:host === 'wrong' ? 'site' : service,
    }));
  });
  t.after(() => server.close());
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  assert.equal(await probe('site',endpoint,'play'),'ok');
  assert.equal(await probe('assets',endpoint,'games'),'ok');
  assert.equal(await probe('assets',endpoint,'down'),'http_503');
  for (const host of ['wrong','bad','db']) assert.equal(await probe('assets',endpoint,host),'invalid_response');
});

test('访问日志只保留路由类别，一次请求只记一次，隐藏凭证和查询参数', t => {
  const rows = [];
  t.mock.method(console,'log',entry => rows.push(JSON.parse(entry)));
  for (const [service,url,statusCode,finished] of [
    ['assets','/preview/secret/assets.js?password=secret',200,true],
    ['site','/api/play/submit?token=secret',400,true],
    ['site','/api/health',200,true],['site','/admin/secret',200,false],
  ]) {
    const res = Object.assign(new EventEmitter(), {statusCode,writableFinished:finished});
    for (let i=0;i<2;i++) observeRequest(service, {url,method:'GET',headers:{cookie:'secret'}}, res);
    res.emit(finished ? 'finish' : 'close');
    res.emit('close');
  }
  assert.deepEqual(rows.map(({route,status})=>[route,status]), [['preview',200],['player-api',400],['admin',499]]);
  assert.ok(!JSON.stringify(rows).includes('secret'));
});
