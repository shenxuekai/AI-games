import test from 'node:test';
import assert from 'node:assert/strict';
import { pickList } from '../src/server/pick-list.mjs';
import { playerRoute, sameSubnet, selectAddress } from '../scripts/lan.mjs';

const catalog = [
  {slug:'one',category:'休闲',title:'休闲首选',inputMode:'键盘'},
  {slug:'two',category:'反应',title:'练习手速',inputMode:'触屏'},
  {slug:'three',category:'解谜',title:'找线索',inputMode:'触屏'},
  {slug:'four',category:'解谜',title:'走迷宫',inputMode:'键盘'},
];
const order=result=>result.items.map(s=>s.game.slug);
const like={slug:'three',plays:0,stars:0,liked:1};

test('无偏好时保持综合顺序，忽略下架游戏或失效的本地记录',()=>{
  const result=pickList(catalog,[{...like,slug:'hidden'}],['removed']);
  assert.equal(result.personal,false);
  assert.deepEqual(order(result),catalog.map(g=>g.slug));
  assert.deepEqual(pickList([],[],[]).items,[]);
});

test('游玩、点赞、评分与收藏均能推荐同类游戏，优先没玩过的作品',()=>{
  for (const [signals,favorites] of [
    [[like],[]], [[{...like,liked:0,stars:5}],[]], [[{...like,liked:0,plays:1}],[]], [[],['three']],
  ]) {
    const result=pickList(catalog,signals,favorites);
    assert.equal(result.personal,true);
    assert.deepEqual(order(result),['four','two','one','three']);
    assert.match(result.items[0].reason,/找线索/);
  }
  assert.equal(catalog[0].slug,'one');
});

test('低分主动避开，重复游玩权重封顶，游客名单不会残留账号信号',()=>{
  const signals=[{...like,stars:1},{...like,slug:'two',plays:9}];
  const picks=pickList(catalog,signals,['three']);
  assert.ok(!order(picks).includes('three'));
  assert.equal(order(picks).at(-1),'two');
  signals[1].plays=100000;
  assert.deepEqual(pickList(catalog,signals,['three']),picks);
  assert.equal(pickList(catalog,[],[]).personal,false);
});

test('仅选择本机私网地址，自动避开虚拟网卡，多网卡需要指定地址',()=>{
  const wlan={address:'192.168.2.55',netmask:'255.255.255.0',internal:false};
  const env={WLAN:[wlan],'vEthernet (WSL)':[{...wlan,address:'172.18.2.1'}],other:[{...wlan,address:'203.0.113.5'}]};
  assert.equal(selectAddress(undefined,env).address,wlan.address);
  assert.throws(()=>selectAddress('203.0.113.5',env));
  env.Ethernet=[{...wlan,address:'10.1.2.3'}];
  assert.throws(()=>selectAddress(undefined,env));
  assert.equal(selectAddress(wlan.address,env).name,'WLAN');
  assert.equal(sameSubnet(wlan,'192.168.2.66',false),true);
  assert.equal(sameSubnet(wlan,'192.168.3.66',false),false);
  assert.equal(sameSubnet(wlan,'192.168.2.66',true),false);
  assert.equal(sameSubnet(wlan,wlan.address,true),true);
});

test('手机预览只提供玩家页面与接口，后台、草稿和非玩家写入不可访问',()=>{
  for (const path of ['/admin','/admin/manage/players','/preview/1','//admin','/art/../admin','/art/%2e%2e/admin','/_next/data/']) {
    assert.equal(playerRoute('GET',path),false,path);
  }
  assert.equal(playerRoute('GET','/_next/static/chunks/app/games/%5Bslug%5D/page-1.js'),true);
  assert.equal(playerRoute('POST','/games'),false);
  assert.equal(playerRoute('POST','/api/play/register'),true);
  assert.equal(playerRoute('GET','/games/tide-beacon'),true);
});
