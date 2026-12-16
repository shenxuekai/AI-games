import { createServer, request } from 'node:http';
import { createServer as createSocket, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import qrcode from 'qrcode-generator';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

function privateV4(address) {
  return isIPv4(address) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
}

export function selectAddress(wanted, interfaces=networkInterfaces()) {
  const candidates=Object.entries(interfaces).flatMap(([name,entries])=>
    (entries ?? []).filter(e=>!e.internal && privateV4(e.address) && isIPv4(e.netmask))
      .map(e=>({...e,name})));
  const options=candidates.filter(e=>wanted ? e.address===wanted :
    !/virtual|vethernet|docker|wsl|vmware|loopback|tap-|tailscale|vpn|utun|^br-|^veth|虚拟/i.test(e.name));
  if (options.length!==1) {
    throw new Error('请连接可信局域网，使用 npm run lan -- 本机IPv4 指定一块网卡。可用地址 '+
      (candidates.map(e=>e.name+' '+e.address).join('、') || '无'));
  }
  return options[0];
}

export function sameSubnet({address,netmask},peer,check) {
  if (!privateV4(peer)) return false;
  if (check) return address===peer;
  const toNumber=ip=>ip.split('.').reduce((n,part)=>(n<<8)+Number(part),0);
  return ((toNumber(address)^toNumber(peer))&toNumber(netmask))===0;
}

export function playerRoute(method,path) {
  if (/^\/api\/play\/(?:[a-z]+|email-options|email-code)$/.test(path)) return ['GET','HEAD','POST'].includes(method);
  if (!['GET','HEAD'].includes(method)) return false;
  if (/^\/(account|recover|players\/[a-f0-9-]{36})$/.test(path)) return true;
  if (/^\/(shuffle|weekly|new|collections(\/[a-z0-9-]+)?)$/.test(path)) return true;
  return /^\/((games|categories)(\/[a-z0-9-]+)?|popular|me|messages|news|search|api\/(catalog|health|covers\/[a-z0-9-]+)|icon\.svg|favicon\.ico)?$/.test(path)
    || (/^\/(_next\/static|art)\/[\w/.[\]%@~-]+$/.test(path) && !/(\.\.|%(?!5[bBdD]))/.test(path));
}

// Generate locally. Encode only the fixed player origin, never an admin link or cookie.
export function pairing(ip) {
  if (!privateV4(ip)) throw new Error('二维码需要本机私网地址。');
  const url='http://'+ip+':4333/';
  const code=qrcode(0,'M');
  code.addData(url);
  code.make();
  const svg=code.createSvgTag(8,32);
  const page=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>游作集 · 手机试玩</title>
  <style>body{background:#eff2ff;color:#17243f;display:grid;min-height:95vh;place-items:center;font:16px/1.65 system-ui}
  main{padding:24px;text-align:center;border-radius:24px;background:white;max-width:90vw;box-sizing:border-box}h1{margin:0}svg{max-width:100%;height:auto}a{color:#4933b7}</style>
  <main><h1>游作集 · 手机试玩</h1>手机和电脑连接同一可信网络后扫码<br>${svg}<br><a href="${url}">${url}</a><p>仅使用测试口令。结束试玩请在终端按 Ctrl+C。</p></main></html>`;
  return {page,url,terminal:code.createASCII(1,4)};
}

// Only forward player pages and public assets. Don't trust client forwarding headers or pass admin credentials.
function forward(req,res,port,host) {
  const headers={host,'x-forwarded-for':req.socket.remoteAddress,'x-forwarded-proto':'http'};
  for (const key of ['accept','accept-encoding','accept-language','user-agent','content-type','content-length',
    'if-none-match','if-modified-since','origin','rsc','next-router-state-tree','next-router-prefetch','next-url','range']) {
    if (req.headers[key]!==undefined) headers[key]=req.headers[key];
  }
  if (req.url.startsWith('/api/play/')) {
    const cookie=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith('youxia_lan_player='));
    if (cookie) headers.cookie=cookie;
  }
  const upstream=request({hostname:'127.0.0.1',port,method:req.method,path:req.url,headers},reply=>{
    res.writeHead(reply.statusCode,reply.headers);
    reply.on('error',()=>res.destroy());
    reply.pipe(res);
  });
  upstream.on('error',()=>{
    if (res.headersSent) res.destroy();
    else res.writeHead(503).end();
  });
  res.on('close',()=>{if (!res.writableFinished) upstream.destroy();});
  req.on('error',()=>upstream.destroy());
  req.pipe(upstream);
}

export async function prepareLan(args) {
  const check=args[0]==='--check';
  const params=check?args.slice(1):args;
  if (params.length>1 || (params.length && !isIPv4(params[0]))) throw new Error('用法 npm run lan -- [本机IPv4]');
  const adapter=selectAddress(params[0]);
  const ip=adapter.address;
  const origin='http://'+ip+':4333';
  const assets='http://'+ip+':4332';
  const socket=createSocket().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const {port}=socket.address();
  await new Promise(resolve=>socket.close(resolve));
  Object.assign(process.env,{
    AIGAMES_LAN_MODE:'1', AIGAMES_TRUST_PROXY:'1',
    AIGAMES_FRONTEND_URL:origin, AIGAMES_GAME_URL:assets,
    AIGAMES_FRONTEND_BIND_HOST:'127.0.0.1', AIGAMES_FRONTEND_BIND_PORT:String(port),
    AIGAMES_GAME_BIND_HOST:ip, AIGAMES_GAME_BIND_PORT:'4332',
  });
  const allowed=req=>sameSubnet(adapter,req.socket.remoteAddress,check);
  const host=new URL(origin).host;
  const qr=pairing(ip);
  const gateway=createServer((req,res)=>{
    if (req.url==='/pair' && req.headers.host===host && req.method==='GET' && req.socket.remoteAddress===ip) {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"});
      res.end(qr.page);
      return;
    }
    if (!allowed(req) || req.headers.host!==host || !playerRoute(req.method,req.url.split('?')[0])) {
      res.writeHead(403).end();
      return;
    }
    forward(req,res,port,host);
  });
  return {
    check,
    allowAsset(req) {
      if (!allowed(req) || !req.url.startsWith('/')) return false;
      try {
        const url=new URL(req.url,assets);
        return url.origin===assets && !url.searchParams.has('preview') &&
          (url.pathname==='/healthz' || url.pathname.startsWith('/games/'));
      } catch {return false;}
    },
    async listen() {
      console.log(check?'本机自检中，拒绝其他设备的请求。':'仅在可信的同一局域网使用 HTTP 试玩。请用测试口令，关闭时按 Ctrl+C。');
      gateway.listen(4333,ip);
      await once(gateway,'listening');
      if (!check) console.log('手机试玩二维码 · 电脑可打开 '+origin+'/pair 查看大图\n'+qr.terminal);
    },
    close() {gateway.close();gateway.closeAllConnections();},
    async verify() {
      const get=url=>fetch(url,{signal:AbortSignal.timeout(4000)});
      for(let i=0;i<100;i++) {
        const response=await get(origin+'/api/health');
        await response.arrayBuffer();
        if (response.ok) break;
        if (i===99) throw new Error('局域网入口未就绪。');
        await wait(250);
      }
      const poster=await get(origin+'/pair');
      if (!poster.ok || !(await poster.text()).includes('<svg')) throw new Error('二维码未生成。');
      for(const path of ['/collections','/weekly','/new','/shuffle']) {
        const page=await get(origin+path);
        if (!page.ok) throw new Error('手机入口未就绪 '+path);
        await page.arrayBuffer();
      }
      const messages=await get(origin+'/messages');
      if (!messages.ok || (await messages.text()).includes('href="/admin"')) throw new Error('手机消息中心入口异常。');
      const games=await (await get(origin+'/api/catalog')).json();
      for (const game of games) {
        if (new URL(game.assetUrl).origin!==assets) throw new Error('游戏资源地址错误');
        const entry=await get(game.assetUrl);
        if (!entry.ok || !entry.headers.get('content-security-policy')?.includes('frame-ancestors '+origin) ||
            !(await entry.text()).length) throw new Error('游戏加载异常 '+game.slug);
      }
      for(const url of [origin+'/admin',origin+'/admin/login',assets+'/preview/']) {
        if ((await get(url)).status!==403) throw new Error('后台或草稿访问未被拦截。');
      }
      console.log('本机局域网入口自检通过，已检查 '+games.length+' 个游戏入口、嵌入策略、后台和草稿拦截。');
    },
  };
}
