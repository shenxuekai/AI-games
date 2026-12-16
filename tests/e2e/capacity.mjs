import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Agent, request } from 'node:https';
import { performance } from 'node:perf_hooks';
import { withComposeSite } from './compose-site.mjs';
import { waitForProxy } from './beta.mjs';

const loadSnapshot = process.argv[2];
if (!loadSnapshot || !loadSnapshot.endsWith('.sqlite')) throw new Error('请指定包含潮汐信标的游作集备份文件。');

// All destinations come from a throwaway Compose project, never from an input URL.
await withComposeSite(async env => {
  const { site, gameOrigin, ca } = env;
  await waitForProxy(env);
  const agent = new Agent({keepAlive:true, maxSockets:48, ca});
  let cookie = '';
  const timings = [];
  function hit(url, data, label='read') {
    const destination=new URL(url,site);
    assert.ok([site,gameOrigin].includes(destination.origin));
    const start=performance.now();
    return new Promise((resolve,reject)=>{
      const headers = data ? {'Content-Type':'application/json',Origin:site} : {};
      if (destination.origin===site && cookie) headers.Cookie=cookie;
      const req=request(destination,{ca,agent,family:4,method:data?'POST':'GET',headers,
        signal:AbortSignal.timeout(12000)},res=>{
        const chunks=[];
        res.on('error',reject);
        res.on('data',chunk=>chunks.push(chunk));
        res.on('end',()=>{
          if (res.statusCode!==200) return reject(new Error(label+' HTTP '+res.statusCode));
          if (res.headers['set-cookie']) cookie=res.headers['set-cookie'][0].split(';')[0];
          timings.push({label,time:performance.now()-start});
          resolve(Buffer.concat(chunks).toString('utf8'));
        });
      });
      req.on('error',reject);
      req.end(data ? JSON.stringify(data):undefined);
    });
  }
  try {
    const catalog=JSON.parse(await hit('/api/catalog'));
    const tide=catalog.find(g=>g.slug==='tide-beacon');
    assert.ok(tide?.rankedVersion);
    await hit('/api/play/register',{nickname:'容量'+randomUUID().slice(0,8),password:randomUUID()});
    async function journey(i) {
      const g = catalog[i%catalog.length];
      await hit('/api/catalog');
      await hit('/api/play/discovery');
      await hit('/games/'+g.slug,undefined,'page');
      await hit(g.assetUrl,undefined,'asset');
      await hit('/api/play/board?game='+g.slug);
      const visit={id:randomUUID(),version:tide.versionId,seq:1,state:'ready',load:50,
        closed:false,visible:0,playing:0,starts:0,finishes:0};
      await hit('/api/play/visit',visit,'report');
      const ticket=JSON.parse(await hit('/api/play/start',{version:tide.rankedVersion},'start'));
      await hit('/api/play/visit',{...visit,seq:2,starts:1,finishes:1,visible:50,playing:45,closed:true},'report');
      const accepted=JSON.parse(await hit('/api/play/submit',{token:ticket.token,proof:[1,2,7,8,13,14,19],score:7},'submit'));
      assert.equal(accepted.score,7);
    }
    await journey(0);
    let failures=0;
    for (const parallel of [1,8,20,40]) {
      timings.length=0;
      const n=Math.max(20,parallel*4);
      const cpu=env.resourceSample();
      const start=performance.now();
      const errors=[];
      let i=0;
      await Promise.all(Array.from({length:parallel},async ()=>{
        while(i<n) {
          try { await journey(i++); }
          catch(error) { errors.push(error.message); }
        }
      }));
      const elapsed=(performance.now()-start)/1000;
      const end=env.resourceSample();
      failures+=errors.length;
      const p95 = label=>{
        const values=timings.filter(x=>!label || x.label===label).map(x=>x.time).sort((a,b)=>a-b);
        return Math.round(values[Math.ceil(.95*values.length)-1]);
      };
      console.log(JSON.stringify({parallel,journeys:n,successfulRequests:timings.length,failedJourneys:errors.length,
        seconds:+elapsed.toFixed(2),rps:Math.round(timings.length/elapsed),p95ms:p95(),
        pageP95:p95('page'),assetP95:p95('asset'),submitP95:p95('submit'),reportP95:p95('report'),
        peakMiB:end.peakMiB,approxCores:+((end.cpuUs-cpu.cpuUs)/1e6/elapsed).toFixed(2)}));
      if (errors.length) console.error('示例错误',errors.slice(0,2));
    }
    await waitForProxy(env);
    assert.equal(failures,0);
  } finally { agent.destroy(); }
}, { loadSnapshot });
